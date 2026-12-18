'use client';

import { Badge, Button, Input } from '@cloudflare/kumo';
import {
  CameraIcon,
  CheckCircleIcon,
  CurrencyInrIcon,
  QrCodeIcon,
  SignOutIcon,
  TicketIcon,
  UploadIcon,
  VideoCameraSlashIcon,
} from '@phosphor-icons/react';
import type { CursorPaginationMeta } from '@ttps/shared';
import { todayInIndia } from '@ttps/shared';
import type { ChangeEvent, FormEvent } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatBookingStatusLabel, formatQrPassStatusLabel } from '../lib/ops-labels';
import { portalApiRequest } from '../lib/portal-api';
import {
  CursorNavState,
  CursorPaginationBar,
  buildCursorQueryParams,
  resetCursorNav,
} from './CursorPaginationBar';
import {
  decodeQrFromImageData,
  mapCameraAccessError,
  mapQrApiErrorMessage,
  parseAndExplainQrPayload,
} from '../lib/qr-scanner-utils';
import {
  BookingStatusBadge,
  ConsoleAlert,
  ConsoleLoading,
  ConsoleSection,
} from './KumoConsolePrimitives';

type InputMode = 'camera' | 'upload' | 'bookings' | 'manual';

interface GateBookingListItem {
  id: string;
  bookingCode: string;
  status: string;
  guestCount: number;
  slotDate: string;
  totalPayablePaise: number;
  customer: { id: string; fullName: string | null };
  farm: {
    id: string;
    name: string;
    nameTa: string | null;
    district: { id: string; nameEn: string; nameTa: string };
  };
  experience: { id: string; titleEn: string; titleTa: string | null };
  slot: { id: string; slotDate: string; startTime: string; endTime: string };
  qrPass: {
    id: string;
    passCode: string;
    status: string;
    checkedInAt: string | null;
    checkedOutAt: string | null;
  } | null;
  payments: Array<{ provider: string; status: string; amountPaise: number }>;
}

interface QrResultState {
  source: 'qr' | 'booking';
  action: 'verify' | 'check-in' | 'check-out' | 'collect-arrival';
  valid: boolean;
  visitCompleted?: boolean;
  tooEarlyForCheckIn?: boolean;
  isExpiredDate?: boolean;
  requiresArrivalPayment?: boolean;
  nextAction?:
    | 'COLLECT_ARRIVAL_AND_CHECK_IN'
    | 'COLLECT_ARRIVAL_ONLY'
    | 'CHECK_IN'
    | 'CHECK_OUT'
    | 'NONE';
  scheduledDate?: string;
  isTodayMatch?: boolean;
  passCode: string;
  passStatus: string;
  checkedInAt?: string | null;
  checkedOutAt?: string | null;
  bookingId?: string;
  bookingCode?: string;
  bookingStatus?: string;
  guestCount?: number;
  totalPayablePaise?: number;
  paymentProvider?: string;
  paymentStatus?: string;
  farmName?: string;
  customerName?: string | null;
  experienceName?: string;
  slotDate?: string;
  startTime?: string;
  endTime?: string;
}

interface VerifyQrApiResponse {
  valid?: boolean;
  visitCompleted?: boolean;
  tooEarlyForCheckIn?: boolean;
  isExpiredDate?: boolean;
  requiresArrivalPayment?: boolean;
  nextAction?:
    | 'COLLECT_ARRIVAL_AND_CHECK_IN'
    | 'COLLECT_ARRIVAL_ONLY'
    | 'CHECK_IN'
    | 'CHECK_OUT'
    | 'NONE';
  totalPayablePaise?: number;
  scheduledDate?: string;
  isTodayMatch?: boolean;
  qrPass?: {
    passCode: string;
    status: string;
    checkedInAt?: string | null;
    checkedOutAt?: string | null;
    booking?: {
      id: string;
      bookingCode: string;
      guestCount: number;
      status: string;
      totalPayablePaise?: number;
      farm?: { name: string };
      customer?: { fullName: string | null };
      experience?: { titleEn: string; titleTa: string | null };
      slot?: { slotDate: string; startTime: string; endTime: string };
      payments?: Array<{ provider: string; status: string; amountPaise: number }>;
    };
  };
  booking?: {
    id?: string;
    bookingCode: string;
    status: string;
    guestCount: number;
    totalPayablePaise?: number;
  };
}

