import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import {
  AppButton,
  AppCard,
  AppHeader,
  AppInput,
  AppText,
  ErrorState,
  LoadingView,
} from '../../components/ui';
import { canCancelBooking } from '../../lib/booking-lifecycle';
import {
  MobileBookingItem,
  MobileRefundItem,
  cancelCustomerBooking,
  fetchCustomerBookingById,
} from '../../mobile-api';
import { colors, radius, sizes, spacing } from '../../theme';

export interface BookingCancellationScreenProps {
  bookingId: string;
  locale: SupportedLocale;
  onBack: () => void;
  onOpenRefundDetails: (bookingId: string) => void;
}

const PRESET_REASONS = [
  'Change of travel plans',
  'Schedule conflict',
  'Health or family emergency',
  'Booked wrong date',
  'Other',
] as const;

export function BookingCancellationScreen({
  bookingId,
  locale,
  onBack,
  onOpenRefundDetails,
}: BookingCancellationScreenProps) {
  const [booking, setBooking] = useState<MobileBookingItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedReason, setSelectedReason] = useState<string>(PRESET_REASONS[0]);
  const [remarks, setRemarks] = useState('');
  const [confirmStep, setConfirmStep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitMutexRef = useRef(false);
  const [cancelledRefund, setCancelledRefund] = useState<MobileRefundItem | null>(null);
  const [completedCancel, setCompletedCancel] = useState(false);

  const loadBooking = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCustomerBookingById(bookingId);
      setBooking(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load booking');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    void loadBooking();
  }, [loadBooking]);

  const effectiveReason =
    selectedReason === 'Other'
      ? remarks.trim()
      : remarks.trim()
        ? `${selectedReason} — ${remarks.trim()}`
        : selectedReason;

  async function handleConfirmCancel() {
    if (submitMutexRef.current || !booking) return;
    if (effectiveReason.length < 3) {
      setError('Please enter a cancellation reason (at least 3 characters).');
      return;
    }

    submitMutexRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      const res = await cancelCustomerBooking(booking.id, effectiveReason);
      setCancelledRefund(res.refund);
      setCompletedCancel(true);
      setConfirmStep(false);
      await loadBooking();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to cancel booking');
      await loadBooking();
    } finally {
      submitMutexRef.current = false;
      setSubmitting(false);
    }
  }

  const eligible = booking ? canCancelBooking(booking) : false;
  const paymentStatus = booking?.payments?.[0]?.status ?? 'UNPAID';

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <AppHeader
          badge="Booking Cancellation"
          title={booking ? booking.bookingCode : 'Cancel Booking'}
          subtitle={
            booking
              ? pickBilingualText({ en: booking.farm.name, ta: booking.farm.nameTa }, locale)
              : 'Checking cancellation eligibility...'
          }
          onBack={onBack}
          backLabel="Back"
        />

        <View style={styles.body}>
          {loading && !booking ? <LoadingView message="Checking cancellation eligibility..." /> : null}

          {error ? (
            <ErrorState message={error} retryLabel="Refresh Status" onRetry={() => void loadBooking()} />
          ) : null}

          {completedCancel && booking ? (
            <AppCard tone="tint" elevated={false}>
              <AppText variant="h3" color="deepHarvestGreen">
                Booking Cancelled ({booking.status})
              </AppText>
              <AppText variant="bodySmall" color="textPrimary">
                Your reservation has been cancelled and any active QR gate pass was revoked.
              </AppText>
              {cancelledRefund ? (
                <>
                  <AppText variant="bodySmall" color="terracottaAccent">
                    Refund Requested: ₹{(cancelledRefund.amountPaise / 100).toFixed(2)} (Status:{' '}
                    {cancelledRefund.status}). Cancellation does not mean the refund has settled yet.
                  </AppText>
                  <AppButton
                    label="View Refund Details"
                    variant="primary"
                    onPress={() => onOpenRefundDetails(booking.id)}
                  />
                </>
              ) : (
                <AppText variant="bodySmall" color="textSecondary">
                  No captured online payment refund applies to this cancellation.
                </AppText>
              )}
            </AppCard>
          ) : null}

          {booking ? (
            <>
              <AppCard>
                <AppText variant="h3" color="deepHarvestGreen">
                  Booking Summary
                </AppText>
                <AppText variant="bodySmall" color="textPrimary">
                  Reference: {booking.bookingCode} · Status: {booking.status}
                </AppText>
                <AppText variant="bodySmall" color="textSecondary">
                  Experience:{' '}
                  {pickBilingualText(
                    { en: booking.experience.titleEn, ta: booking.experience.titleTa },
                    locale,
                  )}
                </AppText>
                <AppText variant="bodySmall" color="textSecondary">
                  Date & Slot: {booking.slot.slotDate.slice(0, 10)} · {booking.slot.startTime}–
                  {booking.slot.endTime} · {booking.guestCount} guest(s)
                </AppText>
                <AppText variant="bodySmall" color="textSecondary">
                  Amount: ₹{(booking.totalPayablePaise / 100).toFixed(2)} · Payment: {paymentStatus}
                </AppText>
              </AppCard>

              <AppCard tone="sand" elevated={false}>
                <AppText variant="h3" color="deepHarvestGreen">
                  Cancellation & Refund Policy
                </AppText>
                {typeof booking.fullRefundNoticeHours === 'number' ? (
                  <AppText variant="bodySmall" color="textPrimary">
                    • Full refund if cancelled at least {booking.fullRefundNoticeHours} hours before
                    the visit start time.
                  </AppText>
                ) : null}
                {typeof booking.partialRefundNoticeHours === 'number' &&
                typeof booking.partialRefundBps === 'number' ? (
                  <AppText variant="bodySmall" color="textPrimary">
                    • {Math.round(booking.partialRefundBps / 100)}% refund if cancelled at least{' '}
                    {booking.partialRefundNoticeHours} hours before start time.
                  </AppText>
                ) : null}
                <AppText variant="caption" color="textSecondary">
                  The backend calculates the authoritative refund amount upon cancellation based on
                  captured payments and notice period.
                </AppText>
              </AppCard>

              {eligible && !completedCancel ? (
                <AppCard>
                  <AppText variant="h3" color="deepHarvestGreen">
                    Reason for Cancellation
                  </AppText>
                  <View style={styles.reasonWrap}>
                    {PRESET_REASONS.map((reason) => {
                      const active = selectedReason === reason;
                      return (
                        <Pressable
                          key={reason}
                          onPress={() => setSelectedReason(reason)}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          style={[styles.pill, active ? styles.pillActive : undefined]}
                        >
                          <AppText
                            variant="caption"
                            color={active ? 'textOnPrimary' : 'textPrimary'}
                          >
                            {reason}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>

                  <AppInput
                    label="Additional Details (Optional)"
                    value={remarks}
                    onChangeText={setRemarks}
                    placeholder="Add brief context for your cancellation..."
                    multiline
                    editable={!submitting}
                  />

                  {!confirmStep ? (
                    <AppButton
                      label="Review Cancellation"
                      variant="secondary"
                      disabled={submitting}
                      onPress={() => {
                        setError(null);
                        if (effectiveReason.length < 3) {
                          setError('Please enter a cancellation reason (at least 3 characters).');
                          return;
                        }
                        setConfirmStep(true);
                      }}
                    />
                  ) : (
                    <View style={styles.confirmBox}>
                      <AppText variant="label" color="error">
                        Confirm permanent cancellation?
                      </AppText>
                      <AppText variant="bodySmall" color="textSecondary">
                        This action cannot be undone. Your slot will be released and any QR pass
                        will be revoked immediately.
                      </AppText>
                      <AppButton
                        label="Confirm Cancellation"
                        variant="secondary"
                        loading={submitting}
                        disabled={submitting}
                        onPress={() => void handleConfirmCancel()}
                      />
                      <AppButton
                        label="Keep Booking"
                        variant="outline"
                        disabled={submitting}
                        onPress={() => setConfirmStep(false)}
                      />
                    </View>
                  )}
                </AppCard>
              ) : !completedCancel ? (
                <AppCard>
                  <AppText variant="h3" color="terracottaAccent">
                    Cancellation Unavailable
                  </AppText>
                  <AppText variant="bodySmall" color="textSecondary">
                    Bookings in status {booking.status} cannot be cancelled through the app.
                  </AppText>
                </AppCard>
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  content: { paddingBottom: spacing.xl },
  body: { padding: spacing.md, gap: spacing.md },
  reasonWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pill: {
    minHeight: sizes.minTouchTarget,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  pillActive: {
    backgroundColor: colors.deepHarvestGreen,
    borderColor: colors.deepHarvestGreen,
  },
  confirmBox: {
    backgroundColor: colors.errorSurface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.error,
    padding: spacing.sm,
    gap: spacing.xs,
  },
});
