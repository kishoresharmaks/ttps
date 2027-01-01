import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line } from 'react-native-svg';
import { useAuth } from '../../auth/AuthContext';
import {
  AppButton,
  AppCard,
  AppIcon,
  AppText,
  ErrorState,
  LoadingView,
} from '../../components/ui';
import { canCancelBooking, canReviewBooking, hasRefundRecord } from '../../lib/booking-lifecycle';
import { clearActiveHoldContext, saveActiveHoldContext } from '../../lib/booking-recovery';
import { APP_ICON_SOURCE } from '../../lib/brand-assets';
import { canShowViewGatePassButton } from '../../lib/qr-pass';
import { PaymentFlowOutcome, executeNativeRazorpayPaymentFlow } from '../../lib/razorpay-flow';
import {
  MobileBookingItem,
  computeRemainingHoldSeconds,
  confirmSandboxPayment,
  fetchCustomerBookingById,
} from '../../mobile-api';
import { formatMobileDateRange } from '../../components/booking/DateRangeSlotCalendar';
import { colors, radius, shadows, spacing } from '../../theme';

export interface BookingHoldScreenProps {
  bookingId: string;
  locale: SupportedLocale;
  onBack: () => void;
  onBookAnotherDate: (farmSlug: string) => void;
  onOpenMyBookings: () => void;
  onOpenPass?: (bookingId: string) => void;
  onOpenCancel?: (bookingId: string) => void;
  onOpenRefund?: (bookingId: string) => void;
  onOpenReview?: (bookingId: string) => void;
}