function formatInr(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function GatePassCheckInCard({
  accessToken,
  farmId,
  onStatusChanged,
}: {
  accessToken: string | null;
  farmId?: string;
  onStatusChanged?: () => void;
}) {
  const [inputMode, setInputMode] = useState<InputMode>('camera');
  const [quickPaste, setQuickPaste] = useState('');
  const [passCode, setPassCode] = useState('');
  const [signature, setSignature] = useState('');

  // Choose-from-bookings fallback state
  const [bookingScope, setBookingScope] = useState<'today' | 'active'>('active');
  const [bookingSearch, setBookingSearch] = useState('');
  const [bookingPickerNav, setBookingPickerNav] = useState<CursorNavState>(() => resetCursorNav(10));
  const [eligibleBookings, setEligibleBookings] = useState<GateBookingListItem[]>([]);
  const [eligiblePagination, setEligiblePagination] = useState<CursorPaginationMeta | null>(null);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [pickerTick, setPickerTick] = useState(0);

  // Camera scanner state
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanRafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Pay on Arrival inline collection
  const [arrivalMethod, setArrivalMethod] = useState<'CASH' | 'FARM_UPI'>('CASH');
  const [arrivalReceiptRef, setArrivalReceiptRef] = useState('');
  const [arrivalReason, setArrivalReason] = useState('Collected at farm entrance counter');

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<QrResultState | null>(null);

  const stopCamera = useCallback(() => {
    if (scanRafRef.current !== null) {
      cancelAnimationFrame(scanRafRef.current);
      scanRafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  useEffect(() => {
    if (inputMode !== 'bookings' || !accessToken) return;
    let active = true;
    const params = buildCursorQueryParams(bookingPickerNav, {
      scope: bookingScope,
      search: bookingSearch,
      farmId,
    });
    Promise.resolve()
      .then(() => {
        if (active) setLoadingBookings(true);
        return portalApiRequest<{ items: GateBookingListItem[]; pagination: CursorPaginationMeta }>(
          `/ops/qr/bookings?${params.toString()}`,
          { accessToken }
        );
      })
      .then((res) => {
        if (!active) return;
        setEligibleBookings(res.items);
        setEligiblePagination(res.pagination);
      })
      .catch((err) => {
        if (active) setErrorMsg(mapQrApiErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoadingBookings(false);
      });

    return () => {
      active = false;
    };
  }, [accessToken, bookingPickerNav, bookingScope, bookingSearch, farmId, inputMode, pickerTick]);

  const applyGateVerifyResponse = useCallback(
    (
      source: 'qr' | 'booking',
      endpoint: 'verify' | 'check-in' | 'check-out',
      res: VerifyQrApiResponse,
      fallbackPassCode?: string
    ) => {
      const pass = res.qrPass;
      const bookingFromPass = pass?.booking;
      const bookingTop = res.booking;
      const latestPayment = bookingFromPass?.payments?.[0];

      setScanResult((prev) => ({
        source,
        action: endpoint,
        valid: endpoint === 'check-out' ? false : (res.valid ?? true),
        visitCompleted: endpoint === 'check-out' ? true : Boolean(res.visitCompleted),
        tooEarlyForCheckIn:
          endpoint === 'verify' ? Boolean(res.tooEarlyForCheckIn) : false,
        isExpiredDate: endpoint === 'verify' ? Boolean(res.isExpiredDate) : false,
        requiresArrivalPayment:
          endpoint === 'verify'
            ? res.requiresArrivalPayment
            : endpoint === 'check-in' || endpoint === 'check-out'
              ? false
              : prev?.requiresArrivalPayment,
        nextAction:
          endpoint === 'verify'
            ? res.nextAction
            : endpoint === 'check-in'
              ? 'CHECK_OUT'
              : 'NONE',
        scheduledDate: res.scheduledDate ?? prev?.scheduledDate,
        isTodayMatch: res.isTodayMatch ?? prev?.isTodayMatch,
        passCode: pass?.passCode ?? prev?.passCode ?? fallbackPassCode ?? '',
        passStatus: pass?.status ?? prev?.passStatus ?? 'ISSUED',
        checkedInAt: pass?.checkedInAt ?? prev?.checkedInAt,
        checkedOutAt: pass?.checkedOutAt ?? prev?.checkedOutAt,
        bookingId: bookingFromPass?.id ?? bookingTop?.id ?? prev?.bookingId,
        bookingCode: bookingFromPass?.bookingCode ?? bookingTop?.bookingCode ?? prev?.bookingCode,
        bookingStatus: bookingFromPass?.status ?? bookingTop?.status ?? prev?.bookingStatus,
        guestCount: bookingFromPass?.guestCount ?? bookingTop?.guestCount ?? prev?.guestCount,
        totalPayablePaise:
          res.totalPayablePaise ??
          bookingFromPass?.totalPayablePaise ??
          bookingTop?.totalPayablePaise ??
          prev?.totalPayablePaise,
        paymentProvider: latestPayment?.provider ?? prev?.paymentProvider,
        paymentStatus: latestPayment?.status ?? prev?.paymentStatus,
        farmName: bookingFromPass?.farm?.name ?? prev?.farmName,
        customerName: bookingFromPass?.customer?.fullName ?? prev?.customerName,
        experienceName: bookingFromPass?.experience?.titleEn ?? prev?.experienceName,
        slotDate: bookingFromPass?.slot?.slotDate ?? prev?.slotDate,
        startTime: bookingFromPass?.slot?.startTime ?? prev?.startTime,
        endTime: bookingFromPass?.slot?.endTime ?? prev?.endTime,
      }));

      if (endpoint === 'check-in') {
        setStatusMsg('Guest checked in successfully.');
        setPickerTick((n) => n + 1);
        onStatusChanged?.();
      } else if (endpoint === 'check-out') {
        setStatusMsg('Visit marked completed (guest checked out).');
        setPickerTick((n) => n + 1);
        onStatusChanged?.();
      } else if (res.tooEarlyForCheckIn && res.requiresArrivalPayment) {
        setStatusMsg(
          `Pass verified for ${res.scheduledDate ?? 'scheduled date'}. You can record advance Pay on Arrival below; gate check-in opens on that visit date.`
        );
      } else if (res.tooEarlyForCheckIn) {
        setStatusMsg(
          `Pass verified for ${res.scheduledDate ?? 'scheduled date'}. Gate check-in is locked until that visit date.`
        );
      } else if (res.requiresArrivalPayment) {
        setStatusMsg(
          'Booking verified! Pay on Arrival balance is due before gate check-in. Collect Cash or Farm UPI below.'
        );
      } else if (res.visitCompleted) {
        setStatusMsg(
          'This visit is already completed (guest checked out). Pass cannot be used again for entry.'
        );
      } else {
        setStatusMsg(
          res.valid
            ? 'Visitor pass verified and genuine.'
            : 'This pass was found, but its visit date has passed or it is cancelled/revoked.'
        );
      }
    },
    [onStatusChanged]
  );

  const runBookingGateAction = useCallback(
    async (endpoint: 'verify' | 'check-in' | 'check-out', targetBookingId: string) => {
      if (!accessToken) return;
      setBusy(true);
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        const res = await portalApiRequest<VerifyQrApiResponse>(
          `/ops/qr/bookings/${targetBookingId}/${endpoint}`,
          { method: 'POST', accessToken }
        );
        applyGateVerifyResponse('booking', endpoint, res);
      } catch (err) {
        setErrorMsg(mapQrApiErrorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [accessToken, applyGateVerifyResponse]
  );

  const runQrAction = useCallback(
    async (
      endpoint: 'verify' | 'check-in' | 'check-out',
      overridePassCode?: string,
      overrideSignature?: string
    ) => {
      if (!accessToken) return;
      const code = (overridePassCode ?? passCode).trim();
      const sig = (overrideSignature ?? signature).trim();
      if (code.length < 6) {
        setErrorMsg('Visitor Pass Code must be at least 6 characters.');
        return;
      }
      if (sig.length < 16) {
        setErrorMsg('Pass Verification Code must be at least 16 characters.');
        return;
      }

      setBusy(true);
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        const res = await portalApiRequest<VerifyQrApiResponse>(`/ops/qr/${endpoint}`, {
          method: 'POST',
          accessToken,
          body: { passCode: code, signature: sig },
        });
        applyGateVerifyResponse('qr', endpoint, res, code);
      } catch (err) {
        setErrorMsg(mapQrApiErrorMessage(err));
      } finally {
        setBusy(false);
      }
    },
    [accessToken, applyGateVerifyResponse, passCode, signature]
  );

  const handleDecodedQrText = useCallback(
    (rawText: string) => {
      const parsed = parseAndExplainQrPayload(rawText);
      if (!parsed.ok) {
        setErrorMsg(parsed.error);
        return false;
      }
      setPassCode(parsed.passCode);
      setSignature(parsed.signature);
      setQuickPaste(rawText);
      setErrorMsg(null);
      void runQrAction('verify', parsed.passCode, parsed.signature);
      return true;
    },
    [runQrAction]
  );

  const startCamera = useCallback(
    async (explicitDeviceId?: string) => {
      setCameraError(null);
      setErrorMsg(null);
      setStatusMsg(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraError(mapCameraAccessError(new Error('Camera API unavailable')));
        return;
      }

      stopCamera();
      setCameraStarting(true);

      try {
        const deviceIdToUse = explicitDeviceId || selectedDeviceId;
        const stream = await navigator.mediaDevices.getUserMedia({
          video: deviceIdToUse
            ? { deviceId: { exact: deviceIdToUse }, width: { ideal: 1280 }, height: { ideal: 720 } }
            : { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        streamRef.current = stream;

        if (navigator.mediaDevices.enumerateDevices) {
          const allDevices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
          setCameras(allDevices.filter((d) => d.kind === 'videoinput'));
        }

        const video = videoRef.current;
        if (!video) {
          setCameraStarting(false);
          setCameraActive(true);
          return;
        }
        video.srcObject = stream;
        await video.play();
        setCameraStarting(false);
        setCameraActive(true);

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        let lastFrameAt = 0;

        const tick = (now: number) => {
          if (!streamRef.current || !videoRef.current || !ctx) return;
          if (now - lastFrameAt >= 160 && videoRef.current.readyState >= 2) {
            lastFrameAt = now;
            const vw = videoRef.current.videoWidth;
            const vh = videoRef.current.videoHeight;
            if (vw > 0 && vh > 0) {
              const scale = Math.min(1, 720 / Math.max(vw, vh));
              const cw = Math.max(1, Math.floor(vw * scale));
              const ch = Math.max(1, Math.floor(vh * scale));
              canvas.width = cw;
              canvas.height = ch;
              ctx.drawImage(videoRef.current, 0, 0, cw, ch);
              const frame = ctx.getImageData(0, 0, cw, ch);
              const decoded = decodeQrFromImageData(frame.data, cw, ch, 'dontInvert');
              if (decoded.ok) {
                stopCamera();
                setPassCode(decoded.passCode);
                setSignature(decoded.signature);
                void runQrAction('verify', decoded.passCode, decoded.signature);
                return;
              }
            }
          }
          scanRafRef.current = requestAnimationFrame(tick);
        };
        scanRafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        stopCamera();
        setCameraError(mapCameraAccessError(err));
      }
    },
    [runQrAction, selectedDeviceId, stopCamera]
  );

  async function handleImageUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(new Error('Could not read uploaded image'));
        reader.readAsDataURL(file);
      });
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Uploaded file is not a valid image'));
        image.src = dataUrl;
      });
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const cw = Math.max(1, Math.floor(img.width * scale));
      const ch = Math.max(1, Math.floor(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas unavailable in this browser');
      ctx.drawImage(img, 0, 0, cw, ch);
      const imageData = ctx.getImageData(0, 0, cw, ch);
      const decoded = decodeQrFromImageData(imageData.data, cw, ch, 'attemptBoth');
      if (!decoded.ok) {
        setErrorMsg(decoded.error);
        return;
      }
      setPassCode(decoded.passCode);
      setSignature(decoded.signature);
      void runQrAction('verify', decoded.passCode, decoded.signature);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to scan the uploaded QR image.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleCollectAndCheckIn() {
    if (!accessToken || !scanResult?.bookingId || !scanResult.totalPayablePaise) return;
    if (arrivalReceiptRef.trim().length < 3) {
      setErrorMsg('Enter a receipt number or UPI reference (at least 3 characters).');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await portalApiRequest(`/ops/qr/collect-arrival/${scanResult.bookingId}`, {
        method: 'POST',
        accessToken,
        body: {
          method: arrivalMethod,
          receiptReference: arrivalReceiptRef.trim(),
          amountPaise: scanResult.totalPayablePaise,
          reason: arrivalReason.trim() || 'Collected at farm entrance counter',
        },
      });
      onStatusChanged?.();
      if (scanResult.isTodayMatch) {
        // Proceed automatically to Gate Check-In on visit date
        const checkedInRes =
          scanResult.source === 'booking'
            ? await portalApiRequest<VerifyQrApiResponse>(
                `/ops/qr/bookings/${scanResult.bookingId}/check-in`,
                { method: 'POST', accessToken }
              )
            : await portalApiRequest<VerifyQrApiResponse>('/ops/qr/check-in', {
                method: 'POST',
                accessToken,
                body: { passCode: scanResult.passCode, signature: signature.trim() },
              });
        const pass = checkedInRes.qrPass;
        setScanResult((prev) =>
          prev
            ? {
                ...prev,
                action: 'check-in',
                valid: true,
                tooEarlyForCheckIn: false,
                requiresArrivalPayment: false,
                nextAction: 'CHECK_OUT',
                passStatus: pass?.status ?? 'CHECKED_IN',
                bookingStatus: pass?.booking?.status ?? 'CHECKED_IN',
                paymentStatus: 'CAPTURED',
                checkedInAt: pass?.checkedInAt ?? new Date().toISOString(),
              }
            : null
        );
        setStatusMsg('Pay on Arrival collected and guest checked in successfully.');
      } else {
        setScanResult((prev) =>
          prev
            ? {
                ...prev,
                action: 'collect-arrival',
                valid: false,
                tooEarlyForCheckIn: true,
                requiresArrivalPayment: false,
                nextAction: 'NONE',
                bookingStatus: 'CONFIRMED',
                paymentStatus: 'CAPTURED',
              }
            : null
        );
        setStatusMsg(
          `Advance Pay on Arrival recorded and booking confirmed. Gate check-in unlocks on ${scanResult.scheduledDate ?? 'the visit date'}.`
        );
      }
      setArrivalReceiptRef('');
      setPickerTick((n) => n + 1);
      onStatusChanged?.();
    } catch (err) {
      setErrorMsg(mapQrApiErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function switchInputMode(nextMode: InputMode) {
    if (nextMode !== 'camera') {
      stopCamera();
    }
    setInputMode(nextMode);
    setCameraError(null);
  }

  function resetForNextVisitor() {
    setPassCode('');
    setSignature('');
    setQuickPaste('');
    setArrivalReceiptRef('');
    setScanResult(null);
    setErrorMsg(null);
    setStatusMsg(null);
    if (inputMode === 'camera') {
      void startCamera();
    }
  }

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    void runQrAction('verify');
  }

  return (
    <div className="space-y-4">
      {errorMsg && <ConsoleAlert variant="error" description={errorMsg} />}
      {statusMsg && <ConsoleAlert variant="success" description={statusMsg} />}

      <ConsoleSection
        title="Scan or Enter Visitor Pass"
        description="Point your camera at the guest's digital QR pass, upload a pass screenshot, or enter the codes manually."
        actions={
          scanResult ? (
            <Button type="button" size="sm" variant="secondary" onClick={resetForNextVisitor}>
              Scan Next Visitor
            </Button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div
            role="tablist"
            aria-label="QR scanner input mode"
            className="flex flex-wrap gap-2 border-b border-kumo-fill pb-3"
          >
            <Button
              type="button"
              size="sm"
              variant={inputMode === 'camera' ? 'primary' : 'secondary'}
              icon={<CameraIcon size={15} />}
              onClick={() => switchInputMode('camera')}
            >
              Camera Scanner
            </Button>
            <Button
              type="button"
              size="sm"
              variant={inputMode === 'upload' ? 'primary' : 'secondary'}
              icon={<UploadIcon size={15} />}
              onClick={() => switchInputMode('upload')}
            >
              Upload QR Image
            </Button>
            <Button
              type="button"
              size="sm"
              variant={inputMode === 'bookings' ? 'primary' : 'secondary'}
              icon={<TicketIcon size={15} />}
              onClick={() => switchInputMode('bookings')}
            >
              Choose from Bookings
            </Button>
            <Button
              type="button"
              size="sm"
              variant={inputMode === 'manual' ? 'primary' : 'secondary'}
              icon={<QrCodeIcon size={15} />}
              onClick={() => switchInputMode('manual')}
            >
              Paste / Enter Code
            </Button>
          </div>

          {inputMode === 'camera' && (
            <div className="space-y-3">
              {cameraError && (
                <ConsoleAlert
                  variant="error"
                  title="Camera Unavailable"
                  description={cameraError}
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                {!cameraActive ? (
                  <Button
                    type="button"
                    variant="primary"
                    loading={cameraStarting}
                    icon={<CameraIcon size={15} />}
                    onClick={() => void startCamera()}
                  >
                    Start Camera Scan
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    icon={<VideoCameraSlashIcon size={15} />}
                    onClick={stopCamera}
                  >
                    Stop Camera
                  </Button>
                )}

                {cameras.length > 1 && (
                  <select
                    aria-label="Select camera"
                    value={selectedDeviceId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setSelectedDeviceId(nextId);
                      if (cameraActive) void startCamera(nextId);
                    }}
                    className="rounded-lg border border-kumo-fill bg-kumo-base px-3 py-1.5 text-xs text-kumo-default"
                  >
                    <option value="">Default Rear Camera</option>
                    {cameras.map((cam, idx) => (
                      <option key={cam.deviceId || idx} value={cam.deviceId}>
                        {cam.label || `Camera ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <div className="relative overflow-hidden rounded-xl border border-kumo-fill bg-black/90">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`mx-auto aspect-video max-h-72 w-full object-cover ${
                    cameraActive ? 'block' : 'hidden'
                  }`}
                />
                {!cameraActive && (
                  <div className="flex h-48 flex-col items-center justify-center gap-2 p-4 text-center text-xs text-white/80">
                    <QrCodeIcon size={36} className="opacity-70" />
                    <p>Press &ldquo;Start Camera Scan&rdquo; and hold the visitor&rsquo;s QR pass steady inside the frame.</p>
                  </div>
                )}
                {cameraActive && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-44 w-44 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                  </div>
                )}
              </div>
            </div>
          )}

          {inputMode === 'upload' && (
            <div className="rounded-xl border border-dashed border-kumo-fill bg-kumo-elevated/60 p-5 text-center space-y-3">
              <QrCodeIcon size={32} className="mx-auto text-kumo-subtle" />
              <div className="space-y-1">
                <p className="text-xs font-semibold text-kumo-strong">
                  Upload a photo or screenshot of the visitor&rsquo;s QR pass
                </p>
                <p className="text-[11px] text-kumo-subtle">
                  Works with PNG, JPG, or WebP screenshots captured from WhatsApp or email receipts.
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                aria-label="Upload QR pass image"
                onChange={(e) => void handleImageUpload(e)}
                className="block mx-auto text-xs text-kumo-default file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-700 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-emerald-800"
              />
            </div>
          )}

          {inputMode === 'bookings' && (
            <div className="space-y-3 rounded-xl border border-kumo-fill bg-kumo-elevated/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="xs"
                    variant={bookingScope === 'active' ? 'primary' : 'secondary'}
                    onClick={() => {
                      setBookingScope('active');
                      setBookingPickerNav((prev) => resetCursorNav(prev.limit));
                    }}
                  >
                    Upcoming &amp; Active
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant={bookingScope === 'today' ? 'primary' : 'secondary'}
                    onClick={() => {
                      setBookingScope('today');
                      setBookingPickerNav((prev) => resetCursorNav(prev.limit));
                    }}
                  >
                    Today&rsquo;s Visits Only
                  </Button>
                </div>
                <Input
                  size="sm"
                  type="text"
                  placeholder="Search booking code, guest, or farm..."
                  value={bookingSearch}
                  onChange={(e) => {
                    setBookingSearch(e.target.value);
                    setBookingPickerNav((prev) => resetCursorNav(prev.limit));
                  }}
                />
              </div>

              {loadingBookings && <ConsoleLoading label="Loading active gate bookings..." />}

              {!loadingBookings && eligibleBookings.length === 0 ? (
                <p className="rounded-lg border border-dashed border-kumo-fill bg-kumo-base p-4 text-center text-xs text-kumo-subtle">
                  No active or arrival-reserved bookings match this filter right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {eligibleBookings.map((b) => (
                    <div
                      key={b.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-kumo-fill bg-kumo-base p-3 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-kumo-strong">
                          <span className="font-mono">{b.bookingCode}</span>
                          <BookingStatusBadge status={b.status} />
                          <span>· {b.customer.fullName || 'Guest'}</span>
                          <span>
                            ({b.guestCount} guest{b.guestCount === 1 ? '' : 's'})
                          </span>
                        </div>
                        <div className="text-kumo-subtle flex flex-wrap items-center gap-1.5">
                          <span>
                            {b.farm.name} · {b.slot.slotDate.slice(0, 10)} {b.slot.startTime}–
                            {b.slot.endTime} · {formatInr(b.totalPayablePaise)}
                          </span>
                          {b.slot.slotDate.slice(0, 10) === todayInIndia() ? (
                            <Badge variant="green">Today</Badge>
                          ) : (
                            <Badge variant="orange">Advance Date</Badge>
                          )}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        variant="primary"
                        disabled={busy}
                        onClick={() => void runBookingGateAction('verify', b.id)}
                      >
                        Verify &amp; Select
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              <CursorPaginationBar
                itemCount={eligibleBookings.length}
                pagination={eligiblePagination}
                nav={bookingPickerNav}
                loading={loadingBookings}
                itemLabel="bookings"
                onChange={setBookingPickerNav}
              />
            </div>
          )}

          {inputMode === 'manual' && (
          <form onSubmit={handleManualSubmit} className="space-y-3 border-t border-kumo-fill pt-3">
            <Input
              label="Quick Paste Scanned QR Payload (Optional)"
              type="text"
              placeholder='Paste scanned QR JSON {"passCode":"...","signature":"..."} to auto-fill & verify'
              value={quickPaste}
              onChange={(e) => {
                const val = e.target.value;
                setQuickPaste(val);
                if (val.trim().startsWith('{') && val.trim().endsWith('}')) {
                  handleDecodedQrText(val);
                }
              }}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text');
                if (pasted && (pasted.includes('{') || pasted.includes('passCode='))) {
                  e.preventDefault();
                  handleDecodedQrText(pasted);
                }
              }}
              className="font-mono text-xs"
            />

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Visitor Pass Code"
                type="text"
                required
                placeholder="Example: QR-TTPS-123456"
                value={passCode}
                onChange={(e) => setPassCode(e.target.value)}
                className="font-mono"
              />
              <Input
                label="Pass Verification Code"
                type="text"
                required
                placeholder="Security code printed under the pass"
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                className="font-mono"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <Button type="submit" variant="secondary" loading={busy} disabled={busy}>
                Check Pass Validity
              </Button>
              <Button
                type="button"
                variant="primary"
                loading={busy}
                disabled={busy || Boolean(scanResult?.tooEarlyForCheckIn)}
                icon={<CheckCircleIcon size={15} />}
                onClick={() => void runQrAction('check-in')}
              >
                Check In Guest
              </Button>
              <Button
                type="button"
                variant="outline"
                loading={busy}
                disabled={busy}
                icon={<SignOutIcon size={15} />}
                onClick={() => void runQrAction('check-out')}
              >
                Complete Visit (Check Out)
              </Button>
            </div>
          </form>
          )}
        </div>
      </ConsoleSection>

      {scanResult && (
        <ConsoleSection
          title="Visitor Pass Summary"
          actions={
            <Badge
              variant={
                scanResult.valid
                  ? 'green'
                  : scanResult.visitCompleted
                    ? 'neutral'
                    : scanResult.tooEarlyForCheckIn
                      ? 'orange'
                      : 'red'
              }
            >
              {scanResult.valid
                ? 'Genuine Pass'
                : scanResult.visitCompleted
                  ? 'Visit Completed (Checked Out)'
                  : scanResult.tooEarlyForCheckIn
                    ? `Check-In Opens ${scanResult.scheduledDate ?? 'Visit Date'}`
                    : 'Not Valid for Entry'}
            </Badge>
          }
        >
          <div className="space-y-4">
            <div className="grid gap-3 rounded-lg border border-kumo-fill bg-kumo-elevated p-4 text-xs sm:grid-cols-2">
              <div>
                <div className="text-kumo-subtle">Pass Status</div>
                <div className="mt-1">
                  <Badge
                    variant={
                      scanResult.passStatus === 'CHECKED_IN' ||
                      scanResult.passStatus === 'CHECKED_OUT'
                        ? 'green'
                        : scanResult.passStatus === 'REVOKED'
                          ? 'red'
                          : 'blue'
                    }
                  >
                    {formatQrPassStatusLabel(scanResult.passStatus)}
                  </Badge>
                </div>
              </div>
              {scanResult.bookingStatus && (
                <div>
                  <div className="text-kumo-subtle">Booking Status</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <BookingStatusBadge status={scanResult.bookingStatus} />
                    {scanResult.isTodayMatch && <Badge variant="green">Today&rsquo;s Visit</Badge>}
                  </div>
                </div>
              )}
              {scanResult.farmName && (
                <div>
                  <div className="text-kumo-subtle">Farm</div>
                  <div className="font-semibold text-kumo-strong">{scanResult.farmName}</div>
                </div>
              )}
              {scanResult.bookingCode && (
                <div>
                  <div className="text-kumo-subtle">Booking Number</div>
                  <div className="font-mono font-semibold text-kumo-strong">
                    {scanResult.bookingCode}
                  </div>
                </div>
              )}
              {scanResult.customerName && (
                <div>
                  <div className="text-kumo-subtle">Guest Name</div>
                  <div className="font-medium text-kumo-default">{scanResult.customerName}</div>
                </div>
              )}
              {typeof scanResult.guestCount === 'number' && (
                <div>
                  <div className="text-kumo-subtle">Number of Guests</div>
                  <div className="font-medium text-kumo-default">{scanResult.guestCount}</div>
                </div>
              )}
              {scanResult.experienceName && (
                <div>
                  <div className="text-kumo-subtle">Booked Activity</div>
                  <div className="font-medium text-kumo-default">{scanResult.experienceName}</div>
                </div>
              )}
              {scanResult.slotDate && (
                <div>
                  <div className="text-kumo-subtle">Scheduled Visit</div>
                  <div className="font-medium text-kumo-default">
                    {new Date(scanResult.slotDate).toLocaleDateString()} · {scanResult.startTime}–
                    {scanResult.endTime}
                  </div>
                </div>
              )}
              {typeof scanResult.totalPayablePaise === 'number' && (
                <div>
                  <div className="text-kumo-subtle">Payment</div>
                  <div className="font-semibold tabular-nums text-kumo-strong">
                    {formatInr(scanResult.totalPayablePaise)}{' '}
                    {scanResult.requiresArrivalPayment
                      ? '— Due at Farm (Pay on Arrival)'
                      : scanResult.paymentStatus
                        ? `(${scanResult.paymentStatus})`
                        : ''}
                  </div>
                </div>
              )}
              {scanResult.checkedInAt && (
                <div>
                  <div className="text-kumo-subtle">Checked In At</div>
                  <div className="text-kumo-default">
                    {new Date(scanResult.checkedInAt).toLocaleString()}
                  </div>
                </div>
              )}
              {scanResult.checkedOutAt && (
                <div>
                  <div className="text-kumo-subtle">Checked Out At</div>
                  <div className="text-kumo-default">
                    {new Date(scanResult.checkedOutAt).toLocaleString()}
                  </div>
                </div>
              )}
            </div>

            {scanResult.tooEarlyForCheckIn && (
              <div className="rounded-lg border border-amber-300 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                Scheduled visit date is{' '}
                <span className="font-mono font-semibold">{scanResult.scheduledDate}</span>.
                Advance check-in before the visit date is locked.
                {scanResult.requiresArrivalPayment
                  ? ' You may still record advance Cash / Farm UPI collection below.'
                  : ''}
              </div>
            )}

            {(scanResult.valid || scanResult.tooEarlyForCheckIn) &&
              scanResult.requiresArrivalPayment &&
              scanResult.bookingId && (
              <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-semibold text-amber-950">
                  <CurrencyInrIcon size={16} weight="duotone" />
                  <span>
                    {scanResult.isTodayMatch
                      ? `Collect Pay on Arrival (${formatInr(scanResult.totalPayablePaise ?? 0)}) Before Gate Check-In`
                      : `Record Advance Pay on Arrival (${formatInr(scanResult.totalPayablePaise ?? 0)})`}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="qr-arrival-method"
                      className="mb-1 block text-[11px] font-medium text-amber-950"
                    >
                      Payment Method
                    </label>
                    <select
                      id="qr-arrival-method"
                      value={arrivalMethod}
                      onChange={(e) => setArrivalMethod(e.target.value as 'CASH' | 'FARM_UPI')}
                      className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-2 text-xs text-kumo-default"
                    >
                      <option value="CASH">Cash at Gate</option>
                      <option value="FARM_UPI">Farm UPI Transfer</option>
                    </select>
                  </div>
                  <Input
                    label="Receipt / UPI Ref"
                    type="text"
                    placeholder="e.g. CASH-102 or UPI-99182"
                    value={arrivalReceiptRef}
                    onChange={(e) => setArrivalReceiptRef(e.target.value)}
                  />
                  <Input
                    label="Collection Note"
                    type="text"
                    value={arrivalReason}
                    onChange={(e) => setArrivalReason(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="primary"
                  loading={busy}
                  disabled={busy}
                  icon={<CurrencyInrIcon size={15} />}
                  onClick={() => void handleCollectAndCheckIn()}
                >
                  {scanResult.isTodayMatch
                    ? `Collect ${formatInr(scanResult.totalPayablePaise ?? 0)} & Check In Guest`
                    : `Record Advance Payment ${formatInr(scanResult.totalPayablePaise ?? 0)}`}
                </Button>
              </div>
            )}

            {scanResult.valid && !scanResult.requiresArrivalPayment && (
              <div className="flex flex-wrap items-center gap-2 border-t border-kumo-fill pt-3">
                {scanResult.nextAction === 'CHECK_IN' && (
                  <Button
                    type="button"
                    variant="primary"
                    loading={busy}
                    disabled={busy}
                    icon={<CheckCircleIcon size={15} />}
                    onClick={() =>
                      scanResult.source === 'booking' && scanResult.bookingId
                        ? void runBookingGateAction('check-in', scanResult.bookingId)
                        : void runQrAction('check-in', scanResult.passCode, signature)
                    }
                  >
                    Check In Guest
                  </Button>
                )}
                {scanResult.nextAction === 'CHECK_OUT' && (
                  <Button
                    type="button"
                    variant="primary"
                    loading={busy}
                    disabled={busy}
                    icon={<SignOutIcon size={15} />}
                    onClick={() =>
                      scanResult.source === 'booking' && scanResult.bookingId
                        ? void runBookingGateAction('check-out', scanResult.bookingId)
                        : void runQrAction('check-out', scanResult.passCode, signature)
                    }
                  >
                    Complete Visit (Check Out)
                  </Button>
                )}
                {scanResult.bookingStatus && (
                  <span className="text-[11px] text-kumo-subtle">
                    Stage: {formatBookingStatusLabel(scanResult.bookingStatus)}
                  </span>
                )}
              </div>
            )}
          </div>
        </ConsoleSection>
      )}
    </div>
  );
}
