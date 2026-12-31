import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FarmImage } from '../../components/FarmImage';
import { DateRangeSlotCalendar } from '../../components/booking/DateRangeSlotCalendar';
import { AppButton, AppIcon, AppText, EmptyState, ErrorState, LoadingView } from '../../components/ui';
import { saveActiveHoldContext } from '../../lib/booking-recovery';
import {
  MobileApiError,
  MobileCommercialTerms,
  MobileExperienceItem,
  MobileFarmDetail,
  MobilePaymentOptions,
  MobileSlotItem,
  createCustomerBooking,
  fetchMobileFarmAvailability,
  fetchMobileFarmBySlug,
} from '../../mobile-api';
import { colors, radius, sizes } from '../../theme';

export interface BookingFlowScreenProps {
  slug: string;
  initialExperienceId?: string;
  locale: SupportedLocale;
  onBack: () => void;
  onHoldCreated: (bookingId: string) => void;
}

interface ConflictExistingBooking {
  id: string;
  bookingCode: string;
  status: string;
  expiresAt?: string | null;
  totalPayablePaise?: number;
}

function isSlotBookable(slot: MobileSlotItem): boolean {
  if (typeof slot.bookable === 'boolean') return slot.bookable;
  return !slot.bookedOnDate && slot.status === 'OPEN' && slot.remainingSeats > 0;
}

