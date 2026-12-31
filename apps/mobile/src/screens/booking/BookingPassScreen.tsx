import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import * as Clipboard from 'expo-clipboard';
import * as Sharing from 'expo-sharing';
import { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line } from 'react-native-svg';
import ViewShot from 'react-native-view-shot';
import {
  AppButton,
  AppCard,
  AppIcon,
  AppText,
  ErrorState,
  LoadingView,
} from '../../components/ui';
import { APP_ICON_SOURCE } from '../../lib/brand-assets';
import {
  QrPassEligibilityState,
  buildBackendQrPayload,
  evaluateBookingQrPassEligibility,
} from '../../lib/qr-pass';
import { MobileBookingItem, fetchCustomerBookingById } from '../../mobile-api';
import { formatMobileDateRange } from '../../components/booking/DateRangeSlotCalendar';
import { colors, radius, shadows, spacing } from '../../theme';

export interface BookingPassScreenProps {
  bookingId: string;
  locale: SupportedLocale;
  onBack: () => void;
}

function describeInactivePass(state: QrPassEligibilityState): {
  title: string;
  message: string;
} {
  switch (state) {
    case 'CHECKED_IN':
      return {
        title: 'Already Checked In',
        message: 'Your gate pass has been scanned and checked in at the farm.',
      };
    case 'COMPLETED':
      return {
        title: 'Visit Completed',
        message: 'This visit is completed and the gate pass is no longer active.',
      };
    case 'REVOKED':
      return {
        title: 'Gate Pass Revoked',
        message: 'This gate pass has been revoked and cannot be used for entry.',
      };
    case 'EXPIRED':
      return {
        title: 'Gate Pass Expired',
        message: 'The scheduled visit date has passed or the booking expired.',
      };
    case 'CANCELLED':
      return {
        title: 'Booking Cancelled',
        message: 'Cancelled bookings do not have an active gate pass.',
      };
    case 'REFUNDED':
      return {
        title: 'Booking Refunded',
        message: 'This payment was refunded and the gate pass is inactive.',
      };
    case 'PENDING_PAYMENT':
      return {
        title: 'Payment Pending',
        message: 'Complete payment first. Your QR gate pass activates once payment is confirmed.',
      };
    default:
      return {
        title: 'Gate Pass Unavailable',
        message: 'No active gate pass is available for this booking.',
      };
  }
}