function formatCountdown(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

export function BookingHoldScreen({
  bookingId,
  locale,
  onBack,
  onBookAnotherDate,
  onOpenMyBookings,
  onOpenPass,
  onOpenCancel,
  onOpenRefund,
  onOpenReview,
}: BookingHoldScreenProps) {
  const { user, profile } = useAuth();
  const insets = useSafeAreaInsets();
  const [booking, setBooking] = useState<MobileBookingItem | null>(null);
  const [remainingSecs, setRemainingSecs] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [paying, setPaying] = useState(false);
  const payingMutexRef = useRef(false);
  const [paymentOutcome, setPaymentOutcome] = useState<PaymentFlowOutcome | null>(null);

  const syncBookingState = useCallback(
    async (data: MobileBookingItem) => {
      setBooking(data);
      if (data.status === 'PENDING_PAYMENT') {
        setRemainingSecs(computeRemainingHoldSeconds(data.expiresAt));
        if (data.farm.slug) {
          await saveActiveHoldContext({
            bookingId: data.id,
            farmSlug: data.farm.slug,
            farmName: pickBilingualText({ en: data.farm.name, ta: data.farm.nameTa }, locale),
          });
        }
      } else {
        setRemainingSecs(0);
        await clearActiveHoldContext();
      }
    },
    [locale],
  );

  const loadBooking = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCustomerBookingById(bookingId);
      await syncBookingState(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load booking details');
    } finally {
      setLoading(false);
    }
  }, [bookingId, syncBookingState]);

  useEffect(() => {
    void loadBooking();
  }, [loadBooking]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void loadBooking();
      }
    });
    return () => sub.remove();
  }, [loadBooking]);

  useEffect(() => {
    if (!booking || booking.status !== 'PENDING_PAYMENT' || !booking.expiresAt) {
      return undefined;
    }
    const timer = setInterval(() => {
      const next = computeRemainingHoldSeconds(booking.expiresAt);
      setRemainingSecs(next);
      if (next === 0) {
        clearInterval(timer);
        void loadBooking();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [booking, loadBooking]);

  async function handlePayNow() {
    if (payingMutexRef.current) return;
    payingMutexRef.current = true;
    setPaying(true);
    setError(null);
    setPaymentOutcome(null);

    try {
      const outcome = await executeNativeRazorpayPaymentFlow(bookingId, {
        name: profile?.fullName ?? user?.fullName,
        email: profile?.email ?? user?.email,
        phone: profile?.phone ?? user?.phone,
      });
      setPaymentOutcome(outcome);
      if (outcome.booking) {
        await syncBookingState(outcome.booking);
      }
    } finally {
      payingMutexRef.current = false;
      setPaying(false);
    }
  }

  async function handleSandboxPay(outcome: 'CAPTURED' | 'FAILED') {
    if (payingMutexRef.current) return;
    payingMutexRef.current = true;
    setPaying(true);
    setError(null);
    setPaymentOutcome(null);

    try {
      await confirmSandboxPayment(bookingId, outcome);
      const latest = await fetchCustomerBookingById(bookingId);
      await syncBookingState(latest);
      if (latest.status === 'CONFIRMED' || latest.payments?.[0]?.status === 'CAPTURED') {
        setPaymentOutcome({
          kind: 'CONFIRMED',
          booking: latest,
          message: 'Sandbox test payment confirmed. Your booking and QR gate pass are ready.',
        });
      } else {
        setPaymentOutcome({
          kind: 'FAILED',
          booking: latest,
          message: 'Sandbox test payment marked as failed.',
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete sandbox payment');
    } finally {
      payingMutexRef.current = false;
      setPaying(false);
    }
  }

  const latestPayment = booking?.payments?.[0];
  const paymentStatus = latestPayment?.status ?? 'UNPAID';
  const paymentProvider = latestPayment?.provider ?? 'RAZORPAY';
  const isHoldActive = booking?.status === 'PENDING_PAYMENT' && remainingSecs > 0;
  const isExpired =
    booking?.status === 'EXPIRED' ||
    (booking?.status === 'PENDING_PAYMENT' && remainingSecs === 0);
  const canPayRazorpay = isHoldActive && paymentProvider === 'RAZORPAY';
  const canPaySandbox = isHoldActive && paymentProvider === 'SANDBOX';
  const isConfirmedLike =
    booking?.status === 'CONFIRMED' || booking?.status === 'ARRIVAL_RESERVED';

  const statusTone = isHoldActive
    ? { bg: colors.warmTerracottaTint, color: colors.terracottaAccent, label: 'Hold Active' }
    : isConfirmedLike
      ? {
          bg: colors.successSurface,
          color: colors.success,
          label: booking?.status === 'ARRIVAL_RESERVED' ? 'Pay on Arrival' : 'Confirmed',
        }
      : isExpired
        ? { bg: colors.errorSurface, color: colors.error, label: 'Expired' }
        : { bg: colors.softSage, color: colors.deepHarvestGreen, label: booking?.status ?? 'Details' };

  const currentStepIdx = !booking
    ? 0
    : booking.status === 'COMPLETED'
      ? 3
      : booking.status === 'CHECKED_IN'
        ? 2
        : isConfirmedLike
          ? 2
          : 1;

  const steps = booking
    ? [
        { key: 'booked', title: 'Reservation Created', note: booking.bookingCode, time: 'Done' },
        {
          key: 'payment',
          title: booking.status === 'ARRIVAL_RESERVED' ? 'Pay on Arrival' : 'Payment Verification',
          note: `${paymentStatus} · ${paymentProvider}`,
          time: isHoldActive ? formatCountdown(remainingSecs) : booking.status === 'PENDING_PAYMENT' ? 'Pending' : 'Done',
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
      {/* Wallet-style Header */}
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
            {locale === 'ta' ? 'முன்பதிவு விவரங்கள்' : 'Booking Details'}
          </AppText>
          {booking ? (
            <AppText variant="caption" color="textMuted">
              {formatMobileDateRange(booking.slot.slotDate, booking.endSlotDate, booking.daysCount)}
            </AppText>
          ) : null}
        </View>
        <Pressable
          onPress={() => void loadBooking()}
          accessibilityRole="button"
          accessibilityLabel="Refresh booking"
          style={styles.circleBtn}
        >
          <AppIcon name="sparkles" size={16} color={colors.deepHarvestGreen} strokeWidth={2} />
        </Pressable>
      </View>

      {loading && !booking ? <LoadingView message="Verifying booking status..." /> : null}
      {error ? <ErrorState message={error} onRetry={() => void loadBooking()} /> : null}

      {paymentOutcome ? (
        <AppCard
          tone={
            paymentOutcome.kind === 'CONFIRMED'
              ? 'tint'
              : paymentOutcome.kind === 'FAILED' || paymentOutcome.kind === 'EXPIRED'
                ? 'surface'
                : 'sand'
          }
          elevated={false}
          style={styles.cardRounded}
        >
          <AppText
            variant="h3"
            color={
              paymentOutcome.kind === 'CONFIRMED'
                ? 'success'
                : paymentOutcome.kind === 'FAILED' || paymentOutcome.kind === 'EXPIRED'
                  ? 'error'
                  : 'terracottaAccent'
            }
          >
            {paymentOutcome.kind === 'CONFIRMED'
              ? 'Payment Confirmed'
              : paymentOutcome.kind === 'VERIFICATION_PENDING'
                ? 'Payment Verification Pending'
                : paymentOutcome.kind === 'CANCELLED'
                  ? 'Checkout Cancelled'
                  : paymentOutcome.kind === 'EXPIRED'
                    ? 'Hold Expired'
                    : 'Payment Not Completed'}
          </AppText>
          <AppText variant="bodySmall" color="textPrimary">
            {paymentOutcome.message}
          </AppText>
        </AppCard>
      ) : null}

      {booking ? (
        <>
          {/* Live Status Strip */}
          <View style={styles.statusStrip}>
            <View style={[styles.statusPill, { backgroundColor: statusTone.bg }]}>
              <PulseDot color={statusTone.color} />
              <AppText variant="caption" style={{ color: statusTone.color }}>
                {statusTone.label}
              </AppText>
            </View>
            {isHoldActive ? (
              <AppText variant="label" color="terracottaAccent">
                Expires in {formatCountdown(remainingSecs)}
              </AppText>
            ) : (
              <AppText variant="caption" color="textSecondary">
                {booking.bookingCode}
              </AppText>
            )}
          </View>

          {isExpired ? (
            <AppCard tone="sand" elevated={false} style={styles.cardRounded}>
              <AppText variant="h3" color="error">
                Reservation Hold Expired
              </AppText>
              <AppText variant="bodySmall" color="textSecondary">
                This unpaid hold expired and the date was released. Please choose another open
                slot if you still plan to visit.
              </AppText>
              {booking.farm.slug ? (
                <AppButton
                  label="Book Another Date"
                  variant="primary"
                  onPress={() => onBookAnotherDate(booking.farm.slug!)}
                />
              ) : null}
            </AppCard>
          ) : null}

          {/* Wallet Ticket Card */}
          <View style={[styles.ticketCard, shadows.raised]}>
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
                  TTPS Reservation
                </AppText>
                <AppText variant="caption" color="softSage">
                  {booking.bookingCode}
                </AppText>
              </View>
              <AppText variant="h2" color="textOnPrimary" style={styles.bandTitle}>
                {pickBilingualText({ en: booking.farm.name, ta: booking.farm.nameTa }, locale)}
              </AppText>
              <AppText variant="caption" color="softSage">
                {pickBilingualText(
                  { en: booking.experience.titleEn, ta: booking.experience.titleTa },
                  locale,
                )}
              </AppText>
            </View>

            <View style={styles.ticketFields}>
              <View style={styles.fieldRow}>
                <View style={styles.flexOne}>
                  <AppText variant="caption" color="textMuted">
                    DATE
                  </AppText>
                  <AppText variant="label" color="textPrimary">
                    {formatMobileDateRange(booking.slot.slotDate, booking.endSlotDate, booking.daysCount)}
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

            <View style={styles.ticketStub}>
              <View style={styles.flexOne}>
                <AppText variant="caption" color="textMuted">
                  PAYMENT STATUS
                </AppText>
                <AppText variant="label" color="textPrimary">
                  {paymentStatus} ({paymentProvider})
                </AppText>
              </View>
              <View style={styles.alignEnd}>
                <AppText variant="caption" color="textMuted">
                  TOTAL PAYABLE
                </AppText>
                <AppText variant="h3" color="deepHarvestGreen">
                  ₹{(booking.totalPayablePaise / 100).toFixed(2)}
                </AppText>
              </View>
            </View>
          </View>

          {/* Price Breakdown */}
          <AppCard style={styles.cardRounded}>
            <AppText variant="h3" color="deepHarvestGreen">
              Price Breakdown ({booking.currency ?? 'INR'})
            </AppText>
            {typeof booking.subtotalPaise === 'number' ? (
              <View style={styles.rowBetween}>
                <AppText variant="bodySmall" color="textSecondary">
                  Experience Subtotal
                </AppText>
                <AppText variant="bodySmall" color="textPrimary">
                  ₹{(booking.subtotalPaise / 100).toFixed(2)}
                </AppText>
              </View>
            ) : null}
            {typeof booking.platformFeePaise === 'number' ? (
              <View style={styles.rowBetween}>
                <AppText variant="bodySmall" color="textSecondary">
                  Platform Fee
                </AppText>
                <AppText variant="bodySmall" color="textPrimary">
                  ₹{(booking.platformFeePaise / 100).toFixed(2)}
                </AppText>
              </View>
            ) : null}
            <View style={[styles.rowBetween, styles.totalRow]}>
              <AppText variant="label" color="deepHarvestGreen">
                Total Payable
              </AppText>
              <AppText variant="h3" color="deepHarvestGreen">
                ₹{(booking.totalPayablePaise / 100).toFixed(2)}
              </AppText>
            </View>
          </AppCard>

          {/* Payment & Next Steps */}
          <AppCard tone="tint" elevated={false} style={styles.cardRounded}>
            <View style={styles.cardTitleRow}>
              <AppIcon name="shield-check" size={18} color={colors.deepHarvestGreen} strokeWidth={2} />
              <AppText variant="h3" color="deepHarvestGreen">
                Payment & Next Steps
              </AppText>
            </View>
            {isHoldActive ? (
              <AppText variant="caption" color="textSecondary">
                {canPaySandbox
                  ? 'Complete the sandbox test payment before the server timer expires, or this date will reopen automatically.'
                  : 'Complete Razorpay payment before the server timer expires, or this date will reopen automatically.'}
              </AppText>
            ) : null}
            {canPayRazorpay ? (
              <AppButton
                label={
                  paymentOutcome?.kind === 'CANCELLED' || paymentOutcome?.kind === 'FAILED'
                    ? 'Retry Pay Now (Razorpay)'
                    : 'Pay Now (Razorpay)'
                }
                variant="primary"
                loading={paying}
                disabled={paying}
                onPress={() => void handlePayNow()}
              />
            ) : canPaySandbox ? (
              <>
                <AppText variant="caption" color="terracottaAccent">
                  Test Mode (Sandbox) — no real money will be charged.
                </AppText>
                <AppButton
                  label="Complete Test Payment (Sandbox)"
                  variant="primary"
                  loading={paying}
                  disabled={paying}
                  onPress={() => void handleSandboxPay('CAPTURED')}
                />
                <AppButton
                  label="Simulate Payment Failure"
                  variant="outline"
                  disabled={paying}
                  onPress={() => void handleSandboxPay('FAILED')}
                />
              </>
            ) : booking.status === 'ARRIVAL_RESERVED' ? (
              <AppText variant="bodySmall" color="textSecondary">
                Reservation confirmed. Payment is due at the farm upon arrival.
              </AppText>
            ) : booking.status === 'CONFIRMED' ? (
              <AppText variant="bodySmall" color="success">
                Payment verified and booking confirmed.
              </AppText>
            ) : null}

            {onOpenPass && canShowViewGatePassButton(booking) ? (
              <AppButton
                label="View Gate Pass"
                variant="primary"
                onPress={() => onOpenPass(booking.id)}
              />
            ) : null}

            {onOpenCancel && canCancelBooking(booking) ? (
              <AppButton
                label="Cancel Booking"
                variant="secondary"
                onPress={() => onOpenCancel(booking.id)}
              />
            ) : null}

            {onOpenRefund && hasRefundRecord(booking) ? (
              <AppButton
                label="View Refund Details"
                variant="outline"
                onPress={() => onOpenRefund(booking.id)}
              />
            ) : null}

            {onOpenReview && (canReviewBooking(booking) || booking.review) ? (
              <AppButton
                label={booking.review ? 'View Submitted Review' : 'Write Verified Review'}
                variant="primary"
                onPress={() => onOpenReview(booking.id)}
              />
            ) : null}

            <AppButton
              label="Refresh Payment Status"
              variant="outline"
              disabled={paying || loading}
              onPress={() => void loadBooking()}
            />
            <AppButton label="Go to My Bookings" variant="secondary" onPress={onOpenMyBookings} />
          </AppCard>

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
  ticketCard: {
    borderRadius: 24,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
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
  ticketFields: { paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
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
  ticketStub: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingTop: 6,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  cardRounded: { borderRadius: 20 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    paddingTop: spacing.xs,
    marginTop: spacing.xxs,
  },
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