export function BookingFlowScreen({
  slug,
  initialExperienceId,
  locale,
  onBack,
  onHoldCreated,
}: BookingFlowScreenProps) {
  const insets = useSafeAreaInsets();
  const [farm, setFarm] = useState<MobileFarmDetail | null>(null);
  const [experiences, setExperiences] = useState<MobileExperienceItem[]>([]);
  const [slots, setSlots] = useState<MobileSlotItem[]>([]);
  const [commercialTerms, setCommercialTerms] = useState<MobileCommercialTerms | null>(null);
  const [paymentOptions, setPaymentOptions] = useState<MobilePaymentOptions | null>(null);

  const [selectedExpId, setSelectedExpId] = useState<string>(initialExperienceId ?? '');
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [guestCount, setGuestCount] = useState<number>(1);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflictHold, setConflictHold] = useState<ConflictExistingBooking | null>(null);

  const attemptKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const submitLockRef = useRef(false);
  const loadSeqRef = useRef(0);
  const selectedExpIdRef = useRef(selectedExpId);
  selectedExpIdRef.current = selectedExpId;

  const loadAvailability = useCallback(
    async (preserveSelection = false) => {
      const seq = ++loadSeqRef.current;
      setLoading(true);
      setError(null);
      try {
        const [detail, avail] = await Promise.all([
          fetchMobileFarmBySlug(slug),
          fetchMobileFarmAvailability(slug),
        ]);
        if (seq !== loadSeqRef.current) return;
        setFarm(detail);
        setExperiences(avail.experiences);
        setSlots(avail.slots);
        setCommercialTerms(avail.commercialTerms ?? null);
        setPaymentOptions(avail.paymentOptions ?? null);

        const currentExp = selectedExpIdRef.current;
        const nextExpId =
          preserveSelection && currentExp && avail.experiences.some((e) => e.id === currentExp)
            ? currentExp
            : initialExperienceId && avail.experiences.some((e) => e.id === initialExperienceId)
              ? initialExperienceId
              : avail.experiences[0]?.id ?? '';
        setSelectedExpId(nextExpId);

        const expSlots = avail.slots.filter((s) => s.experienceId === nextExpId);
        const firstBookable = expSlots.find((s) => isSlotBookable(s));
        setSelectedSlotIds(firstBookable ? [firstBookable.id] : []);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Unable to load availability');
      } finally {
        if (seq === loadSeqRef.current) setLoading(false);
      }
    },
    [slug, initialExperienceId],
  );

  useEffect(() => {
    void loadAvailability(false);
  }, [loadAvailability]);

  const selectedExp = useMemo(
    () => experiences.find((e) => e.id === selectedExpId) ?? null,
    [experiences, selectedExpId],
  );

  const expSlots = useMemo(
    () => slots.filter((s) => s.experienceId === selectedExpId),
    [slots, selectedExpId],
  );

  const selectedSlots = useMemo(() => {
    const idSet = new Set(selectedSlotIds);
    return expSlots
      .filter((s) => idSet.has(s.id) && isSlotBookable(s))
      .sort((a, b) => a.slotDate.localeCompare(b.slotDate));
  }, [expSlots, selectedSlotIds]);

  const selectedSlot = selectedSlots[0] ?? null;
  const daysCount = Math.max(1, selectedSlots.length);

  const minGuests = Math.max(1, selectedExp?.minGuests ?? 1);
  const minRemainingSeats =
    selectedSlots.length > 0
      ? Math.min(...selectedSlots.map((s) => s.remainingSeats))
      : 0;
  const expMaxGuests =
    selectedExp?.maxGuests && selectedExp.maxGuests > 0 ? selectedExp.maxGuests : 20;
  const maxGuests =
    minRemainingSeats > 0
      ? Math.max(minGuests, Math.min(expMaxGuests, minRemainingSeats))
      : expMaxGuests;

  useEffect(() => {
    setGuestCount((prev) => Math.min(maxGuests, Math.max(minGuests, prev)));
  }, [minGuests, maxGuests]);

  function handleSelectExperience(expId: string) {
    setSelectedExpId(expId);
    setConflictHold(null);
    setError(null);
    attemptKeyRef.current = null;
    const matching = slots.filter((s) => s.experienceId === expId);
    const firstOpen = matching.find((s) => isSlotBookable(s));
    setSelectedSlotIds(firstOpen ? [firstOpen.id] : []);
  }

  const activeProvider: 'RAZORPAY' | 'SANDBOX' | 'OFFLINE' | null = paymentOptions?.razorpayEnabled
    ? 'RAZORPAY'
    : paymentOptions?.sandboxEnabled
      ? 'SANDBOX'
      : paymentOptions?.offlineEnabled
        ? 'OFFLINE'
        : null;

  const subtotalPaise = (selectedExp?.pricePerPersonPaise ?? 0) * guestCount * daysCount;
  const platformFeePaise = commercialTerms?.platformFeePaise ?? 0;
  const totalPayablePaise = subtotalPaise + platformFeePaise;
  const coverUrl = farm?.media.find((m) => m.isCover && m.url)?.url ?? farm?.media[0]?.url ?? null;

  async function handleCreateHold() {
    if (submitLockRef.current) return;
    if (!farm || !selectedExp || selectedSlots.length === 0 || !selectedSlot) return;
    if (!activeProvider) {
      setError('Booking payments are currently unavailable for this environment.');
      return;
    }

    const sig = `${farm.id}:${selectedExp.id}:${selectedSlots.map((s) => s.id).join(',')}:${guestCount}:${activeProvider}`;
    if (!attemptKeyRef.current || attemptKeyRef.current.sig !== sig) {
      const rand =
        typeof globalThis.crypto?.randomUUID === 'function'
          ? globalThis.crypto.randomUUID()
          : `mob-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      attemptKeyRef.current = { sig, key: rand };
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);
    setConflictHold(null);

    try {
      const res = await createCustomerBooking({
        farmId: farm.id,
        experienceId: selectedExp.id,
        slotId: selectedSlot.id,
        slotIds: selectedSlots.map((s) => s.id),
        guestCount,
        idempotencyKey: attemptKeyRef.current.key,
        provider: activeProvider,
      });

      attemptKeyRef.current = null;
      if (res.booking.status === 'PENDING_PAYMENT') {
        await saveActiveHoldContext({
          bookingId: res.booking.id,
          farmSlug: farm.slug,
          farmName: pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale),
        });
      }
      onHoldCreated(res.booking.id);
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 409) {
        if (err.code === 'DUPLICATE_PENDING_BOOKING') {
          const existing = err.details?.['existingBooking'] as ConflictExistingBooking | undefined;
          if (existing?.id) {
            setConflictHold(existing);
          }
          setError(err.message);
          return;
        }
        if (err.code === 'FARM_DATE_ALREADY_BOOKED') {
          setError(err.message);
          await loadAvailability(true);
          return;
        }
        setError(err.message);
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to reserve your visit');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  const showStickyBar = Boolean(!loading && farm && selectedSlot && isSlotBookable(selectedSlot));

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />

      <ScrollView
        style={styles.screen}
        contentContainerStyle={{
          paddingBottom: showStickyBar ? 104 + Math.max(insets.bottom, 12) : 36,
        }}
      >
        {/* Top Navigation Row */}
        <View style={styles.topBar}>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.backPill}
          >
            <View style={styles.flipIcon}>
              <AppIcon name="chevron-right" size={18} color={colors.deepHarvestGreen} strokeWidth={2.4} />
            </View>
            <AppText variant="label" color="deepHarvestGreen">
              Back
            </AppText>
          </Pressable>
          <AppText variant="caption" color="textMuted" style={styles.topEyebrow}>
            {locale === 'ta' ? 'உங்கள் பயணத்தைத் திட்டமிடுங்கள்' : 'PLAN YOUR VISIT'}
          </AppText>
        </View>

        <View style={styles.body}>
          {/* Farm Summary Header Card */}
          {farm ? (
            <View style={styles.farmSummaryCard}>
              <View style={styles.farmThumb}>
                <FarmImage url={coverUrl} fallbackTitle={farm.name} height={64} borderRadius={14} />
              </View>
              <View style={styles.flexOne}>
                <AppText variant="h3" color="deepHarvestGreen" numberOfLines={1}>
                  {pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
                </AppText>
                <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                  {[farm.city, pickBilingualText({ en: farm.district.nameEn, ta: farm.district.nameTa }, locale)]
                    .filter(Boolean)
                    .join(', ')}
                </AppText>
              </View>
            </View>
          ) : null}

          {/* 3-Step Visual Indicator */}
          <View style={styles.stepsStrip}>
            <View style={styles.stepItem}>
              <View style={[styles.stepDot, selectedExp ? styles.stepDotDone : undefined]}>
                <Text style={styles.stepDotText}>1</Text>
              </View>
              <Text style={styles.stepLabel}>Experience</Text>
            </View>
            <View style={styles.stepLine} />
            <View style={styles.stepItem}>
              <View style={[styles.stepDot, selectedSlot ? styles.stepDotDone : undefined]}>
                <Text style={styles.stepDotText}>2</Text>
              </View>
              <Text style={styles.stepLabel}>Date</Text>
            </View>
            <View style={styles.stepLine} />
            <View style={styles.stepItem}>
              <View style={[styles.stepDot, showStickyBar ? styles.stepDotDone : undefined]}>
                <Text style={styles.stepDotText}>3</Text>
              </View>
              <Text style={styles.stepLabel}>Guests</Text>
            </View>
          </View>

          {loading ? <LoadingView message="Checking open farm dates..." /> : null}

          {!loading && error ? (
            <ErrorState
              title="Couldn't finish that step"
              message={error}
              retryLabel="Refresh Dates"
              onRetry={() => void loadAvailability(true)}
            />
          ) : null}

          {conflictHold ? (
            <View style={styles.conflictCard}>
              <AppText variant="h3" color="deepHarvestGreen">
                You already have a saved visit ({conflictHold.bookingCode})
              </AppText>
              <AppText variant="bodySmall" color="textSecondary">
                Pick up right where you left off to complete your booking.
              </AppText>
              <AppButton
                label="Resume My Visit"
                variant="secondary"
                onPress={() => onHoldCreated(conflictHold.id)}
              />
            </View>
          ) : null}

          {!loading && farm ? (
            experiences.length === 0 ? (
              <EmptyState
                title="No experiences open yet"
                description="Check back soon or call the farm host directly."
                actionLabel="Refresh"
                onAction={() => void loadAvailability(false)}
              />
            ) : (
              <>
                {/* Step 1 */}
                <View style={styles.stepCard}>
                  <AppText variant="h2" color="deepHarvestGreen">
                    1. Pick an experience
                  </AppText>
                  {experiences.map((exp) => {
                    const active = exp.id === selectedExpId;
                    return (
                      <Pressable
                        key={exp.id}
                        onPress={() => handleSelectExperience(exp.id)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        style={[styles.selectRow, active ? styles.selectRowActive : undefined]}
                      >
                        <View style={styles.rowBetween}>
                          <AppText variant="h3" color="deepHarvestGreen" style={styles.flexOne}>
                            {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)}
                          </AppText>
                          <View style={[styles.expPricePill, active ? styles.expPricePillActive : undefined]}>
                            <Text style={[styles.expPriceText, active ? styles.expPriceTextActive : undefined]}>
                              ₹{(exp.pricePerPersonPaise / 100).toFixed(0)}
                            </Text>
                          </View>
                        </View>
                        <AppText variant="caption" color="textSecondary">
                          {exp.durationMinutes} mins
                          {exp.minGuests ? ` · ${exp.minGuests}–${exp.maxGuests ?? 20} guests` : ''}
                        </AppText>
                        {exp.descriptionEn || exp.descriptionTa ? (
                          <AppText variant="bodySmall" color="textSecondary">
                            {pickBilingualText(
                              { en: exp.descriptionEn ?? null, ta: exp.descriptionTa ?? null },
                              locale,
                            )}
                          </AppText>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>

                {/* Step 2 */}
                <View style={styles.stepCard}>
                  <View style={styles.rowBetween}>
                    <AppText variant="h2" color="deepHarvestGreen">
                      2. Pick a day
                    </AppText>
                    <Pressable onPress={() => void loadAvailability(true)} style={styles.refreshTouch}>
                      <AppText variant="caption" color="terracottaAccent">
                        Refresh
                      </AppText>
                    </Pressable>
                  </View>

                  {expSlots.length === 0 ? (
                    <EmptyState
                      title="No open days right now"
                      description="Try another experience or check back soon."
                    />
                  ) : (
                    <DateRangeSlotCalendar
                      slots={expSlots}
                      selectedSlotIds={selectedSlotIds}
                      onChangeSlotIds={(nextIds) => {
                        setSelectedSlotIds(nextIds);
                        setConflictHold(null);
                        setError(null);
                      }}
                      isSlotBookable={isSlotBookable}
                    />
                  )}
                </View>

                {/* Step 3 */}
                {selectedSlot && isSlotBookable(selectedSlot) ? (
                  <View style={styles.stepCard}>
                    <AppText variant="h2" color="deepHarvestGreen">
                      3. Who is coming?
                    </AppText>

                    <View style={styles.stepperRow}>
                      <Pressable
                        disabled={guestCount <= minGuests || submitting}
                        onPress={() => setGuestCount((g) => Math.max(minGuests, g - 1))}
                        accessibilityRole="button"
                        accessibilityLabel="Decrease guest count"
                        style={[
                          styles.roundStepper,
                          guestCount <= minGuests ? styles.roundStepperDisabled : undefined,
                        ]}
                      >
                        <Text style={styles.roundStepperText}>−</Text>
                      </Pressable>

                      <View style={styles.guestBadge}>
                        <AppText variant="h1" color="deepHarvestGreen">
                          {guestCount}
                        </AppText>
                        <AppText variant="caption" color="textSecondary">
                          {guestCount === 1 ? 'guest' : 'guests'} (up to {maxGuests})
                        </AppText>
                      </View>

                      <Pressable
                        disabled={guestCount >= maxGuests || submitting}
                        onPress={() => setGuestCount((g) => Math.min(maxGuests, g + 1))}
                        accessibilityRole="button"
                        accessibilityLabel="Increase guest count"
                        style={[
                          styles.roundStepper,
                          guestCount >= maxGuests ? styles.roundStepperDisabled : undefined,
                        ]}
                      >
                        <Text style={styles.roundStepperText}>+</Text>
                      </Pressable>
                    </View>

                    <View style={styles.priceBox}>
                      <View style={styles.rowBetween}>
                        <AppText variant="bodySmall" color="textSecondary">
                          Your visit ({guestCount} × ₹{((selectedExp?.pricePerPersonPaise ?? 0) / 100).toFixed(0)}
                          {daysCount > 1 ? ` × ${daysCount} days` : ''})
                        </AppText>
                        <AppText variant="bodySmall" color="textPrimary">
                          ₹{(subtotalPaise / 100).toFixed(2)}
                        </AppText>
                      </View>
                      <View style={styles.rowBetween}>
                        <AppText variant="bodySmall" color="textSecondary">
                          Service fee
                        </AppText>
                        <AppText variant="bodySmall" color="textPrimary">
                          ₹{(platformFeePaise / 100).toFixed(2)}
                        </AppText>
                      </View>
                      <View style={[styles.rowBetween, styles.totalRow]}>
                        <AppText variant="h3" color="deepHarvestGreen">
                          Total
                        </AppText>
                        <AppText variant="h2" color="deepHarvestGreen">
                          ₹{(totalPayablePaise / 100).toFixed(2)}
                        </AppText>
                      </View>
                    </View>

                    {commercialTerms ? (
                      <AppText variant="caption" color="textMuted">
                        Free cancellation up to {commercialTerms.fullRefundNoticeHours}h before your
                        visit.
                      </AppText>
                    ) : null}
                  </View>
                ) : null}
              </>
            )
          ) : null}
        </View>
      </ScrollView>

      {/* Sticky Continue Bar */}
      {showStickyBar ? (
        <View style={[styles.stickyBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View>
            <AppText variant="caption" color="textMuted">
              {guestCount} {guestCount === 1 ? 'guest' : 'guests'}
              {daysCount > 1 ? ` · ${daysCount} days` : ''} · total
            </AppText>
            <AppText variant="h2" color="deepHarvestGreen">
              ₹{(totalPayablePaise / 100).toFixed(0)}
            </AppText>
          </View>
          <Pressable
            disabled={!activeProvider || submitting}
            onPress={() => void handleCreateHold()}
            accessibilityRole="button"
            style={[
              styles.continueBtn,
              !activeProvider || submitting ? styles.continueBtnDisabled : undefined,
            ]}
          >
            <Text style={styles.continueBtnText}>
              {submitting ? 'Saving...' : 'Continue to Pay'}
            </Text>
            <AppIcon name="arrow-right" size={17} color="#FFFFFF" strokeWidth={2.3} />
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.warmAlabaster },
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 8,
  },
  backPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  flipIcon: { transform: [{ rotate: '180deg' }] },
  topEyebrow: { fontWeight: '700', letterSpacing: 0.7 },
  body: { paddingHorizontal: 18, gap: 16 },
  farmSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
  },
  farmThumb: { width: 64, height: 64, borderRadius: 14, overflow: 'hidden' },
  stepsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  stepItem: { alignItems: 'center', gap: 4 },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: radius.pill,
    backgroundColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDotDone: { backgroundColor: colors.deepHarvestGreen },
  stepDotText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  stepLabel: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
  stepLine: {
    flex: 1,
    height: 2,
    backgroundColor: colors.borderStrong,
    marginHorizontal: 8,
    marginBottom: 16,
  },
  conflictCard: {
    backgroundColor: colors.sandSurface,
    borderRadius: 20,
    padding: 16,
    gap: 10,
  },
  stepCard: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  refreshTouch: { minHeight: 34, justifyContent: 'center', paddingHorizontal: 6 },
  selectRow: {
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 16,
    padding: 13,
    gap: 4,
    backgroundColor: colors.warmAlabaster,
  },
  selectRowActive: {
    borderColor: colors.deepHarvestGreen,
    backgroundColor: colors.softSage,
  },
  expPricePill: {
    backgroundColor: colors.sandSurface,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  expPricePillActive: { backgroundColor: colors.deepHarvestGreen },
  expPriceText: { color: colors.deepHarvestGreen, fontSize: 13, fontWeight: '800' },
  expPriceTextActive: { color: '#FFFFFF' },
  slotGrid: { gap: 8 },
  slotCard: {
    minHeight: sizes.minTouchTarget,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.warmAlabaster,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  slotCardActive: {
    borderColor: colors.deepHarvestGreen,
    backgroundColor: colors.deepHarvestGreen,
  },
  slotCardDisabled: {
    opacity: 0.55,
    backgroundColor: colors.disabledBg,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 6,
  },
  roundStepper: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.softSage,
    borderWidth: 1,
    borderColor: colors.deepHarvestGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundStepperDisabled: { opacity: 0.4 },
  roundStepperText: { color: colors.deepHarvestGreen, fontSize: 24, fontWeight: '700', lineHeight: 26 },
  guestBadge: { alignItems: 'center', minWidth: 96 },
  priceBox: {
    backgroundColor: colors.sandSurface,
    borderRadius: 16,
    padding: 14,
    gap: 8,
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: colors.borderStrong,
    paddingTop: 8,
    marginTop: 2,
  },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 18,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    shadowColor: '#0E2A19',
    shadowOpacity: 0.12,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 8,
  },
  continueBtn: {
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.deepHarvestGreen,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  continueBtnDisabled: { opacity: 0.5 },
  continueBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  flexOne: { flex: 1 },
});
