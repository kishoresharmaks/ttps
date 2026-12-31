import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FarmImage } from '../components/FarmImage';
import { getCoverMediaUrl, getPartnerBrandLabel } from '../components/home/home-helpers';
import {
  AppButton,
  AppIcon,
  AppInput,
  AppText,
  EmptyState,
  ErrorState,
  LoadingView,
} from '../components/ui';
import {
  MobileApiError,
  MobileExperienceItem,
  MobileFarmCardItem,
  MobileGroupProgramRequest,
  MobileGroupProgramType,
  MobileLoyaltyAccount,
  MobileSlotItem,
  acceptCustomerGroupQuote,
  checkoutCustomerGroupRequest,
  createCustomerGroupRequest,
  declineCustomerGroupQuote,
  fetchCustomerGroupRequests,
  fetchCustomerLoyaltyAccount,
  fetchMobileFarmAvailability,
  fetchMobileFarmsPage,
} from '../mobile-api';
import { colors, radius, shadows, sizes, spacing } from '../theme';

export interface GroupsAndRewardsScreenProps {
  locale: SupportedLocale;
  onOpenBooking: (bookingId: string) => void;
}

const PROGRAM_TYPES: Array<{
  value: MobileGroupProgramType;
  label: string;
  icon: 'award' | 'compass' | 'users';
}> = [
  { value: 'SCHOOL', label: 'School Trip', icon: 'award' },
  { value: 'CORPORATE', label: 'Team Outing', icon: 'compass' },
  { value: 'COMMUNITY', label: 'Family & Community', icon: 'users' },
];

type SectionKey = 'new' | 'requests' | 'loyalty';

function getStatusBadgeStyle(status: string): { bg: string; fg: string; label: string } {
  switch (status) {
    case 'QUOTED':
      return { bg: colors.warmTerracottaTint, fg: colors.terracottaAccent, label: 'Quote Ready' };
    case 'ACCEPTED':
      return { bg: colors.softSage, fg: colors.deepHarvestGreen, label: 'Ready to Pay' };
    case 'CONVERTED':
      return { bg: '#DCFCE7', fg: '#166534', label: 'Booked' };
    case 'DECLINED':
    case 'EXPIRED':
      return { bg: colors.disabledBg, fg: colors.textMuted, label: status === 'EXPIRED' ? 'Expired' : 'Declined' };
    default:
      return { bg: colors.sandSurface, fg: colors.deepHarvestGreen, label: 'Sent to Host' };
  }
}

