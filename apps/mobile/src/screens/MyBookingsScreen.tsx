import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  AppButton,
  AppIcon,
  AppText,
  EmptyState,
  ErrorState,
  LoadingView,
} from '../components/ui';
import { canCancelBooking, canReviewBooking, hasRefundRecord } from '../lib/booking-lifecycle';
import { ActiveHoldContext, readActiveHoldContext } from '../lib/booking-recovery';
import { canShowViewGatePassButton } from '../lib/qr-pass';
import {
  MobileBookingItem,
  MobileCursorPagination,
  fetchCustomerBookingsPage,
} from '../mobile-api';
import { formatMobileDateRange } from '../components/booking/DateRangeSlotCalendar';
import { colors, radius, shadows } from '../theme';

export interface MyBookingsScreenProps {
  locale: SupportedLocale;
  onOpenBooking: (bookingId: string) => void;
  onOpenPass: (bookingId: string) => void;
  onOpenCancel: (bookingId: string) => void;
  onOpenRefund: (bookingId: string) => void;
  onOpenReview: (bookingId: string) => void;
  onExploreFarms: () => void;
}

const UPCOMING_STATUSES = new Set([
  'PENDING_PAYMENT',
  'ARRIVAL_RESERVED',
  'CONFIRMED',
  'CHECKED_IN',
]);

function getBookingBadge(status: string): { bg: string; fg: string; label: string } {
  switch (status) {
    case 'CONFIRMED':
    case 'CHECKED_IN':
      return { bg: colors.softSage, fg: colors.deepHarvestGreen, label: status === 'CHECKED_IN' ? 'Checked In' : 'Confirmed' };
    case 'ARRIVAL_RESERVED':
      return { bg: '#E0F2FE', fg: '#075985', label: 'Pay at Gate' };
    case 'PENDING_PAYMENT':
      return { bg: colors.warmTerracottaTint, fg: colors.terracottaAccent, label: 'Payment Due' };
    case 'COMPLETED':
      return { bg: '#DCFCE7', fg: '#166534', label: 'Completed' };
    case 'CANCELLED':
    case 'REFUNDED':
    case 'EXPIRED':
      return { bg: colors.disabledBg, fg: colors.textMuted, label: status.charAt(0) + status.slice(1).toLowerCase() };
    default:
      return { bg: colors.sandSurface, fg: colors.deepHarvestGreen, label: status.replaceAll('_', ' ') };
  }
}

