import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import {
  AppButton,
  AppCard,
  AppHeader,
  AppText,
  EmptyState,
  ErrorState,
  LoadingView,
} from '../../components/ui';
import { describeRefundStatus } from '../../lib/booking-lifecycle';
import { MobileBookingItem, fetchCustomerBookingById } from '../../mobile-api';
import { colors, spacing } from '../../theme';

export interface RefundDetailsScreenProps {
  bookingId: string;
  locale: SupportedLocale;
  onBack: () => void;
}

export function RefundDetailsScreen({ bookingId, locale, onBack }: RefundDetailsScreenProps) {
  const [booking, setBooking] = useState<MobileBookingItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadRefunds = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchCustomerBookingById(bookingId);
      setBooking(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load refund details');
    } finally {
      setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => {
    void loadRefunds();
  }, [loadRefunds]);

  const refunds = booking?.refunds ?? [];
  const originalPayment = booking?.payments?.[0];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <AppHeader
        badge="Refund Tracking"
        title={booking ? booking.bookingCode : 'Refund Details'}
        subtitle={
          booking
            ? pickBilingualText({ en: booking.farm.name, ta: booking.farm.nameTa }, locale)
            : 'Loading refund status...'
        }
        onBack={onBack}
        backLabel="Back"
      />

      <View style={styles.body}>
        {loading && !booking ? <LoadingView message="Checking refund records..." /> : null}

        {error ? <ErrorState message={error} onRetry={() => void loadRefunds()} /> : null}

        {booking ? (
          <>
            <AppCard>
              <AppText variant="h3" color="deepHarvestGreen">
                Original Payment Summary
              </AppText>
              <AppText variant="bodySmall" color="textPrimary">
                Booking Reference: {booking.bookingCode} ({booking.status})
              </AppText>
              <AppText variant="bodySmall" color="textSecondary">
                Original Total: ₹{(booking.totalPayablePaise / 100).toFixed(2)} (
                {booking.currency ?? 'INR'})
              </AppText>
              {originalPayment ? (
                <AppText variant="bodySmall" color="textSecondary">
                  Payment Status: {originalPayment.status} ({originalPayment.provider})
                </AppText>
              ) : null}
            </AppCard>

            {refunds.length === 0 ? (
              <EmptyState
                title="No refund records"
                description="No refund request has been created for this booking."
                actionLabel="Refresh Status"
                onAction={() => void loadRefunds()}
              />
            ) : (
              refunds.map((refund) => {
                const meta = describeRefundStatus(refund.status);
                const colorToken =
                  meta.tone === 'success'
                    ? 'success'
                    : meta.tone === 'error'
                      ? 'error'
                      : meta.tone === 'warning'
                        ? 'terracottaAccent'
                        : 'textSecondary';

                return (
                  <AppCard key={refund.id} tone="sand" elevated={false}>
                    <AppText variant="h3" color={colorToken}>
                      {meta.label} ({refund.status})
                    </AppText>
                    <AppText variant="h2" color="deepHarvestGreen">
                      ₹{(refund.amountPaise / 100).toFixed(2)} {booking.currency ?? 'INR'}
                    </AppText>
                    <AppText variant="bodySmall" color="textPrimary">
                      {meta.description}
                    </AppText>
                    <AppText variant="caption" color="textSecondary">
                      Refund Reference: {refund.providerRefundId || refund.id}
                    </AppText>
                    {refund.reason ? (
                      <AppText variant="caption" color="textSecondary">
                        Reason: {refund.reason}
                      </AppText>
                    ) : null}
                    <AppText variant="caption" color="textMuted">
                      Requested: {refund.createdAt.slice(0, 19).replace('T', ' ')}
                    </AppText>
                    <AppText variant="caption" color="textMuted">
                      Last Updated: {refund.updatedAt.slice(0, 19).replace('T', ' ')}
                    </AppText>
                    {refund.processedAt ? (
                      <AppText variant="caption" color="success">
                        Processed: {refund.processedAt.slice(0, 19).replace('T', ' ')}
                      </AppText>
                    ) : null}
                  </AppCard>
                );
              })
            )}

            <AppButton
              label="Refresh Refund Status"
              variant="outline"
              loading={loading}
              onPress={() => void loadRefunds()}
            />
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  content: { paddingBottom: spacing.xl },
  body: { padding: spacing.md, gap: spacing.md },
});
