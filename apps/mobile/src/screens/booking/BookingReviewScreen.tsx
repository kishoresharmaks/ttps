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
import { canReviewBooking } from '../../lib/booking-lifecycle';
import {
  MobileBookingItem,
  fetchCustomerBookingById,
  submitCustomerBookingReview,
} from '../../mobile-api';
import { colors, radius, sizes, spacing } from '../../theme';

export interface BookingReviewScreenProps {
  bookingId: string;
  locale: SupportedLocale;
  onBack: () => void;
}

export function BookingReviewScreen({ bookingId, locale, onBack }: BookingReviewScreenProps) {
  const [booking, setBooking] = useState<MobileBookingItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedNotice, setSubmittedNotice] = useState(false);
  const submitMutexRef = useRef(false);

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

  async function handleSubmitReview() {
    if (submitMutexRef.current || !booking) return;
    if (rating < 1 || rating > 5) {
      setError('Please select a rating from 1 to 5 stars.');
      return;
    }

    submitMutexRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      await submitCustomerBookingReview(booking.id, {
        rating,
        comment: comment.trim() || undefined,
      });
      setSubmittedNotice(true);
      await loadBooking();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit review');
      await loadBooking();
    } finally {
      submitMutexRef.current = false;
      setSubmitting(false);
    }
  }

  const eligible = booking ? canReviewBooking(booking) : false;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
        <AppHeader
          badge="Verified Visit Review"
          title={booking ? booking.bookingCode : 'Write Review'}
          subtitle={
            booking
              ? pickBilingualText({ en: booking.farm.name, ta: booking.farm.nameTa }, locale)
              : 'Checking review eligibility...'
          }
          onBack={onBack}
          backLabel="Back"
        />

        <View style={styles.body}>
          {loading && !booking ? <LoadingView message="Checking review eligibility..." /> : null}

          {error ? <ErrorState message={error} onRetry={() => void loadBooking()} /> : null}

          {booking ? (
            booking.review ? (
              <AppCard tone="tint" elevated={false}>
                <AppText variant="h3" color="deepHarvestGreen">
                  {submittedNotice ? 'Review Submitted' : 'Your Submitted Review'}
                </AppText>
                <AppText variant="h2" color="terracottaAccent">
                  {'★'.repeat(booking.review.rating)}
                  {'☆'.repeat(Math.max(0, 5 - booking.review.rating))} ({booking.review.rating}/5)
                </AppText>
                {booking.review.comment ? (
                  <AppText variant="body" color="textPrimary">
                    {booking.review.comment}
                  </AppText>
                ) : null}
                <AppText variant="caption" color="textSecondary">
                  Moderation status: {booking.review.moderationStatus ?? 'SUBMITTED'}. Only
                  published reviews appear on public farm listings.
                </AppText>
              </AppCard>
            ) : eligible ? (
              <AppCard>
                <AppText variant="h3" color="deepHarvestGreen">
                  Rate Your Completed Farm Visit
                </AppText>
                <AppText variant="bodySmall" color="textSecondary">
                  {pickBilingualText(
                    { en: booking.experience.titleEn, ta: booking.experience.titleTa },
                    locale,
                  )}{' '}
                  · {booking.slot.slotDate.slice(0, 10)}
                </AppText>

                <AppText variant="label" color="textPrimary">
                  Overall Rating ({rating}/5)
                </AppText>
                <View style={styles.starsRow}>
                  {[1, 2, 3, 4, 5].map((value) => {
                    const selected = value <= rating;
                    return (
                      <Pressable
                        key={value}
                        onPress={() => setRating(value)}
                        accessibilityRole="button"
                        accessibilityLabel={`Rate ${value} out of 5 stars`}
                        accessibilityState={{ selected: value === rating }}
                        style={[styles.starBtn, selected ? styles.starBtnActive : undefined]}
                      >
                        <AppText
                          variant="h3"
                          color={selected ? 'textOnPrimary' : 'textMuted'}
                        >
                          ★ {value}
                        </AppText>
                      </Pressable>
                    );
                  })}
                </View>

                <AppInput
                  label="Written Feedback (Optional)"
                  value={comment}
                  onChangeText={setComment}
                  placeholder="Share how your visit went..."
                  multiline
                  maxLength={2000}
                  editable={!submitting}
                />

                <AppButton
                  label="Submit Verified Review"
                  variant="primary"
                  loading={submitting}
                  disabled={submitting}
                  onPress={() => void handleSubmitReview()}
                />
              </AppCard>
            ) : (
              <AppCard tone="sand" elevated={false}>
                <AppText variant="h3" color="terracottaAccent">
                  Review Not Yet Available
                </AppText>
                <AppText variant="bodySmall" color="textSecondary">
                  Verified reviews can only be submitted after your farm visit is marked COMPLETED
                  (current status: {booking.status}).
                </AppText>
              </AppCard>
            )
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
  starsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  starBtn: {
    minWidth: 48,
    minHeight: sizes.minTouchTarget,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  starBtnActive: {
    backgroundColor: colors.deepHarvestGreen,
    borderColor: colors.deepHarvestGreen,
  },
});