export function MyBookingsScreen({
  locale,
  onOpenBooking,
  onOpenPass,
  onOpenCancel,
  onOpenRefund,
  onOpenReview,
  onExploreFarms,
}: MyBookingsScreenProps) {
  const [filterTab, setFilterTab] = useState<'upcoming' | 'past'>('upcoming');
  const [bookings, setBookings] = useState<MobileBookingItem[]>([]);
  const [pagination, setPagination] = useState<MobileCursorPagination>({
    nextCursor: null,
    prevCursor: null,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [recoverableHold, setRecoverableHold] = useState<ActiveHoldContext | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBookings = useCallback(
    async (opts: { cursor?: string | null; append?: boolean; isRefresh?: boolean }) => {
      if (opts.append) setLoadingMore(true);
      else if (opts.isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const [page, savedHold] = await Promise.all([
          fetchCustomerBookingsPage({ cursor: opts.cursor ?? undefined, limit: 20 }),
          readActiveHoldContext(),
        ]);
        setBookings((prev) => (opts.append ? [...prev, ...page.items] : page.items));
        setPagination(page.pagination);
        setRecoverableHold(savedHold);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load your bookings');
      } finally {
        setLoading(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    void loadBookings({ append: false });
  }, [loadBookings]);

  const upcomingCount = useMemo(
    () => bookings.filter((b) => UPCOMING_STATUSES.has(b.status)).length,
    [bookings],
  );
  const pastCount = bookings.length - upcomingCount;
  const visibleBookings = useMemo(
    () =>
      bookings.filter((b) =>
        filterTab === 'upcoming' ? UPCOMING_STATUSES.has(b.status) : !UPCOMING_STATUSES.has(b.status),
      ),
    [bookings, filterTab],
  );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadBookings({ isRefresh: true })}
          colors={[colors.deepHarvestGreen]}
        />
      }
    >
      {/* Premium Ticket-Wallet Hero */}
      <View style={styles.heroWrap}>
        <View style={styles.heroCard}>
          <View style={styles.heroBadge}>
            <AppIcon name="ticket" size={13} color="#A9D6B5" strokeWidth={2.2} />
            <Text style={styles.heroBadgeText}>
              {locale === 'ta' ? 'எனது பயணச் சீட்டுகள்' : 'MY VISIT WALLET'}
            </Text>
          </View>
          <AppText variant="h1" style={styles.heroTitle}>
            {locale === 'ta' ? 'எனது முன்பதிவுகள்' : 'My Bookings'}
          </AppText>
          <AppText variant="bodySmall" style={styles.heroSubtitle}>
            {locale === 'ta'
              ? 'உங்கள் QR நுழைவுச் சீட்டுகள் மற்றும் கடந்த பயணங்களை எளிதாகப் பாருங்கள்.'
              : 'Your upcoming farm days, QR gate passes, and past memories in one place.'}
          </AppText>

          <View style={styles.heroStatsRow}>
            <Pressable onPress={() => setFilterTab('upcoming')} style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>{upcomingCount}</Text>
              <Text style={styles.heroStatLabel}>Upcoming</Text>
            </Pressable>
            <Pressable onPress={() => setFilterTab('past')} style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>{pastCount}</Text>
              <Text style={styles.heroStatLabel}>Past</Text>
            </Pressable>
            <View style={styles.heroStatPill}>
              <Text style={styles.heroStatValue}>{bookings.length}</Text>
              <Text style={styles.heroStatLabel}>Total</Text>
            </View>
          </View>
        </View>
      </View>

      <View style={styles.body}>
        {/* Saved Pending Hold Banner */}
        {recoverableHold ? (
          <View style={[styles.holdBanner, shadows.card]}>
            <View style={styles.holdBannerIcon}>
              <AppIcon name="ticket" size={18} color={colors.terracottaAccent} strokeWidth={2.2} />
            </View>
            <View style={styles.flexOne}>
              <AppText variant="label" color="terracottaAccent">
                Unfinished Reservation
              </AppText>
              <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                {recoverableHold.farmName}
              </AppText>
            </View>
            <Pressable
              onPress={() => onOpenBooking(recoverableHold.bookingId)}
              accessibilityRole="button"
              style={styles.holdResumeBtn}
            >
              <Text style={styles.holdResumeText}>Resume</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Pill Segment Switcher */}
        <View style={styles.segmentRow}>
          <Pressable
            onPress={() => setFilterTab('upcoming')}
            accessibilityRole="tab"
            accessibilityState={{ selected: filterTab === 'upcoming' }}
            style={[styles.segmentBtn, filterTab === 'upcoming' ? styles.segmentActive : undefined]}
          >
            <AppIcon
              name="compass"
              size={14}
              color={filterTab === 'upcoming' ? '#FFFFFF' : colors.deepHarvestGreen}
              strokeWidth={2.2}
            />
            <AppText
              variant="label"
              color={filterTab === 'upcoming' ? 'textOnPrimary' : 'textPrimary'}
            >
              Upcoming ({upcomingCount})
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => setFilterTab('past')}
            accessibilityRole="tab"
            accessibilityState={{ selected: filterTab === 'past' }}
            style={[styles.segmentBtn, filterTab === 'past' ? styles.segmentActive : undefined]}
          >
            <AppIcon
              name="check-circle"
              size={14}
              color={filterTab === 'past' ? '#FFFFFF' : colors.deepHarvestGreen}
              strokeWidth={2.2}
            />
            <AppText variant="label" color={filterTab === 'past' ? 'textOnPrimary' : 'textPrimary'}>
              Past ({pastCount})
            </AppText>
          </Pressable>
        </View>

        {loading && bookings.length === 0 ? (
          <LoadingView message="Opening your visit wallet..." />
        ) : null}

        {error ? (
          <ErrorState message={error} onRetry={() => void loadBookings({ append: false })} />
        ) : null}

        {!loading && !error && visibleBookings.length === 0 ? (
          <EmptyState
            title={filterTab === 'upcoming' ? 'No upcoming visits yet' : 'No past visits yet'}
            description={
              filterTab === 'upcoming'
                ? 'Explore Tamil Nadu farms and plan your next peaceful village getaway.'
                : 'Your completed and cancelled visits will appear here.'
            }
            actionLabel="Explore Farms"
            onAction={onExploreFarms}
          />
        ) : null}

        {/* Ticket Cards */}
        <View style={styles.list}>
          {visibleBookings.map((booking) => {
            const farmName = pickBilingualText(
              { en: booking.farm.name, ta: booking.farm.nameTa },
              locale,
            );
            const expName = pickBilingualText(
              { en: booking.experience.titleEn, ta: booking.experience.titleTa },
              locale,
            );
            const badge = getBookingBadge(booking.status);
            const showPass = canShowViewGatePassButton(booking);
            const showCancel = canCancelBooking(booking);
            const showRefund = hasRefundRecord(booking);
            const showReview = canReviewBooking(booking);

            return (
              <View key={booking.id} style={[styles.ticketCard, shadows.card]}>
                {/* Ticket Top Row */}
                <Pressable onPress={() => onOpenBooking(booking.id)} style={styles.ticketTop}>
                  <View style={styles.ticketIconTile}>
                    <AppIcon name="leaf" size={20} color={colors.deepHarvestGreen} strokeWidth={2.1} />
                  </View>
                  <View style={styles.flexOne}>
                    <AppText variant="h3" color="deepHarvestGreen" numberOfLines={1}>
                      {farmName}
                    </AppText>
                    <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                      {expName}
                    </AppText>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.statusPillText, { color: badge.fg }]}>{badge.label}</Text>
                  </View>
                </Pressable>

                {/* Perforated Divider */}
                <View style={styles.perfRow}>
                  <View style={[styles.notch, styles.notchLeft]} />
                  <View style={styles.dashLine} />
                  <View style={[styles.notch, styles.notchRight]} />
                </View>

                {/* Ticket Meta Strip */}
                <View style={styles.metaStrip}>
                  <View style={styles.metaItem}>
                    <AppText variant="caption" color="textMuted">DATE</AppText>
                    <AppText variant="label" color="textPrimary">
                      {formatMobileDateRange(
                        booking.slot.slotDate,
                        booking.endSlotDate,
                        booking.daysCount,
                      )}
                    </AppText>
                  </View>
                  <View style={styles.metaItem}>
                    <AppText variant="caption" color="textMuted">TIME</AppText>
                    <AppText variant="label" color="textPrimary">
                      {booking.slot.startTime}–{booking.slot.endTime}
                    </AppText>
                  </View>
                  <View style={[styles.metaItem, styles.alignEnd]}>
                    <AppText variant="caption" color="textMuted">TOTAL</AppText>
                    <AppText variant="label" color="deepHarvestGreen">
                      ₹{(booking.totalPayablePaise / 100).toFixed(0)}
                    </AppText>
                  </View>
                </View>

                {/* Actions Row */}
                <View style={styles.actionsRow}>
                  {showPass ? (
                    <Pressable
                      onPress={() => onOpenPass(booking.id)}
                      accessibilityRole="button"
                      style={styles.primaryActionBtn}
                    >
                      <AppIcon name="ticket" size={14} color="#FFFFFF" strokeWidth={2.2} />
                      <Text style={styles.primaryActionText}>View Pass</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => onOpenBooking(booking.id)}
                      accessibilityRole="button"
                      style={styles.primaryActionBtn}
                    >
                      <Text style={styles.primaryActionText}>
                        {booking.status === 'PENDING_PAYMENT' ? 'Pay Now' : 'View Details'}
                      </Text>
                      <AppIcon name="arrow-right" size={14} color="#FFFFFF" strokeWidth={2.2} />
                    </Pressable>
                  )}

                  {showReview ? (
                    <Pressable
                      onPress={() => onOpenReview(booking.id)}
                      accessibilityRole="button"
                      style={styles.outlineActionBtn}
                    >
                      <AppText variant="caption" color="deepHarvestGreen">Review</AppText>
                    </Pressable>
                  ) : null}

                  {showRefund ? (
                    <Pressable
                      onPress={() => onOpenRefund(booking.id)}
                      accessibilityRole="button"
                      style={styles.outlineActionBtn}
                    >
                      <AppText variant="caption" color="deepHarvestGreen">Refund</AppText>
                    </Pressable>
                  ) : null}

                  {showCancel ? (
                    <Pressable
                      onPress={() => onOpenCancel(booking.id)}
                      accessibilityRole="button"
                      style={styles.cancelActionBtn}
                    >
                      <AppText variant="caption" color="terracottaAccent">Cancel</AppText>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            );
          })}
        </View>

        {pagination.hasNextPage && pagination.nextCursor ? (
          <AppButton
            label={loadingMore ? 'Loading more...' : 'Load More Visits'}
            variant="outline"
            loading={loadingMore}
            onPress={() => void loadBookings({ cursor: pagination.nextCursor, append: true })}
          />
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  content: { paddingBottom: 116 },
  heroWrap: { paddingHorizontal: 18, paddingTop: 12 },
  heroCard: {
    borderRadius: 26,
    backgroundColor: colors.deepHarvestGreen,
    padding: 18,
    gap: 8,
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroBadgeText: { color: '#A9D6B5', fontSize: 11, fontWeight: '700', letterSpacing: 0.7 },
  heroTitle: { color: '#FFFFFF' },
  heroSubtitle: { color: 'rgba(255,255,255,0.84)', lineHeight: 19 },
  heroStatsRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  heroStatPill: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.12)',
    paddingVertical: 8,
    alignItems: 'center',
  },
  heroStatValue: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  heroStatLabel: { color: 'rgba(255,255,255,0.78)', fontSize: 11, fontWeight: '600' },
  body: { paddingHorizontal: 18, paddingTop: 14, gap: 14 },
  holdBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(212, 101, 47, 0.25)',
    padding: 12,
  },
  holdBannerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdResumeBtn: {
    backgroundColor: colors.terracottaAccent,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  holdResumeText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: colors.sandSurface,
    borderRadius: radius.pill,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: radius.pill,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: { backgroundColor: colors.deepHarvestGreen },
  list: { gap: 14 },
  ticketCard: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  ticketTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 14,
  },
  ticketIconTile: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.softSage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  statusPillText: { fontSize: 11, fontWeight: '700' },
  perfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 16,
    position: 'relative',
  },
  notch: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.warmAlabaster,
    borderWidth: 1,
    borderColor: colors.border,
  },
  notchLeft: { marginLeft: -8 },
  notchRight: { marginRight: -8 },
  dashLine: {
    flex: 1,
    borderBottomWidth: 1.5,
    borderBottomColor: colors.borderStrong,
    borderStyle: 'dashed',
    marginHorizontal: 6,
  },
  metaStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
  },
  metaItem: { gap: 2 },
  alignEnd: { alignItems: 'flex-end' },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingBottom: 14,
  },
  primaryActionBtn: {
    flex: 1,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.deepHarvestGreen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  primaryActionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  outlineActionBtn: {
    height: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.warmAlabaster,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  cancelActionBtn: {
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.warmTerracottaTint,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 13,
  },
  flexOne: { flex: 1 },
});