export function GroupsAndRewardsScreen({
  locale,
  onOpenBooking,
}: GroupsAndRewardsScreenProps) {
  const insets = useSafeAreaInsets();
  const [section, setSection] = useState<SectionKey>('new');
  const [groupFarms, setGroupFarms] = useState<MobileFarmCardItem[]>([]);
  const [requests, setRequests] = useState<MobileGroupProgramRequest[]>([]);
  const [loyalty, setLoyalty] = useState<MobileLoyaltyAccount | null>(null);

  const [farmId, setFarmId] = useState('');
  const [farmSearch, setFarmSearch] = useState('');
  const [filterDistrictId, setFilterDistrictId] = useState('');
  const [filterStay, setFilterStay] = useState(false);
  const [filterDining, setFilterDining] = useState(false);

  const [selectedFarmSlots, setSelectedFarmSlots] = useState<MobileSlotItem[]>([]);
  const [selectedFarmExperiences, setSelectedFarmExperiences] = useState<MobileExperienceItem[]>([]);
  const [selectedGroupExpId, setSelectedGroupExpId] = useState('');
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [slotsError, setSlotsError] = useState<string | null>(null);
  const submitLockRef = useRef(false);
  const farmReqSeqRef = useRef(0);

  const [programType, setProgramType] = useState<MobileGroupProgramType>('SCHOOL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [estimatedGuests, setEstimatedGuests] = useState('');
  const [requirements, setRequirements] = useState('');
  const [checkoutKeys, setCheckoutKeys] = useState<Record<string, string>>({});
  const [loadedAtMs, setLoadedAtMs] = useState(0);

  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [modalNotice, setModalNotice] = useState<string | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);

    try {
      const [farmsRes, groupRows, loyaltyRes] = await Promise.all([
        fetchMobileFarmsPage({ groupVisitSuitable: true, limit: 50 }),
        fetchCustomerGroupRequests(),
        fetchCustomerLoyaltyAccount(),
      ]);
      setGroupFarms(farmsRes.items);
      setFarmId((prev) => prev || farmsRes.items[0]?.id || '');
      setRequests(groupRows);
      setLoyalty(loyaltyRes);
      setLoadedAtMs(Date.now());
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load Groups & Rewards');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const selectedFarm = useMemo(
    () => groupFarms.find((farm) => farm.id === farmId) ?? null,
    [groupFarms, farmId],
  );

  const selectedRequest = useMemo(
    () => requests.find((r) => r.id === selectedRequestId) ?? null,
    [requests, selectedRequestId],
  );

  const uniqueDistricts = useMemo(() => {
    const map = new Map<string, { id: string; nameEn: string; nameTa: string }>();
    for (const farm of groupFarms) {
      if (farm.district && !map.has(farm.district.id)) {
        map.set(farm.district.id, {
          id: farm.district.id,
          nameEn: farm.district.nameEn,
          nameTa: farm.district.nameTa,
        });
      }
    }
    return Array.from(map.values());
  }, [groupFarms]);

  const filteredGroupFarms = useMemo(() => {
    const q = farmSearch.trim().toLowerCase();
    return groupFarms.filter((farm) => {
      if (filterDistrictId && farm.district.id !== filterDistrictId) return false;
      if (filterStay && !farm.hasFarmStay) return false;
      if (filterDining && !farm.hasDining) return false;
      if (!q) return true;
      return (
        farm.name.toLowerCase().includes(q) ||
        (farm.nameTa ?? '').toLowerCase().includes(q) ||
        (farm.city ?? '').toLowerCase().includes(q) ||
        farm.district.nameEn.toLowerCase().includes(q)
      );
    });
  }, [groupFarms, farmSearch, filterDistrictId, filterStay, filterDining]);

  useEffect(() => {
    const slug = selectedFarm?.slug;
    const seq = ++farmReqSeqRef.current;
    if (!slug) {
      setSelectedFarmSlots([]);
      setSelectedFarmExperiences([]);
      setSelectedGroupExpId('');
      setSlotsError(null);
      return;
    }
    let active = true;
    setSlotsLoading(true);
    setSlotsError(null);
    void fetchMobileFarmAvailability(slug)
      .then((avail) => {
        if (!active || seq !== farmReqSeqRef.current) return;
        setSelectedFarmExperiences(avail.experiences);
        setSelectedFarmSlots(avail.slots);
        setSelectedGroupExpId((prev) =>
          prev && avail.experiences.some((e) => e.id === prev)
            ? prev
            : avail.experiences[0]?.id ?? '',
        );
      })
      .catch((err) => {
        if (!active || seq !== farmReqSeqRef.current) return;
        setSlotsError(err instanceof Error ? err.message : 'Unable to load open dates');
        setSelectedFarmSlots([]);
        setSelectedFarmExperiences([]);
        setSelectedGroupExpId('');
      })
      .finally(() => {
        if (active && seq === farmReqSeqRef.current) setSlotsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedFarm?.slug]);

  const filteredSlotsByExp = useMemo(
    () =>
      selectedGroupExpId
        ? selectedFarmSlots.filter((s) => s.experienceId === selectedGroupExpId)
        : selectedFarmSlots,
    [selectedFarmSlots, selectedGroupExpId],
  );

  function enumerateDateRange(fromIso: string, toIso: string): string[] {
    const out: string[] = [];
    const cursor = new Date(`${fromIso}T00:00:00Z`);
    const end = new Date(`${toIso}T00:00:00Z`);
    if (Number.isNaN(cursor.getTime()) || Number.isNaN(end.getTime())) return out;
    let safety = 0;
    while (cursor <= end && safety < 62) {
      out.push(cursor.toISOString().slice(0, 10));
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      safety += 1;
    }
    return out;
  }

  function findUnavailableDatesInRange(fromIso: string, toIso: string): string[] {
    if (filteredSlotsByExp.length === 0) return [];
    const openDates = new Set(
      filteredSlotsByExp
        .filter((slot) =>
          typeof slot.bookable === 'boolean'
            ? slot.bookable
            : !slot.bookedOnDate && slot.status === 'OPEN' && slot.remainingSeats > 0,
        )
        .map((slot) => slot.slotDate.slice(0, 10)),
    );
    return enumerateDateRange(fromIso, toIso).filter((d) => !openDates.has(d));
  }

  function handleSlotDateTap(dateIso: string) {
    setFormError(null);
    if (!startDate || (startDate && endDate)) {
      setStartDate(dateIso);
      setEndDate('');
      return;
    }
    if (dateIso < startDate) {
      setStartDate(dateIso);
      setEndDate('');
      return;
    }
    const gaps = findUnavailableDatesInRange(startDate, dateIso);
    if (gaps.length > 0) {
      setFormError(
        `No open slots on ${gaps.join(', ')}. Pick consecutive open days or tap the same day for a 1-day visit.`,
      );
      return;
    }
    setEndDate(dateIso);
  }

  async function handleCreateRequest() {
    if (submitLockRef.current) return;
    setFormError(null);
    setFormNotice(null);

    const finalStart = startDate.trim();
    const finalEnd = (endDate || startDate).trim();
    const guests = Number(estimatedGuests);
    if (!farmId) {
      setFormError('Please pick a farm above first.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(finalStart) || !/^\d{4}-\d{2}-\d{2}$/.test(finalEnd)) {
      setFormError('Tap an open day in Step 2 to pick your visit dates.');
      return;
    }
    if (finalEnd < finalStart) {
      setFormError('End date must be on or after the start date.');
      return;
    }
    if (!Number.isInteger(guests) || guests < 1 || guests > 5000) {
      setFormError('Enter how many guests are coming (1–5000).');
      return;
    }
    const gaps = findUnavailableDatesInRange(finalStart, finalEnd);
    if (gaps.length > 0) {
      setFormError(
        `Cannot request ${finalStart} to ${finalEnd} — no open slots on ${gaps.join(', ')}. Pick consecutive open dates.`,
      );
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      await createCustomerGroupRequest({
        farmId,
        programType,
        preferredStartDate: finalStart,
        preferredEndDate: finalEnd,
        estimatedGuests: guests,
        requirements: requirements.trim() || undefined,
      });
      setStartDate('');
      setEndDate('');
      setEstimatedGuests('');
      setRequirements('');
      setFormNotice('Your enquiry is on its way to the farm host!');
      await loadData(true);
      setSection('requests');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to send your enquiry right now.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  async function handleAcceptQuote(requestId: string) {
    setSubmitting(true);
    setModalError(null);
    setModalNotice(null);
    try {
      await acceptCustomerGroupQuote(requestId);
      setModalNotice('Quote accepted! Tap Continue to Payment to lock your dates.');
      await loadData(true);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to accept quote.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeclineQuote(requestId: string) {
    setSubmitting(true);
    setModalError(null);
    setModalNotice(null);
    try {
      await declineCustomerGroupQuote(requestId);
      setModalNotice('Quote declined.');
      await loadData(true);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to decline quote.');
    } finally {
      setSubmitting(false);
    }
  }

  async function resolveActiveGroupProvider(
    group: MobileGroupProgramRequest,
  ): Promise<'RAZORPAY' | 'SANDBOX' | 'OFFLINE' | null> {
    const farmSlug =
      group.farm?.slug ?? groupFarms.find((f) => f.id === group.farmId)?.slug ?? '';
    if (!farmSlug) return 'RAZORPAY';
    const availability = await fetchMobileFarmAvailability(farmSlug);
    const options = availability.paymentOptions;
    if (options?.razorpayEnabled) return 'RAZORPAY';
    if (options?.sandboxEnabled) return 'SANDBOX';
    if (options?.offlineEnabled) return 'OFFLINE';
    return null;
  }

  async function handleGroupCheckout(group: MobileGroupProgramRequest) {
    if (submitLockRef.current) return;
    const requestId = group.id;
    const idempotencyKey =
      checkoutKeys[requestId] ?? `mob-grp-${requestId.slice(0, 8)}-${Date.now()}`;
    setCheckoutKeys((prev) => ({ ...prev, [requestId]: idempotencyKey }));
    submitLockRef.current = true;
    setSubmitting(true);
    setModalError(null);
    setModalNotice(null);
    try {
      const provider = await resolveActiveGroupProvider(group);
      if (!provider) {
        setModalError('Online payments are currently unavailable for this environment.');
        return;
      }
      const result = await checkoutCustomerGroupRequest(requestId, {
        idempotencyKey,
        provider,
      });
      setSelectedRequestId(null);
      await loadData(true);
      onOpenBooking(result.booking.id);
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 404) {
        setModalError('Group checkout is not available on this server yet.');
        return;
      }
      setModalError(err instanceof Error ? err.message : 'Unable to start payment.');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }

  const loyaltyEntries = loyalty?.entries ?? loyalty?.ledger ?? [];
  const hasGroupFilters = Boolean(farmSearch.trim() || filterDistrictId || filterStay || filterDining);

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'android' ? 'height' : undefined}
    >
      <ScrollView
        style={styles.screen}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadData(true)}
            colors={[colors.deepHarvestGreen]}
          />
        }
      >
        {/* Warm Hero Card */}
        <View style={styles.heroWrap}>
          <View style={styles.heroCard}>
            <View style={styles.heroBadge}>
              <AppIcon
                name={section === 'loyalty' ? 'award' : 'users'}
                size={13}
                color="#A9D6B5"
                strokeWidth={2.2}
              />
              <Text style={styles.heroBadgeText}>
                {section === 'loyalty' ? 'VISIT POINTS' : 'GROUPS & OUTINGS'}
              </Text>
            </View>
            <AppText variant="h1" style={styles.heroTitle}>
              {section === 'new'
                ? 'Plan a Group Visit'
                : section === 'requests'
                  ? 'Your Enquiries'
                  : 'Visit Points'}
            </AppText>
            <AppText variant="bodySmall" style={styles.heroSubtitle}>
              {section === 'loyalty'
                ? 'Collect points on every completed farm visit and track your rewards.'
                : 'Bring your school, team, or family for a joyful day on a Tamil Nadu farm.'}
            </AppText>
            <View style={styles.heroStatsRow}>
              <Pressable onPress={() => setSection('new')} style={styles.heroStatPill}>
                <AppText variant="h3" style={styles.heroStatValue}>{groupFarms.length}</AppText>
                <AppText variant="caption" style={styles.heroStatLabel}>Farms</AppText>
              </Pressable>
              <Pressable onPress={() => setSection('requests')} style={styles.heroStatPill}>
                <AppText variant="h3" style={styles.heroStatValue}>{requests.length}</AppText>
                <AppText variant="caption" style={styles.heroStatLabel}>Requests</AppText>
              </Pressable>
              <Pressable onPress={() => setSection('loyalty')} style={styles.heroStatPill}>
                <AppText variant="h3" style={styles.heroStatValue}>{loyalty?.pointsBalance ?? 0}</AppText>
                <AppText variant="caption" style={styles.heroStatLabel}>Points</AppText>
              </Pressable>
            </View>
          </View>
        </View>

        <View style={styles.body}>
          {/* Clean 3-Pill Switcher */}
          <View style={styles.segmentRow}>
            <Pressable
              onPress={() => setSection('new')}
              accessibilityRole="tab"
              accessibilityState={{ selected: section === 'new' }}
              style={[styles.segmentBtn, section === 'new' ? styles.segmentActive : undefined]}
            >
              <AppIcon
                name="leaf"
                size={14}
                color={section === 'new' ? '#FFFFFF' : colors.deepHarvestGreen}
                strokeWidth={2.2}
              />
              <AppText variant="caption" color={section === 'new' ? 'textOnPrimary' : 'textPrimary'}>
                New Visit
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => setSection('requests')}
              accessibilityRole="tab"
              accessibilityState={{ selected: section === 'requests' }}
              style={[styles.segmentBtn, section === 'requests' ? styles.segmentActive : undefined]}
            >
              <AppIcon
                name="ticket"
                size={14}
                color={section === 'requests' ? '#FFFFFF' : colors.deepHarvestGreen}
                strokeWidth={2.2}
              />
              <AppText variant="caption" color={section === 'requests' ? 'textOnPrimary' : 'textPrimary'}>
                Requests ({requests.length})
              </AppText>
            </Pressable>

            <Pressable
              onPress={() => setSection('loyalty')}
              accessibilityRole="tab"
              accessibilityState={{ selected: section === 'loyalty' }}
              style={[styles.segmentBtn, section === 'loyalty' ? styles.segmentActive : undefined]}
            >
              <AppIcon
                name="award"
                size={14}
                color={section === 'loyalty' ? '#FFFFFF' : colors.deepHarvestGreen}
                strokeWidth={2.2}
              />
              <AppText variant="caption" color={section === 'loyalty' ? 'textOnPrimary' : 'textPrimary'}>
                Points
              </AppText>
            </Pressable>
          </View>

          {loading ? <LoadingView message="Loading farms & enquiries..." /> : null}
          {!loading && loadError ? (
            <ErrorState message={loadError} onRetry={() => void loadData(false)} />
          ) : null}

          {/* TAB 1: NEW VISIT (3-STEP SHOPPING/BOOKING FLOW) */}
          {!loading && !loadError && section === 'new' ? (
            groupFarms.length === 0 ? (
              <EmptyState
                title="No group farms open right now"
                description="Check back soon — hosts update their group availability regularly."
              />
            ) : (
              <>
                {/* STEP 1: Pick a Farm */}
                <View style={[styles.stepCard, shadows.card]}>
                  <View style={styles.stepHeader}>
                    <View style={styles.stepNum}><Text style={styles.stepNumText}>1</Text></View>
                    <View style={styles.flexOne}>
                      <AppText variant="h3" color="deepHarvestGreen">Pick a Farm</AppText>
                      <AppText variant="caption" color="textMuted">
                        Tap a farm card to check open dates
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.searchWrap}>
                    <View style={styles.searchIconLeft} pointerEvents="none">
                      <AppIcon name="search" size={17} color={colors.textMuted} strokeWidth={2.2} />
                    </View>
                    <AppInput
                      value={farmSearch}
                      onChangeText={setFarmSearch}
                      placeholder="Search farm, village, or district..."
                      accessibilityLabel="Filter group farms"
                      containerStyle={styles.searchContainer}
                      style={styles.searchInput}
                    />
                  </View>

                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.pillRow}
                  >
                    {hasGroupFilters ? (
                      <Pressable
                        onPress={() => {
                          setFarmSearch('');
                          setFilterDistrictId('');
                          setFilterStay(false);
                          setFilterDining(false);
                        }}
                        accessibilityRole="button"
                        style={[styles.pill, styles.iconPill, styles.clearPill]}
                      >
                        <AppIcon name="x" size={13} color={colors.terracottaAccent} strokeWidth={2.4} />
                        <AppText variant="caption" color="terracottaAccent">Clear filters</AppText>
                      </Pressable>
                    ) : null}

                    {uniqueDistricts.map((dist) => {
                      const active = filterDistrictId === dist.id;
                      return (
                        <Pressable
                          key={dist.id}
                          onPress={() => setFilterDistrictId(active ? '' : dist.id)}
                          style={[styles.pill, active ? styles.pillActive : undefined]}
                        >
                          <AppText variant="caption" color={active ? 'textOnPrimary' : 'textPrimary'}>
                            {pickBilingualText({ en: dist.nameEn, ta: dist.nameTa }, locale)}
                          </AppText>
                        </Pressable>
                      );
                    })}

                    <Pressable
                      onPress={() => setFilterStay((v) => !v)}
                      style={[styles.pill, styles.iconPill, filterStay ? styles.pillActive : undefined]}
                    >
                      <AppIcon
                        name="home"
                        size={13}
                        color={filterStay ? '#FFFFFF' : colors.deepHarvestGreen}
                        strokeWidth={2}
                      />
                      <AppText variant="caption" color={filterStay ? 'textOnPrimary' : 'textPrimary'}>
                        Stay
                      </AppText>
                    </Pressable>

                    <Pressable
                      onPress={() => setFilterDining((v) => !v)}
                      style={[styles.pill, styles.iconPill, filterDining ? styles.pillActive : undefined]}
                    >
                      <AppIcon
                        name="utensils"
                        size={13}
                        color={filterDining ? '#FFFFFF' : colors.terracottaAccent}
                        strokeWidth={2}
                      />
                      <AppText variant="caption" color={filterDining ? 'textOnPrimary' : 'textPrimary'}>
                        Patti Samayal
                      </AppText>
                    </Pressable>
                  </ScrollView>

                  {filteredGroupFarms.length === 0 ? (
                    <EmptyState
                      title="No matching farms"
                      description="Try clearing search or filter chips above."
                    />
                  ) : (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.farmStripRow}
                    >
                      {filteredGroupFarms.map((farm) => {
                        const active = farm.id === farmId;
                        const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                        const districtLabel = pickBilingualText(
                          { en: farm.district.nameEn, ta: farm.district.nameTa },
                          locale,
                        );
                        const partnerBrand = getPartnerBrandLabel(farm);
                        return (
                          <Pressable
                            key={farm.id}
                            onPress={() => {
                              setFarmId(farm.id);
                              setStartDate('');
                              setEndDate('');
                              setFormError(null);
                            }}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            style={[
                              styles.groupFarmCard,
                              active ? styles.groupFarmCardSelected : undefined,
                            ]}
                          >
                            <View style={styles.farmImageWrap}>
                              <FarmImage
                                url={getCoverMediaUrl(farm)}
                                fallbackTitle={farmName}
                                height={134}
                                borderRadius={14}
                              />
                              {active ? (
                                <View style={styles.selectedOverlayBadge}>
                                  <AppIcon name="check-circle" size={13} color="#FFFFFF" strokeWidth={2.4} />
                                  <Text style={styles.selectedOverlayText}>Selected</Text>
                                </View>
                              ) : null}
                            </View>
                            <View style={styles.farmCardBody}>
                              {partnerBrand ? (
                                <View style={styles.partnerBadge}>
                                  <AppText variant="caption" color="terracottaAccent" numberOfLines={1}>
                                    {partnerBrand}
                                  </AppText>
                                </View>
                              ) : null}
                              <AppText variant="label" color="deepHarvestGreen" numberOfLines={1}>
                                {farmName}
                              </AppText>
                              <View style={styles.inlineRow}>
                                <AppIcon name="map-pin" size={12} color={colors.terracottaAccent} strokeWidth={2.2} />
                                <AppText variant="caption" color="textSecondary" numberOfLines={1}>
                                  {farm.city ? `${farm.city}, ` : ''}{districtLabel}
                                </AppText>
                              </View>
                            </View>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>

                {/* STEP 2: Pick Dates */}
                {selectedFarm ? (
                  <View style={[styles.stepCard, shadows.card]}>
                    <View style={styles.stepHeader}>
                      <View style={styles.stepNum}><Text style={styles.stepNumText}>2</Text></View>
                      <View style={styles.flexOne}>
                        <AppText variant="h3" color="deepHarvestGreen">Pick Your Dates</AppText>
                        <AppText variant="caption" color="textMuted">
                          Tap an open day to pick start & end dates
                        </AppText>
                      </View>
                    </View>

                    {selectedFarmExperiences.length > 0 ? (
                      <View style={{ gap: 6 }}>
                        <AppText variant="caption" color="textSecondary">
                          Choose Experience
                        </AppText>
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          contentContainerStyle={styles.pillRow}
                        >
                          {selectedFarmExperiences.map((exp) => {
                            const active = exp.id === selectedGroupExpId;
                            return (
                              <Pressable
                                key={exp.id}
                                onPress={() => {
                                  setSelectedGroupExpId(exp.id);
                                  setStartDate('');
                                  setEndDate('');
                                  setFormError(null);
                                }}
                                accessibilityRole="button"
                                accessibilityState={{ selected: active }}
                                style={[styles.pill, active ? styles.pillActive : undefined]}
                              >
                                <AppText
                                  variant="caption"
                                  color={active ? 'textOnPrimary' : 'textPrimary'}
                                >
                                  {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)}
                                </AppText>
                              </Pressable>
                            );
                          })}
                        </ScrollView>
                      </View>
                    ) : null}

                    {slotsLoading ? (
                      <LoadingView message="Checking open days..." />
                    ) : slotsError ? (
                      <View style={styles.inlineWarnBox}>
                        <AppText variant="caption" color="error">{slotsError}</AppText>
                      </View>
                    ) : filteredSlotsByExp.length > 0 ? (
                      <View style={styles.slotList}>
                        {filteredSlotsByExp.slice(0, 10).map((slot) => {
                          const dateIso = slot.slotDate.slice(0, 10);
                          const bookable =
                            typeof slot.bookable === 'boolean'
                              ? slot.bookable
                              : !slot.bookedOnDate &&
                                slot.status === 'OPEN' &&
                                slot.remainingSeats > 0;
                          const isInSelectedRange =
                            Boolean(startDate) &&
                            (endDate ? dateIso >= startDate && dateIso <= endDate : dateIso === startDate);
                          const exp = selectedFarmExperiences.find((e) => e.id === slot.experienceId);
                          return (
                            <Pressable
                              key={slot.id}
                              disabled={!bookable}
                              onPress={() => handleSlotDateTap(dateIso)}
                              accessibilityRole="button"
                              accessibilityState={{ selected: isInSelectedRange, disabled: !bookable }}
                              style={[
                                styles.slotRow,
                                isInSelectedRange ? styles.slotRowSelected : undefined,
                                !bookable ? styles.slotRowDisabled : undefined,
                              ]}
                            >
                              <View style={styles.flexOne}>
                                <AppText
                                  variant="label"
                                  color={isInSelectedRange ? 'textOnPrimary' : bookable ? 'deepHarvestGreen' : 'textMuted'}
                                >
                                  {dateIso} · {slot.startTime}–{slot.endTime}
                                </AppText>
                                {exp ? (
                                  <AppText
                                    variant="caption"
                                    color={isInSelectedRange ? 'softSage' : 'textSecondary'}
                                    numberOfLines={1}
                                  >
                                    {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)}
                                  </AppText>
                                ) : null}
                              </View>
                              <AppText
                                variant="caption"
                                color={isInSelectedRange ? 'textOnPrimary' : bookable ? 'success' : 'textMuted'}
                              >
                                {bookable ? `${slot.remainingSeats} open` : 'Booked'}
                              </AppText>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : (
                      <View style={styles.inlineWarnBox}>
                        <AppText variant="caption" color="textSecondary">
                          No open dates posted for this experience yet. Try another experience or pick a different farm.
                        </AppText>
                      </View>
                    )}

                    {/* Tap-Only Selected Dates Summary (No Manual Typing) */}
                    {startDate ? (
                      <View style={styles.selectedRangeBar}>
                        <View style={styles.flexOne}>
                          <AppText variant="caption" color="textMuted">
                            SELECTED VISIT DATES
                          </AppText>
                          <AppText variant="label" color="deepHarvestGreen">
                            {startDate}
                            {endDate && endDate !== startDate ? ` → ${endDate}` : ' (1 day)'}
                          </AppText>
                        </View>
                        <Pressable
                          onPress={() => {
                            setStartDate('');
                            setEndDate('');
                            setFormError(null);
                          }}
                          accessibilityRole="button"
                          style={styles.clearDatesBtn}
                        >
                          <AppIcon name="x" size={12} color={colors.terracottaAccent} strokeWidth={2.4} />
                          <AppText variant="caption" color="terracottaAccent">
                            Clear
                          </AppText>
                        </Pressable>
                      </View>
                    ) : null}

                    {formError && startDate && !endDate ? (
                      <View style={styles.inlineErrorBox}>
                        <AppIcon name="x" size={14} color={colors.error} strokeWidth={2.4} />
                        <AppText variant="caption" color="error" style={styles.flexOne}>
                          {formError}
                        </AppText>
                      </View>
                    ) : null}
                  </View>
                ) : null}

                {/* STEP 3: Group Details + INLINE Validation/Success */}
                <View style={[styles.stepCard, shadows.card]}>
                  <View style={styles.stepHeader}>
                    <View style={styles.stepNum}><Text style={styles.stepNumText}>3</Text></View>
                    <View style={styles.flexOne}>
                      <AppText variant="h3" color="deepHarvestGreen">Group Details</AppText>
                      <AppText variant="caption" color="textMuted">
                        Tell the host about your visit
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.pillWrap}>
                    {PROGRAM_TYPES.map((item) => {
                      const active = item.value === programType;
                      return (
                        <Pressable
                          key={item.value}
                          onPress={() => setProgramType(item.value)}
                          style={[styles.pill, styles.iconPill, active ? styles.pillActive : undefined]}
                        >
                          <AppIcon
                            name={item.icon}
                            size={13}
                            color={active ? '#FFFFFF' : colors.deepHarvestGreen}
                            strokeWidth={2.1}
                          />
                          <AppText variant="caption" color={active ? 'textOnPrimary' : 'textPrimary'}>
                            {item.label}
                          </AppText>
                        </Pressable>
                      );
                    })}
                  </View>

                  <AppInput
                    label="How many guests?"
                    value={estimatedGuests}
                    onChangeText={(v) => { setEstimatedGuests(v); setFormError(null); }}
                    keyboardType="numeric"
                    placeholder="e.g. 25"
                    editable={!submitting}
                  />

                  <AppInput
                    label="Anything special? (Optional)"
                    value={requirements}
                    onChangeText={setRequirements}
                    placeholder="Meals, workshops, kids activities..."
                    multiline
                    editable={!submitting}
                  />

                  {/* Inline feedback right above the action button */}
                  {formError ? (
                    <View style={styles.inlineErrorBox}>
                      <AppIcon name="x" size={14} color={colors.error} strokeWidth={2.4} />
                      <AppText variant="caption" color="error" style={styles.flexOne}>
                        {formError}
                      </AppText>
                    </View>
                  ) : null}

                  {formNotice ? (
                    <View style={styles.inlineSuccessBox}>
                      <AppIcon name="check-circle" size={14} color={colors.success} strokeWidth={2.4} />
                      <AppText variant="caption" color="success" style={styles.flexOne}>
                        {formNotice}
                      </AppText>
                    </View>
                  ) : null}

                  <AppButton
                    label={submitting ? 'Sending...' : 'Send Enquiry to Host'}
                    variant="primary"
                    loading={submitting}
                    onPress={() => void handleCreateRequest()}
                  />
                </View>
              </>
            )
          ) : null}

          {/* TAB 2: MY REQUESTS (COMPACT CARDS + TAP FOR FULL DETAILS MODAL) */}
          {!loading && !loadError && section === 'requests' ? (
            requests.length === 0 ? (
              <EmptyState
                title="No enquiries yet"
                description="Send your first school, team, or family visit enquiry from the New Visit tab."
                actionLabel="Plan a Visit"
                onAction={() => setSection('new')}
              />
            ) : (
              <View style={styles.requestsList}>
                {formNotice ? (
                  <View style={styles.inlineSuccessBox}>
                    <AppIcon name="check-circle" size={15} color={colors.success} strokeWidth={2.4} />
                    <AppText variant="bodySmall" color="success" style={styles.flexOne}>
                      {formNotice}
                    </AppText>
                  </View>
                ) : null}

                {requests.map((group) => {
                  const farmName =
                    group.farm?.name ??
                    groupFarms.find((f) => f.id === group.farmId)?.name ??
                    'Verified Farm';
                  const isQuoteExpired =
                    group.status === 'QUOTED' &&
                    Boolean(group.quoteExpiresAt) &&
                    loadedAtMs > 0 &&
                    new Date(group.quoteExpiresAt!).getTime() <= loadedAtMs;
                  const badge = getStatusBadgeStyle(isQuoteExpired ? 'EXPIRED' : group.status);
                  const progLabel =
                    PROGRAM_TYPES.find((p) => p.value === group.programType)?.label ?? group.programType;

                  return (
                    <Pressable
                      key={group.id}
                      onPress={() => {
                        setModalError(null);
                        setModalNotice(null);
                        setSelectedRequestId(group.id);
                      }}
                      accessibilityRole="button"
                      style={[styles.requestCard, shadows.card]}
                    >
                      <View style={styles.rowBetween}>
                        <View style={styles.flexOne}>
                          <AppText variant="h3" color="deepHarvestGreen" numberOfLines={1}>
                            {farmName}
                          </AppText>
                          <AppText variant="caption" color="textMuted">
                            {progLabel} · {group.estimatedGuests} guests
                          </AppText>
                        </View>
                        <View style={[styles.statusPill, { backgroundColor: badge.bg }]}>
                          <Text style={[styles.statusPillText, { color: badge.fg }]}>{badge.label}</Text>
                        </View>
                      </View>

                      <View style={styles.requestMetaRow}>
                        <AppIcon name="compass" size={13} color={colors.textSecondary} strokeWidth={2} />
                        <AppText variant="bodySmall" color="textSecondary" style={styles.flexOne}>
                          {group.preferredStartDate.slice(0, 10)} – {group.preferredEndDate.slice(0, 10)}
                        </AppText>
                        {group.quotedTotalPaise !== null ? (
                          <AppText variant="label" color="deepHarvestGreen">
                            ₹{(group.quotedTotalPaise / 100).toFixed(0)}
                          </AppText>
                        ) : null}
                        <AppIcon name="chevron-right" size={16} color={colors.textMuted} strokeWidth={2.2} />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )
          ) : null}

          {/* TAB 3: VISIT POINTS */}
          {!loading && !loadError && section === 'loyalty' ? (
            <View style={styles.requestsList}>
              <View style={[styles.pointsWalletCard, shadows.card]}>
                <AppIcon name="award" size={26} color="#FFFFFF" strokeWidth={2.2} />
                <View style={styles.flexOne}>
                  <Text style={styles.pointsWalletLabel}>YOUR VISIT POINTS</Text>
                  <Text style={styles.pointsWalletValue}>{loyalty?.pointsBalance ?? 0}</Text>
                </View>
              </View>

              {loyaltyEntries.length === 0 ? (
                <EmptyState
                  title="No points earned yet"
                  description="Points appear automatically after you complete a farm visit."
                  actionLabel="Refresh"
                  onAction={() => void loadData(true)}
                />
              ) : (
                loyaltyEntries.map((entry) => (
                  <View key={entry.id} style={[styles.requestCard, shadows.card]}>
                    <View style={styles.rowBetween}>
                      <AppText variant="bodySmall" color="textPrimary" style={styles.flexOne}>
                        {entry.description}
                      </AppText>
                      <AppText
                        variant="h3"
                        color={entry.pointsDelta >= 0 ? 'success' : 'terracottaAccent'}
                      >
                        {entry.pointsDelta > 0 ? `+${entry.pointsDelta}` : entry.pointsDelta}
                      </AppText>
                    </View>
                    <AppText variant="caption" color="textMuted">{entry.createdAt.slice(0, 10)}</AppText>
                  </View>
                ))
              )}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {/* Enquiry Full Details Modal (always renders cleanly above bottom dock) */}
      <Modal
        visible={Boolean(selectedRequest)}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => setSelectedRequestId(null)}
      >
        <View style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSelectedRequestId(null)} />
          {selectedRequest ? (() => {
            const farmName =
              selectedRequest.farm?.name ??
              groupFarms.find((f) => f.id === selectedRequest.farmId)?.name ??
              'Verified Farm';
            const isQuoteExpired =
              selectedRequest.status === 'QUOTED' &&
              Boolean(selectedRequest.quoteExpiresAt) &&
              loadedAtMs > 0 &&
              new Date(selectedRequest.quoteExpiresAt!).getTime() <= loadedAtMs;
            const badge = getStatusBadgeStyle(isQuoteExpired ? 'EXPIRED' : selectedRequest.status);
            const activeCheckout = selectedRequest.checkoutBookings?.[0] ?? null;

            return (
              <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
                <View style={styles.modalGrabber} />
                <View style={styles.rowBetween}>
                  <View style={styles.flexOne}>
                    <AppText variant="h2" color="deepHarvestGreen">{farmName}</AppText>
                    <View style={[styles.statusPill, styles.selfStart, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.statusPillText, { color: badge.fg }]}>{badge.label}</Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => setSelectedRequestId(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Close details"
                    style={styles.modalCloseBtn}
                  >
                    <AppIcon name="x" size={18} color={colors.textPrimary} strokeWidth={2.2} />
                  </Pressable>
                </View>

                <ScrollView style={styles.modalBody} contentContainerStyle={styles.modalBodyContent}>
                  <View style={styles.detailBox}>
                    <AppText variant="caption" color="textMuted">DATES & GROUP</AppText>
                    <AppText variant="bodySmall" color="textPrimary">
                      {selectedRequest.preferredStartDate.slice(0, 10)} – {selectedRequest.preferredEndDate.slice(0, 10)}
                    </AppText>
                    <AppText variant="bodySmall" color="textSecondary">
                      {selectedRequest.programType} · {selectedRequest.estimatedGuests} guests
                    </AppText>
                  </View>

                  {selectedRequest.quotedTotalPaise !== null ? (
                    <View style={styles.quoteHighlightBox}>
                      <AppText variant="caption" color="terracottaAccent">ALL-INCLUSIVE HOST QUOTE</AppText>
                      <AppText variant="h1" color="deepHarvestGreen">
                        ₹{(selectedRequest.quotedTotalPaise / 100).toFixed(2)}
                      </AppText>
                      <AppText variant="caption" color="textSecondary">
                        No extra platform fee
                        {selectedRequest.quoteExpiresAt
                          ? ` · Valid until ${new Date(selectedRequest.quoteExpiresAt).toLocaleString()}`
                          : ''}
                      </AppText>
                    </View>
                  ) : null}

                  {selectedRequest.hostNotes ? (
                    <View style={styles.detailBox}>
                      <AppText variant="caption" color="textMuted">NOTE FROM HOST</AppText>
                      <AppText variant="bodySmall" color="textPrimary">{selectedRequest.hostNotes}</AppText>
                    </View>
                  ) : null}

                  {(selectedRequest.slots?.length ?? 0) > 0 ? (
                    <View style={styles.detailBox}>
                      <AppText variant="caption" color="textMuted">SELECTED SLOTS</AppText>
                      {selectedRequest.slots?.map((gs, i) => (
                        <AppText key={i} variant="bodySmall" color="textPrimary">
                          • {gs.slotDate.slice(0, 10)}
                          {gs.slot ? ` (${gs.slot.startTime}–${gs.slot.endTime})` : ''}
                        </AppText>
                      ))}
                    </View>
                  ) : null}

                  {modalError ? (
                    <View style={styles.inlineErrorBox}>
                      <AppIcon name="x" size={14} color={colors.error} strokeWidth={2.4} />
                      <AppText variant="caption" color="error" style={styles.flexOne}>{modalError}</AppText>
                    </View>
                  ) : null}

                  {modalNotice ? (
                    <View style={styles.inlineSuccessBox}>
                      <AppIcon name="check-circle" size={14} color={colors.success} strokeWidth={2.4} />
                      <AppText variant="caption" color="success" style={styles.flexOne}>{modalNotice}</AppText>
                    </View>
                  ) : null}

                  {selectedRequest.status === 'QUOTED' && !isQuoteExpired ? (
                    <View style={styles.modalActions}>
                      <AppButton
                        label="Accept Quote"
                        variant="primary"
                        loading={submitting}
                        onPress={() => void handleAcceptQuote(selectedRequest.id)}
                      />
                      <AppButton
                        label="Decline"
                        variant="outline"
                        disabled={submitting}
                        onPress={() => void handleDeclineQuote(selectedRequest.id)}
                      />
                    </View>
                  ) : null}

                  {selectedRequest.status === 'ACCEPTED' ? (
                    <AppButton
                      label={activeCheckout ? 'Resume Payment' : 'Continue to Payment'}
                      variant="primary"
                      loading={submitting}
                      onPress={() =>
                        activeCheckout
                          ? (setSelectedRequestId(null), onOpenBooking(activeCheckout.id))
                          : void handleGroupCheckout(selectedRequest)
                      }
                    />
                  ) : null}

                  {selectedRequest.status === 'CONVERTED' && selectedRequest.convertedBookingId ? (
                    <AppButton
                      label="View Confirmed Booking"
                      variant="primary"
                      onPress={() => {
                        setSelectedRequestId(null);
                        onOpenBooking(selectedRequest.convertedBookingId!);
                      }}
                    />
                  ) : null}
                </ScrollView>
              </View>
            );
          })() : null}
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  content: { paddingBottom: 112 },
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
  heroStatValue: { color: '#FFFFFF' },
  heroStatLabel: { color: 'rgba(255,255,255,0.78)' },
  body: { paddingHorizontal: 18, paddingTop: 14, gap: 14 },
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
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentActive: { backgroundColor: colors.deepHarvestGreen },
  stepCard: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  stepHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepNum: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.deepHarvestGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  searchWrap: { position: 'relative', justifyContent: 'center' },
  searchIconLeft: { position: 'absolute', left: 12, zIndex: 1 },
  searchContainer: { gap: 0 },
  searchInput: {
    paddingLeft: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.warmAlabaster,
  },
  pillRow: { gap: 8, paddingVertical: 2 },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    minHeight: 36,
    paddingHorizontal: 13,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  iconPill: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  clearPill: {
    borderColor: colors.terracottaAccent,
    backgroundColor: colors.warmTerracottaTint,
  },
  pillActive: {
    backgroundColor: colors.deepHarvestGreen,
    borderColor: colors.deepHarvestGreen,
  },
  farmStripRow: { gap: 10, paddingVertical: 2 },
  groupFarmCard: {
    width: 220,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    padding: 6,
    gap: 6,
  },
  groupFarmCardSelected: {
    borderColor: colors.deepHarvestGreen,
    backgroundColor: colors.softSage,
  },
  farmImageWrap: { position: 'relative' },
  selectedOverlayBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.deepHarvestGreen,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  selectedOverlayText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },
  farmCardBody: { paddingHorizontal: 4, paddingBottom: 4, gap: 3 },
  partnerBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: radius.pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  slotList: { gap: 6 },
  slotRow: {
    minHeight: sizes.minTouchTarget,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.warmAlabaster,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  slotRowSelected: {
    backgroundColor: colors.deepHarvestGreen,
    borderColor: colors.deepHarvestGreen,
  },
  slotRowDisabled: { opacity: 0.5, backgroundColor: colors.disabledBg },
  selectedRangeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: colors.softSage,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(19, 56, 34, 0.16)',
  },
  clearDatesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  inlineWarnBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 12,
    padding: 10,
  },
  inlineErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inlineSuccessBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  requestsList: { gap: 12 },
  requestCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 15,
    gap: 8,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  statusPill: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  selfStart: { alignSelf: 'flex-start', marginTop: 4 },
  statusPillText: { fontSize: 11, fontWeight: '700' },
  requestMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pointsWalletCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.deepHarvestGreen,
    borderRadius: 22,
    padding: 18,
  },
  pointsWalletLabel: { color: '#A9D6B5', fontSize: 11, fontWeight: '700', letterSpacing: 0.8 },
  pointsWalletValue: { color: '#FFFFFF', fontSize: 30, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(12, 26, 17, 0.48)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: colors.warmAlabaster,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingHorizontal: 18,
    maxHeight: '82%',
    gap: 12,
  },
  modalGrabber: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.borderStrong,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.sandSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { maxHeight: 460 },
  modalBodyContent: { gap: 12, paddingBottom: spacing.md },
  detailBox: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 4,
  },
  quoteHighlightBox: {
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(212, 101, 47, 0.25)',
    padding: 14,
    gap: 3,
  },
  modalActions: { gap: 8 },
  flexOne: { flex: 1 },
});
