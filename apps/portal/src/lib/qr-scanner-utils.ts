import { parseQrPassInput } from '@ttps/shared';
import jsQR from 'jsqr';
import type { ApiErrorPayload } from './portal-api';

export interface ParsedQrPayloadResult {
  ok: true;
  passCode: string;
  signature: string;
}

export interface ParsedQrPayloadError {
  ok: false;
  error: string;
}

export function parseAndExplainQrPayload(
  raw: string
): ParsedQrPayloadResult | ParsedQrPayloadError {
  const parsed = parseQrPassInput(raw);
  if (parsed.ok) {
    return parsed;
  }
  switch (parsed.reason) {
    case 'EMPTY':
      return { ok: false, error: 'Please scan a QR code or paste the visitor pass details.' };
    case 'MISSING_SIGNATURE':
      return {
        ok: false,
        error:
          'Found a Visitor Pass Code without its Pass Verification Code. Scan the full QR image or enter both codes below.',
      };
    case 'INVALID_FORMAT':
    default:
      return {
        ok: false,
        error:
          'This QR code does not look like a TTPS visitor pass. Check that both the pass code and verification code are included.',
      };
  }
}

export function decodeQrFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  inversionAttempts: 'dontInvert' | 'attemptBoth' = 'attemptBoth'
): ParsedQrPayloadResult | ParsedQrPayloadError {
  const detected = jsQR(data, width, height, { inversionAttempts });
  if (!detected?.data) {
    return {
      ok: false,
      error: 'No readable QR code was found in that image. Hold the pass steady or enter the pass codes manually.',
    };
  }
  return parseAndExplainQrPayload(detected.data);
}

export function mapQrApiErrorMessage(err: unknown): string {
  const apiErr = (err ?? {}) as Partial<ApiErrorPayload>;
  switch (apiErr.code) {
    case 'INVALID_QR_SIGNATURE':
      return 'This pass security signature does not match. Ask the visitor to reopen their pass from My Bookings or re-scan carefully.';
    case 'QR_PASS_NOT_FOUND':
      return 'No booking pass matches that code. Double-check the pass code for typos.';
    case 'QR_PASS_DATE_EXPIRED':
      return apiErr.message || 'This visitor pass is for a past date and can no longer be checked in.';
    case 'QR_PASS_NOT_YET_VALID':
      return apiErr.message || 'Guest check-in opens on the scheduled visit date. Advance check-in before the visit date is blocked.';
    case 'ARRIVAL_PAYMENT_DATE_EXPIRED':
      return apiErr.message || 'This visit date has already passed; Pay on Arrival can no longer be collected.';
    case 'ARRIVAL_PAYMENT_REQUIRED':
      return 'This is a Pay on Arrival booking. Collect Cash or Farm UPI below before checking the guest in.';
    case 'ARRIVAL_PAYMENT_INVALID_STATE':
      return 'Pay on Arrival was already collected or this reservation is no longer awaiting payment.';
    case 'ARRIVAL_AMOUNT_MISMATCH':
      return 'Collected payment amount must match the booking total exactly.';
    case 'QR_CHECKIN_INVALID_STATE':
      return apiErr.message || 'This pass cannot be checked in right now (it may already be checked in, cancelled, or expired).';
    case 'QR_CHECKOUT_INVALID_STATE':
      return apiErr.message || 'Guests must be checked in before completing check-out.';
    case 'QR_CHECKIN_FORBIDDEN':
    case 'ARRIVAL_COLLECTION_FORBIDDEN':
      return 'Your account is not authorized for this farm. Only the farm owner, Admin, or assigned district Staff can handle this pass.';
    case 'MFA_REQUIRED':
      return 'Two-factor verification (MFA) is required for Staff and Admin accounts before scanning passes. Please sign in again with your 6-digit code.';
    default:
      return (
        apiErr.message ||
        'Could not process this visitor pass. Please check the pass code and verification code.'
      );
  }
}

export function mapCameraAccessError(err: unknown): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Camera scanning requires HTTPS or localhost. Use "Upload QR Image" or "Paste / Enter Code" instead.';
  }
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name ?? '')
      : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Camera permission was blocked. Allow camera access in your browser site settings, or upload a QR photo instead.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No camera was detected on this device. Upload a photo of the QR pass or enter the pass details below.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Your camera is currently being used by another app. Close the other app or upload the QR image below.';
  }
  return 'Could not start the camera scanner on this browser. Upload a QR image or enter the codes manually.';
}