function PulseDot({ color, size = 8 }: { color: string; size?: number }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1700,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 2.5] });
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });

  return (
    <View style={{ width: size, height: size }}>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { borderRadius: size / 2, backgroundColor: color, opacity, transform: [{ scale }] },
        ]}
      />
      <View style={{ flex: 1, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

function TearLine() {
  return (
    <View style={styles.tearRow}>
      <View style={[styles.notch, styles.notchLeft]} />
      <Svg width="100%" height={2}>
        <Line
          x1={18}
          y1={1}
          x2="96%"
          y2={1}
          stroke={colors.borderStrong}
          strokeWidth={1.5}
          strokeDasharray="5 5"
          strokeLinecap="round"
        />
      </Svg>
      <View style={[styles.notch, styles.notchRight]} />
    </View>
  );
}

export function BookingPassScreen({ bookingId, locale, onBack }: BookingPassScreenProps) {
  const insets = useSafeAreaInsets();
  const [booking, setBooking] = useState<MobileBookingItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [frontHeight, setFrontHeight] = useState(390);
  const [backHeight, setBackHeight] = useState(460);

  const flipAnim = useRef(new Animated.Value(0)).current;
  const frontCardRef = useRef<ComponentRef<typeof ViewShot>>(null);

  const loadPass = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCustomerBookingById(bookingId);
      setBooking(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load gate pass');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    void loadPass();
  }, [loadPass]);

  function toggleFlip() {
    const next = !flipped;
    setFlipped(next);
    Animated.timing(flipAnim, {
      toValue: next ? 1 : 0,
      duration: 540,
      easing: Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }

  async function handleCopyPassCode(passCode: string) {
    await Clipboard.setStringAsync(passCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function handleShare(b: MobileBookingItem) {
    if (sharing) return;
    setSharing(true);
    try {
      const canShareFile = await Sharing.isAvailableAsync();
      const captureFn = frontCardRef.current?.capture;
      if (canShareFile && typeof captureFn === 'function') {
        const uri = await captureFn();
        await Sharing.shareAsync(uri, {
          mimeType: 'image/png',
          dialogTitle: `TTPS Visit Pass · ${b.bookingCode}`,
          UTI: 'public.png',
        });
        return;
      }
    } catch {
      // Fall back to text share if capture fails on a platform
    } finally {
      setSharing(false);
    }
    const farmName = pickBilingualText({ en: b.farm.name, ta: b.farm.nameTa }, locale);
    await Share.share({
      title: `TTPS Visit Pass · ${b.bookingCode}`,
      message: `${farmName} — ${formatMobileDateRange(b.slot.slotDate, b.endSlotDate, b.daysCount)} (${b.slot.startTime}–${b.slot.endTime}) · Ref ${b.bookingCode}`,
    }).catch(() => {});
  }

  const eligibility = booking ? evaluateBookingQrPassEligibility(booking) : 'UNAVAILABLE';
  const inactiveInfo = describeInactivePass(eligibility);
  const paymentStatus = booking?.payments?.[0]?.status ?? 'UNPAID';
  const isActive = eligibility === 'ACTIVE' && Boolean(booking?.qrPass);

  const frontRotate = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotate = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const frontOpacity = flipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
  const backOpacity = flipAnim.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [0, 0, 1, 1] });

  const currentStepIdx = !booking
    ? 0
    : booking.status === 'COMPLETED'
      ? 3
      : booking.status === 'CHECKED_IN'
        ? 2
        : booking.status === 'CONFIRMED' || booking.status === 'ARRIVAL_RESERVED'
          ? 2
          : 1;

  const steps = booking
    ? [
        { key: 'booked', title: 'Booking Created', note: booking.bookingCode, time: 'Done' },
        {
          key: 'payment',
          title: booking.status === 'ARRIVAL_RESERVED' ? 'Pay on Arrival' : 'Payment Verified',
          note: `Status: ${paymentStatus}`,
          time: booking.status === 'PENDING_PAYMENT' ? 'Pending' : 'Done',
        },
        {
          key: 'checkin',
          title: 'Farm Gate Check-In',
          note: `${formatMobileDateRange(booking.slot.slotDate, booking.endSlotDate, booking.daysCount)} · ${booking.slot.startTime}–${booking.slot.endTime}`,
          time: currentStepIdx === 2 ? 'Next' : currentStepIdx > 2 ? 'Done' : 'Upcoming',
        },
        {
          key: 'complete',
          title: 'Visit Complete',
          note: 'Share a verified review afterwards',
          time: booking.status === 'COMPLETED' ? 'Done' : 'Later',
        },
      ]
    : [];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.xl },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Wallet Header */}
      <View style={styles.headerRow}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.circleBtn}
        >
          <AppText variant="label" color="textPrimary">
            ←
          </AppText>
        </Pressable>
        <View style={styles.headerCenter}>
          <AppText variant="h3" color="deepHarvestGreen">
            {locale === 'ta' ? 'நுழைவுச் சீட்டு' : 'Visit Pass'}
          </AppText>
          {booking ? (
            <AppText variant="caption" color="textMuted">
              {booking.slot.slotDate.slice(0, 10)}
            </AppText>
          ) : null}
        </View>
        <Pressable
          onPress={() => void loadPass()}
          accessibilityRole="button"
          accessibilityLabel="Refresh pass"
          style={styles.circleBtn}
        >
          <AppIcon name="sparkles" size={16} color={colors.deepHarvestGreen} strokeWidth={2} />
        </Pressable>
      </View>

      {loading && !booking ? <LoadingView message="Loading authoritative gate pass..." /> : null}
      {error ? <ErrorState message={error} onRetry={() => void loadPass()} /> : null}

      {booking ? (
        <>
          {/* Live Status Strip */}
          <View style={styles.statusStrip}>
            <View
              style={[
                styles.statusPill,
                { backgroundColor: isActive ? colors.successSurface : colors.warmTerracottaTint },
              ]}
            >
              <PulseDot color={isActive ? colors.success : colors.terracottaAccent} />
              <AppText variant="caption" color={isActive ? 'success' : 'terracottaAccent'}>
                {isActive ? 'Active Pass' : inactiveInfo.title}
              </AppText>
            </View>
            <AppText variant="caption" color="textSecondary">
              {booking.guestCount} {booking.guestCount === 1 ? 'guest' : 'guests'} · {booking.bookingCode}
            </AppText>
          </View>

          {isActive && booking.qrPass ? (
            <>
              {/* 3D Flipping Wallet Pass (dynamic height prevents overlapping action buttons) */}
              <Pressable
                onPress={toggleFlip}
                style={[styles.passStage, { height: Math.max(frontHeight, backHeight) }]}
              >
                {/* Front Face */}
                <Animated.View
                  pointerEvents={flipped ? 'none' : 'auto'}
                  onLayout={(e) => {
                    const h = Math.ceil(e.nativeEvent.layout.height);
                    if (h > 0 && h !== frontHeight) setFrontHeight(h);
                  }}
                  style={[
                    styles.passFace,
                    styles.passFaceFront,
                    shadows.raised,
                    {
                      opacity: frontOpacity,
                      transform: [{ perspective: 1200 }, { rotateY: frontRotate }],
                    },
                  ]}
                >
                  <ViewShot
                    ref={frontCardRef}
                    options={{ format: 'png', quality: 1, result: 'tmpfile' }}
                    style={styles.captureInner}
                  >
                  <View style={styles.band}>
                    <Svg width={180} height={180} style={styles.bandRings} pointerEvents="none">
                      <Circle cx={130} cy={30} r={54} stroke="#FAF9F6" strokeOpacity={0.1} strokeWidth={1.5} fill="none" />
                      <Circle cx={130} cy={30} r={96} stroke="#FAF9F6" strokeOpacity={0.08} strokeWidth={1.5} fill="none" />
                    </Svg>
                    <View style={styles.bandTop}>
                      <View style={styles.brandMark}>
                        <Image
                          source={APP_ICON_SOURCE}
                          style={styles.brandIconImg}
                          resizeMode="cover"
                        />
                      </View>
                      <AppText variant="label" color="textOnPrimary" style={styles.flexOne}>
                        TTPS Visit Pass
                      </AppText>
                      <AppText variant="caption" color="softSage">
                        {booking.bookingCode}
                      </AppText>
                    </View>
                    <AppText variant="h2" color="textOnPrimary" numberOfLines={2} style={styles.bandTitle}>
                      {pickBilingualText({ en: booking.farm.name, ta: booking.farm.nameTa }, locale)}
                    </AppText>
                    <AppText variant="caption" color="softSage" numberOfLines={1}>
                      {pickBilingualText(
                        { en: booking.experience.titleEn, ta: booking.experience.titleTa },
                        locale,
                      )}
                    </AppText>
                  </View>

                  <View style={styles.passFields}>
                    <View style={styles.fieldRow}>
                      <View style={styles.flexOne}>
                        <AppText variant="caption" color="textMuted">
                          VISIT DATE
                        </AppText>
                        <AppText variant="label" color="textPrimary">
                          {booking.slot.slotDate.slice(0, 10)}
                        </AppText>
                      </View>
                      <View style={styles.flexOne}>
                        <AppText variant="caption" color="textMuted">
                          TIME SLOT
                        </AppText>
                        <AppText variant="label" color="deepHarvestGreen">
                          {booking.slot.startTime}–{booking.slot.endTime}
                        </AppText>
                      </View>
                      <View style={styles.alignEnd}>
                        <AppText variant="caption" color="textMuted">
                          GUESTS
                        </AppText>
                        <AppText variant="label" color="textPrimary">
                          {booking.guestCount}
                        </AppText>
                      </View>
                    </View>
                  </View>

                  <TearLine />

                  <View style={styles.qrStub}>
                    <View style={styles.qrQuietZone}>
                      <QRCode
                        value={buildBackendQrPayload(booking.qrPass)}
                        size={112}
                        color={colors.deepHarvestGreen}
                        backgroundColor="#FFFFFF"
                      />
                    </View>
                    <View style={styles.qrMeta}>
                      <AppText variant="caption" color="textMuted">
                        SCAN AT FARM GATE
                      </AppText>
                      <AppText variant="h3" color="deepHarvestGreen" numberOfLines={1}>
                        {booking.qrPass.passCode}
                      </AppText>
                      <AppText variant="caption" color="textSecondary">
                        Tap card to flip for full visit details
                      </AppText>
                      <View style={styles.flipChip}>
                        <AppText variant="caption" color="deepHarvestGreen">
                          Details ↻
                        </AppText>
                      </View>
                    </View>
                  </View>
                  </ViewShot>
                </Animated.View>

                {/* Back Face */}
                <Animated.View
                  pointerEvents={flipped ? 'auto' : 'none'}
                  onLayout={(e) => {
                    const h = Math.ceil(e.nativeEvent.layout.height);
                    if (h > 0 && h !== backHeight) setBackHeight(h);
                  }}
                  style={[
                    styles.passFace,
                    styles.passFaceBack,
                    shadows.raised,
                    {
                      opacity: backOpacity,
                      transform: [{ perspective: 1200 }, { rotateY: backRotate }],
                    },
                  ]}
                >
                  <View style={styles.band}>
                    <AppText variant="caption" color="softSage">
                      VISIT DETAILS
                    </AppText>
                    <AppText variant="h2" color="textOnPrimary">
                      {booking.bookingCode}
                    </AppText>
                  </View>
                  <View style={styles.backBody}>
                    <View style={styles.expDetailBox}>
                      <View style={styles.expTitleRow}>
                        <AppIcon name="leaf" size={14} color={colors.deepHarvestGreen} strokeWidth={2.2} />
                        <AppText variant="caption" color="deepHarvestGreen">
                          EXPERIENCE
                        </AppText>
                      </View>
                      <AppText variant="h3" color="deepHarvestGreen" numberOfLines={2}>
                        {pickBilingualText(
                          { en: booking.experience.titleEn, ta: booking.experience.titleTa },
                          locale,
                        )}
                      </AppText>
                      {typeof booking.experience.durationMinutes === 'number' &&
                      booking.experience.durationMinutes > 0 ? (
                        <View style={styles.durationPill}>
                          <AppText variant="caption" color="terracottaAccent">
                            {booking.experience.durationMinutes} minutes
                          </AppText>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.fieldRow}>
                      <View style={styles.flexOne}>
                        <AppText variant="caption" color="textMuted">
                          START
                        </AppText>
                        <AppText variant="label" color="textPrimary">
                          {booking.slot.slotDate.slice(0, 10)}
                        </AppText>
                        <AppText variant="caption" color="deepHarvestGreen">
                          {booking.slot.startTime}
                        </AppText>
                      </View>
                      <View style={styles.alignEnd}>
                        <AppText variant="caption" color="textMuted">
                          END
                        </AppText>
                        <AppText variant="label" color="textPrimary">
                          {(booking.endSlotDate ?? booking.slot.slotDate).slice(0, 10)}
                        </AppText>
                        <AppText variant="caption" color="deepHarvestGreen">
                          {booking.slot.endTime}
                        </AppText>
                      </View>
                    </View>

                    <View style={styles.fieldRow}>
                      <View style={styles.flexOne}>
                        <AppText variant="caption" color="textMuted">
                          BOOKING STATUS
                        </AppText>
                        <AppText variant="label" color="deepHarvestGreen">
                          {booking.status}
                        </AppText>
                      </View>
                      <View style={styles.alignEnd}>
                        <AppText variant="caption" color="textMuted">
                          TOTAL
                        </AppText>
                        <AppText variant="label" color="textPrimary">
                          ₹{(booking.totalPayablePaise / 100).toFixed(2)}
                        </AppText>
                      </View>
                    </View>
                    <View style={styles.fieldRow}>
                      <View style={styles.flexOne}>
                        <AppText variant="caption" color="textMuted">
                          PAYMENT
                        </AppText>
                        <AppText variant="label" color="textPrimary">
                          {paymentStatus}
                        </AppText>
                      </View>
                      <View style={styles.alignEnd}>
                        <AppText variant="caption" color="textMuted">
                          PASS STATUS
                        </AppText>
                        <AppText variant="label" color="success">
                          {booking.qrPass.status}
                        </AppText>
                      </View>
                    </View>
                    <View style={styles.arrivalBox}>
                      <AppText variant="caption" color="deepHarvestGreen">
                        Arrival Instructions
                      </AppText>
                      <AppText variant="caption" color="textSecondary">
                        {booking.status === 'ARRIVAL_RESERVED'
                          ? `Pay ₹${(booking.totalPayablePaise / 100).toFixed(2)} at the farm gate before check-in.`
                          : 'Show your QR code on the front of this pass to farm staff upon arrival.'}
                      </AppText>
                    </View>
                    <View style={styles.flipChip}>
                      <AppText variant="caption" color="deepHarvestGreen">
                        ← Back to QR Pass
                      </AppText>
                    </View>
                  </View>
                </Animated.View>
              </Pressable>

              {/* Actions */}
              <View style={styles.actionRow}>
                <AppButton
                  label={copied ? 'Code Copied' : 'Copy Pass Code'}
                  variant="primary"
                  style={styles.flexOne}
                  onPress={() => void handleCopyPassCode(booking.qrPass!.passCode)}
                />
                <AppButton
                  label={sharing ? 'Preparing...' : 'Share Card'}
                  variant="outline"
                  disabled={sharing}
                  onPress={() => void handleShare(booking)}
                />
              </View>
            </>
          ) : (
            <AppCard tone="sand" elevated={false} style={styles.cardRounded}>
              <AppText variant="h3" color="terracottaAccent">
                {inactiveInfo.title}
              </AppText>
              <AppText variant="bodySmall" color="textPrimary">
                {inactiveInfo.message}
              </AppText>
              {booking.qrPass ? (
                <AppText variant="caption" color="textMuted">
                  Pass Reference: {booking.qrPass.passCode} ({booking.qrPass.status})
                </AppText>
              ) : null}
            </AppCard>
          )}

          {/* Visit Timeline */}
          <View style={styles.timeline}>
            <AppText variant="h3" color="deepHarvestGreen">
              Visit Timeline
            </AppText>
            {steps.map((step, idx) => {
              const done = idx < currentStepIdx;
              const current = idx === currentStepIdx;
              const last = idx === steps.length - 1;
              return (
                <View key={step.key} style={styles.stepRow}>
                  <View style={styles.stepRail}>
                    <View
                      style={[
                        styles.stepDot,
                        done
                          ? styles.stepDotDone
                          : current
                            ? styles.stepDotCurrent
                            : undefined,
                      ]}
                    >
                      {done ? (
                        <AppIcon name="check-circle" size={14} color={colors.warmAlabaster} strokeWidth={2.6} />
                      ) : current ? (
                        <PulseDot color={colors.deepHarvestGreen} size={8} />
                      ) : null}
                    </View>
                    {!last ? (
                      <View style={[styles.stepLine, done ? styles.stepLineDone : undefined]} />
                    ) : null}
                  </View>
                  <View style={[styles.stepCard, current ? styles.stepCardCurrent : undefined]}>
                    <View style={styles.flexOne}>
                      <AppText variant="label" color={done ? 'textMuted' : 'textPrimary'}>
                        {step.title}
                      </AppText>
                      <AppText variant="caption" color="textSecondary">
                        {step.note}
                      </AppText>
                    </View>
                    <AppText variant="caption" color={current ? 'deepHarvestGreen' : 'textMuted'}>
                      {step.time}
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  content: { paddingHorizontal: 18, paddingTop: spacing.sm, gap: spacing.md },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: { alignItems: 'center' },
  statusStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 30,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
  },
  passStage: { position: 'relative' },
  passFace: {
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    backfaceVisibility: 'hidden',
  },
  passFaceFront: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  captureInner: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    overflow: 'hidden',
  },
  passFaceBack: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  band: {
    backgroundColor: colors.deepHarvestGreen,
    padding: spacing.md,
    gap: 4,
    overflow: 'hidden',
  },
  bandRings: { position: 'absolute', top: 0, right: 0 },
  bandTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginBottom: 6 },
  brandMark: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.warmAlabaster,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandIconImg: {
    width: 30,
    height: 30,
    borderRadius: 15,
  },
  bandTitle: { lineHeight: 24 },
  passFields: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  fieldRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  tearRow: { height: 22, justifyContent: 'center' },
  notch: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.warmAlabaster,
    borderWidth: 1,
    borderColor: colors.border,
    zIndex: 1,
  },
  notchLeft: { left: -11 },
  notchRight: { right: -11 },
  qrStub: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingTop: 6,
    paddingBottom: spacing.md,
  },
  qrQuietZone: {
    backgroundColor: '#FFFFFF',
    padding: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  qrMeta: { flex: 1, gap: 4, alignItems: 'flex-start' },
  flipChip: {
    marginTop: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.softSage,
  },
  backBody: { padding: spacing.md, gap: spacing.md },
  expDetailBox: {
    backgroundColor: colors.softSage,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: 4,
  },
  expTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  durationPill: {
    alignSelf: 'flex-start',
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginTop: 2,
  },
  arrivalBox: {
    borderRadius: radius.md,
    backgroundColor: colors.sandSurface,
    padding: spacing.sm,
    gap: 2,
  },
  actionRow: { flexDirection: 'row', gap: spacing.xs },
  cardRounded: { borderRadius: 20 },
  timeline: { gap: spacing.xs, marginTop: spacing.xs },
  stepRow: { flexDirection: 'row', gap: spacing.sm },
  stepRail: { width: 28, alignItems: 'center', paddingTop: 12 },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: colors.deepHarvestGreen, borderColor: colors.deepHarvestGreen },
  stepDotCurrent: { borderColor: colors.deepHarvestGreen, backgroundColor: colors.softSage },
  stepLine: { width: 2, flex: 1, backgroundColor: colors.border, marginTop: 4, marginBottom: -8 },
  stepLineDone: { backgroundColor: colors.deepHarvestGreen },
  stepCard: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.sm,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  stepCardCurrent: { borderColor: colors.deepHarvestGreen },
  flexOne: { flex: 1 },
  alignEnd: { alignItems: 'flex-end' },
});
