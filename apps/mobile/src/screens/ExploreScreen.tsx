import { SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FarmImage } from '../components/FarmImage';
import {
  DistrictPickerSheet,
  getCategoryIconName,
  getCoverMediaUrl,
  getPartnerBrandLabel,
} from '../components/home';
import {
  AppButton,
  AppIcon,
  AppText,
  EmptyState,
  ErrorState,
  LoadingView,
} from '../components/ui';
import {
  MobileCatalogueItem,
  MobileCursorPagination,
  MobileDistrictItem,
  MobileFarmCardItem,
  fetchMobileCatalogues,
  fetchMobileDistricts,
  fetchMobileFarmsPage,
  recordMobileFarmClick,
  recordMobileSearchImpressions,
  trackMobileEvent,
} from '../mobile-api';
import { colors, radius, shadows, spacing } from '../theme';

export interface ExploreInitialParams {
  districtId?: string;
  categoryCode?: string;
  activityId?: string;
  activityLabel?: string;
  search?: string;
  hasDining?: boolean;
  hasFarmStay?: boolean;
  groupVisitSuitable?: boolean;
  stayOrGroup?: boolean;
}

export interface ExploreScreenProps {
  locale: SupportedLocale;
  initialParams?: ExploreInitialParams;
  onOpenFarm: (slug: string) => void;
}

const PAGE_LIMIT = 10;

function CategoryPickerSheet({
  open,
  locale,
  categories,
  selectedCode,
  onSelect,
  onClose,
}: {
  open: boolean;
  locale: SupportedLocale;
  categories: MobileCatalogueItem[];
  selectedCode: string;
  onSelect: (code: string) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const progress = useRef(new Animated.Value(open ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: open ? 260 : 190,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [open, progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [420, 0] });

  return (
    <Modal
      visible={open}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={[StyleSheet.absoluteFill, sheetStyles.layer]}>
        <Animated.View style={[StyleSheet.absoluteFill, sheetStyles.scrim, { opacity: progress }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close category picker"
            onPress={onClose}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        <Animated.View
          style={[
            sheetStyles.sheet,
            { paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm, transform: [{ translateY }] },
          ]}
        >
        <View style={sheetStyles.grabber} />
        <View style={sheetStyles.headerRow}>
          <AppText variant="h2" color="deepHarvestGreen">
            {locale === 'ta' ? 'வகைகளைத் தேர்ந்தெடுக்கவும்' : 'Choose Farm Style'}
          </AppText>
          <Pressable
            onPress={onClose}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Close"
            style={sheetStyles.closeBtn}
          >
            <AppIcon name="x" size={18} color={colors.textPrimary} strokeWidth={2.2} />
          </Pressable>
        </View>
        <ScrollView style={sheetStyles.list} contentContainerStyle={sheetStyles.listContent}>
          <Pressable
            onPress={() => {
              onSelect('');
              onClose();
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: !selectedCode }}
            style={[sheetStyles.option, !selectedCode ? sheetStyles.optionActive : undefined]}
          >
            <View style={[sheetStyles.iconCircle, !selectedCode ? sheetStyles.iconCircleActive : undefined]}>
              <AppIcon
                name="compass"
                size={18}
                color={!selectedCode ? colors.textOnPrimary : colors.deepHarvestGreen}
                strokeWidth={2}
              />
            </View>
            <AppText variant="label" color="textPrimary" style={sheetStyles.flexOne}>
              All Styles
            </AppText>
            {!selectedCode ? (
              <AppIcon name="check-circle" size={20} color={colors.deepHarvestGreen} strokeWidth={2.2} />
            ) : null}
          </Pressable>

          {categories.map((cat) => {
            const active = selectedCode === cat.code;
            const catLabel = pickBilingualText({ en: cat.labelEn, ta: cat.labelTa }, locale);
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  onSelect(cat.code);
                  onClose();
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                style={[sheetStyles.option, active ? sheetStyles.optionActive : undefined]}
              >
                {cat.imageUrl ? (
                  <View
                    style={{
                      width: 56,
                      height: 42,
                      borderRadius: 10,
                      overflow: 'hidden',
                      borderWidth: 1,
                      borderColor: active ? colors.deepHarvestGreen : colors.sandSurface,
                      backgroundColor: colors.sandSurface,
                    }}
                  >
                    <FarmImage
                      url={cat.imageUrl}
                      fallbackTitle={catLabel}
                      aspectRatio={4 / 3}
                      borderRadius={9}
                      style={{ width: 56 }}
                    />
                  </View>
                ) : (
                  <View
                    style={{
                      width: 56,
                      height: 42,
                      borderRadius: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: active ? colors.deepHarvestGreen : colors.sandSurface,
                      borderWidth: 1,
                      borderColor: active ? colors.deepHarvestGreen : colors.sandSurface,
                    }}
                  >
                    <AppIcon
                      name={getCategoryIconName(cat.code)}
                      size={18}
                      color={active ? colors.textOnPrimary : colors.deepHarvestGreen}
                      strokeWidth={2}
                    />
                  </View>
                )}
                <AppText variant="label" color="textPrimary" style={sheetStyles.flexOne}>
                  {catLabel}
                </AppText>
                {active ? (
                  <AppIcon name="check-circle" size={20} color={colors.deepHarvestGreen} strokeWidth={2.2} />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

export function ExploreScreen({ locale, initialParams, onOpenFarm }: ExploreScreenProps) {
  const t = getTranslations(locale);
  const [searchInput, setSearchInput] = useState(initialParams?.search ?? '');
  const [debouncedSearch, setDebouncedSearch] = useState(initialParams?.search ?? '');
  const [districtId, setDistrictId] = useState(initialParams?.districtId ?? '');
  const [categoryCode, setCategoryCode] = useState(initialParams?.categoryCode ?? '');
  const [activityId, setActivityId] = useState(initialParams?.activityId ?? '');
  const [activityLabel, setActivityLabel] = useState(initialParams?.activityLabel ?? '');
  const [hasDining, setHasDining] = useState(initialParams?.hasDining ?? false);
  const [hasFarmStay, setHasFarmStay] = useState(initialParams?.hasFarmStay ?? false);
  const [groupVisitSuitable, setGroupVisitSuitable] = useState(
    initialParams?.groupVisitSuitable ?? false,
  );
  const [stayOrGroup, setStayOrGroup] = useState(initialParams?.stayOrGroup ?? false);

  const [districts, setDistricts] = useState<MobileDistrictItem[]>([]);
  const [categories, setCategories] = useState<MobileCatalogueItem[]>([]);
  const [farms, setFarms] = useState<MobileFarmCardItem[]>([]);
  const [pagination, setPagination] = useState<MobileCursorPagination>({
    nextCursor: null,
    prevCursor: null,
    hasNextPage: false,
    hasPrevPage: false,
  });

  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [districtSheetOpen, setDistrictSheetOpen] = useState(false);
  const [categorySheetOpen, setCategorySheetOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!initialParams) return;
    const nextSearch = initialParams.search ?? '';
    setSearchInput(nextSearch);
    setDebouncedSearch(nextSearch);
    setDistrictId(initialParams.districtId ?? '');
    setCategoryCode(initialParams.categoryCode ?? '');
    setActivityId(initialParams.activityId ?? '');
    setActivityLabel(initialParams.activityLabel ?? '');
    setHasDining(Boolean(initialParams.hasDining));
    setHasFarmStay(Boolean(initialParams.hasFarmStay));
    setGroupVisitSuitable(Boolean(initialParams.groupVisitSuitable));
    setStayOrGroup(Boolean(initialParams.stayOrGroup));
  }, [initialParams]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchMobileDistricts().catch(() => [] as MobileDistrictItem[]),
      fetchMobileCatalogues().catch(() => [] as MobileCatalogueItem[]),
    ]).then(([distRows, catRows]) => {
      if (!active) return;
      setDistricts(distRows);
      setCategories(catRows.filter((c) => c.category === 'FARM_CATEGORY'));
    });
    return () => {
      active = false;
    };
  }, []);

  const loadFarms = useCallback(
    async (opts?: { cursor?: string | null; append?: boolean; isRefresh?: boolean }) => {
      const append = Boolean(opts?.append);
      const isRefresh = Boolean(opts?.isRefresh);

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const seq = ++requestSeqRef.current;

      if (append) setLoadingMore(true);
      else if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const page = await fetchMobileFarmsPage(
          {
            search: debouncedSearch || undefined,
            districtId: districtId || undefined,
            categoryCode: categoryCode || undefined,
            activityId: activityId || undefined,
            hasDining: hasDining || undefined,
            hasFarmStay: stayOrGroup ? undefined : hasFarmStay || undefined,
            groupVisitSuitable: stayOrGroup ? undefined : groupVisitSuitable || undefined,
            cursor: append ? opts?.cursor : undefined,
            limit: stayOrGroup ? 50 : PAGE_LIMIT,
          },
          controller.signal,
        );

        if (seq !== requestSeqRef.current) return;
        const filteredItems = stayOrGroup
          ? page.items.filter((item) => item.hasFarmStay || item.groupVisitSuitable)
          : page.items;
        if (!append && filteredItems.length > 0) {
          recordMobileSearchImpressions({
            searchSessionId: `exp_${Date.now()}_${seq}`,
            districtId: districtId || undefined,
            items: filteredItems.slice(0, 20).map((item, idx) => ({
              farmId: item.id,
              campaignId: item.campaignId ?? null,
              placementType: item.isSponsored ? 'SPONSORED' : 'ORGANIC',
              position: item.searchPosition ?? idx + 1,
            })),
          });
        }
        setFarms((prev) => {
          if (!append) return filteredItems;
          const seen = new Set(prev.map((item) => item.id));
          return [...prev, ...filteredItems.filter((item) => !seen.has(item.id))];
        });
        setPagination(page.pagination);
      } catch (err) {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        setError(err instanceof Error ? err.message : 'Unable to load farms right now');
      } finally {
        if (seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
          setRefreshing(false);
        }
      }
    },
    [
      debouncedSearch,
      districtId,
      categoryCode,
      activityId,
      hasDining,
      hasFarmStay,
      groupVisitSuitable,
      stayOrGroup,
    ],
  );

  useEffect(() => {
    void loadFarms({ append: false });
    if (debouncedSearch) {
      trackMobileEvent({
        eventType: 'search',
        districtId: districtId || undefined,
        locale,
        searchQuery: debouncedSearch,
      });
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [loadFarms, debouncedSearch, districtId, locale]);

  const activeFilterCount =
    (districtId ? 1 : 0) +
    (categoryCode ? 1 : 0) +
    (activityId ? 1 : 0) +
    (hasDining ? 1 : 0) +
    (hasFarmStay ? 1 : 0) +
    (groupVisitSuitable ? 1 : 0) +
    (stayOrGroup ? 1 : 0);
  const hasActiveFilters = Boolean(searchInput.trim() || activeFilterCount > 0);

  function handleClearFilters() {
    setSearchInput('');
    setDebouncedSearch('');
    setDistrictId('');
    setCategoryCode('');
    setActivityId('');
    setActivityLabel('');
    setHasDining(false);
    setHasFarmStay(false);
    setGroupVisitSuitable(false);
    setStayOrGroup(false);
  }

  const featuredFarms = useMemo(
    () => (!hasActiveFilters ? farms.filter((f) => Boolean(getCoverMediaUrl(f))).slice(0, 4) : []),
    [farms, hasActiveFilters],
  );
  const selectedDistrict = districts.find((d) => d.id === districtId) ?? null;
  const selectedCategory = categories.find((c) => c.code === categoryCode) ?? null;
  const resultCount =
    typeof pagination.totalCount === 'number' ? pagination.totalCount : farms.length;

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadFarms({ isRefresh: true })}
            colors={[colors.deepHarvestGreen]}
          />
        }
      >
        {/* Modern Greeting Header */}
        <View style={styles.headerBlock}>
          <AppText variant="caption" color="terracottaAccent" style={styles.eyebrow}>
            {locale === 'ta' ? 'தமிழ்நாடு கிராமங்கள்' : 'EXPLORE TAMIL NADU'}
          </AppText>
          <AppText variant="h1" color="deepHarvestGreen" style={styles.greetingTitle}>
            {locale === 'ta' ? 'அடுத்த பயணம் எங்கே?' : 'Where to next?'}
          </AppText>
          <AppText variant="bodySmall" color="textSecondary">
            {locale === 'ta'
              ? 'அமைதியான பண்ணைகள், பாட்டி சமையல் மற்றும் அன்பான விருந்தோம்பல்.'
              : 'Handpicked village farms, home-cooked meals & peaceful stays.'}
          </AppText>
        </View>

        {/* Sleek Search Bar + Filter Button */}
        <View style={styles.searchRow}>
          <View style={[styles.searchBar, shadows.card]}>
            <AppIcon name="search" size={19} color={colors.deepHarvestGreen} strokeWidth={2.2} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder={
                locale === 'ta'
                  ? 'ஊர், மாவட்டம் அல்லது பண்ணையைத் தேடு...'
                  : 'Search village, district, or farm...'
              }
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="Search farms"
              style={[
                styles.searchInput,
                Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
              ]}
            />
            {searchInput.length > 0 ? (
              <Pressable onPress={() => setSearchInput('')} hitSlop={8} accessibilityLabel="Clear search">
                <AppIcon name="x" size={17} color={colors.textMuted} strokeWidth={2.2} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => setCategorySheetOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Open farm style filters"
            style={[styles.filterCircleBtn, shadows.card]}
          >
            <AppIcon name="sliders" size={19} color={colors.warmAlabaster} strokeWidth={2.2} />
            {activeFilterCount > 0 ? <View style={styles.filterBadgeDot} /> : null}
          </Pressable>
        </View>

        {/* Compact Horizontal Chips: District, Style & Moods */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsStrip}
        >
          {hasActiveFilters ? (
            <Pressable
              onPress={handleClearFilters}
              accessibilityRole="button"
              accessibilityLabel="Clear all filters"
              style={[
                styles.chipPill,
                {
                  borderColor: colors.terracottaAccent,
                  backgroundColor: colors.warmTerracottaTint,
                },
              ]}
            >
              <AppIcon name="x" size={13} color={colors.terracottaAccent} strokeWidth={2.4} />
              <AppText variant="caption" color="terracottaAccent">
                {locale === 'ta' ? 'அழி' : 'Clear filters'}
              </AppText>
            </Pressable>
          ) : null}
          {activityId ? (
            <Pressable
              onPress={() => {
                setActivityId('');
                setActivityLabel('');
              }}
              accessibilityRole="button"
              accessibilityLabel={`Remove activity filter ${activityLabel || 'Activity'}`}
              style={[styles.chipPill, styles.chipPillActive]}
            >
              <AppIcon name="leaf" size={13} color={colors.warmAlabaster} strokeWidth={2.3} />
              <AppText variant="caption" color="textOnPrimary">
                {activityLabel || (locale === 'ta' ? 'செயல்பாடு' : 'Activity')}
              </AppText>
              <AppIcon name="x" size={13} color={colors.warmAlabaster} strokeWidth={2.4} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setDistrictSheetOpen(true)}
            accessibilityRole="button"
            style={[styles.chipPill, districtId ? styles.chipPillActive : undefined]}
          >
            <AppIcon
              name="map-pin"
              size={14}
              color={districtId ? colors.warmAlabaster : colors.deepHarvestGreen}
              strokeWidth={2.2}
            />
            <AppText
              variant="caption"
              color={districtId ? 'textOnPrimary' : 'deepHarvestGreen'}
            >
              {selectedDistrict
                ? pickBilingualText(
                    { en: selectedDistrict.nameEn, ta: selectedDistrict.nameTa },
                    locale,
                  )
                : locale === 'ta'
                  ? 'மாவட்டம்'
                  : 'District'}
            </AppText>
            <AppIcon
              name="chevron-down"
              size={13}
              color={districtId ? colors.warmAlabaster : colors.textSecondary}
              strokeWidth={2.2}
            />
          </Pressable>

          <Pressable
            onPress={() => setCategorySheetOpen(true)}
            accessibilityRole="button"
            style={[styles.chipPill, categoryCode ? styles.chipPillActive : undefined]}
          >
            <AppIcon
              name="leaf"
              size={14}
              color={categoryCode ? colors.warmAlabaster : colors.deepHarvestGreen}
              strokeWidth={2.2}
            />
            <AppText
              variant="caption"
              color={categoryCode ? 'textOnPrimary' : 'deepHarvestGreen'}
            >
              {selectedCategory
                ? pickBilingualText(
                    { en: selectedCategory.labelEn, ta: selectedCategory.labelTa },
                    locale,
                  )
                : locale === 'ta'
                  ? 'வகை'
                  : 'Farm Style'}
            </AppText>
            <AppIcon
              name="chevron-down"
              size={13}
              color={categoryCode ? colors.warmAlabaster : colors.textSecondary}
              strokeWidth={2.2}
            />
          </Pressable>

          <Pressable
            onPress={() => setHasDining((v) => !v)}
            accessibilityRole="button"
            style={[styles.chipPill, hasDining ? styles.chipPillAccent : undefined]}
          >
            <AppIcon
              name="utensils"
              size={14}
              color={hasDining ? colors.warmAlabaster : colors.terracottaAccent}
              strokeWidth={2.1}
            />
            <AppText variant="caption" color={hasDining ? 'textOnPrimary' : 'textPrimary'}>
              {locale === 'ta' ? 'பாட்டி சமையல்' : 'Patti Samayal'}
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => setHasFarmStay((v) => !v)}
            accessibilityRole="button"
            style={[styles.chipPill, hasFarmStay ? styles.chipPillActive : undefined]}
          >
            <AppIcon
              name="home"
              size={14}
              color={hasFarmStay ? colors.warmAlabaster : colors.deepHarvestGreen}
              strokeWidth={2.1}
            />
            <AppText variant="caption" color={hasFarmStay ? 'textOnPrimary' : 'textPrimary'}>
              {locale === 'ta' ? 'தங்குமிடம்' : 'Weekend Stay'}
            </AppText>
          </Pressable>

          <Pressable
            onPress={() => setGroupVisitSuitable((v) => !v)}
            accessibilityRole="button"
            style={[styles.chipPill, groupVisitSuitable ? styles.chipPillActive : undefined]}
          >
            <AppIcon
              name="users"
              size={14}
              color={groupVisitSuitable ? colors.warmAlabaster : colors.deepHarvestGreen}
              strokeWidth={2.1}
            />
            <AppText variant="caption" color={groupVisitSuitable ? 'textOnPrimary' : 'textPrimary'}>
              {locale === 'ta' ? 'குழுப் பயணம்' : 'Group Outing'}
            </AppText>
          </Pressable>
        </ScrollView>

        {/* Featured Horizontal Photo Strip (when browsing freely) */}
        {!loading && featuredFarms.length >= 2 ? (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHead}>
              <AppText variant="h2" color="deepHarvestGreen">
                {locale === 'ta' ? 'சிறப்புப் பண்ணைகள்' : 'Handpicked for You'}
              </AppText>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.featuredStrip}
            >
              {featuredFarms.map((farm) => {
                const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const districtLabel = pickBilingualText(
                  { en: farm.district.nameEn, ta: farm.district.nameTa },
                  locale,
                );
                return (
                  <Pressable
                    key={farm.id}
                    onPress={() => onOpenFarm(farm.slug)}
                    accessibilityRole="button"
                    style={[styles.featuredCard, shadows.card]}
                  >
                    <View style={styles.featuredMediaWrap}>
                      <FarmImage
                        url={getCoverMediaUrl(farm)}
                        fallbackTitle={farmName}
                        height={146}
                        borderRadius={0}
                      />
                      <View style={styles.featuredBadge}>
                        <AppIcon name="shield-check" size={12} color={colors.deepHarvestGreen} strokeWidth={2.4} />
                        <AppText variant="caption" color="deepHarvestGreen">
                          Verified
                        </AppText>
                      </View>
                    </View>
                    <View style={styles.featuredBody}>
                      <AppText variant="label" color="deepHarvestGreen" numberOfLines={1}>
                        {farmName}
                      </AppText>
                      <AppText variant="caption" color="textMuted" numberOfLines={1}>
                        {districtLabel}
                      </AppText>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* All Farms Feed */}
        <View style={styles.resultsSection}>
          <View style={styles.resultsHeader}>
            <AppText variant="h2" color="deepHarvestGreen">
              {hasActiveFilters
                ? locale === 'ta'
                  ? 'தேடல் முடிவுகள்'
                  : 'Matching Farms'
                : locale === 'ta'
                  ? 'அனைத்துப் பண்ணைகள்'
                  : 'Explore All Farms'}
            </AppText>
            <View style={styles.resultsRight}>
              <AppText variant="caption" color="textMuted">
                {resultCount} {resultCount === 1 ? 'farm' : 'farms'}
              </AppText>
              {hasActiveFilters ? (
                <Pressable onPress={handleClearFilters} hitSlop={8}>
                  <AppText variant="caption" color="terracottaAccent">
                    Clear
                  </AppText>
                </Pressable>
              ) : null}
            </View>
          </View>

          {loading ? <LoadingView message="Finding peaceful farms for you..." /> : null}

          {!loading && error ? (
            <ErrorState message={error} onRetry={() => void loadFarms({ append: false })} />
          ) : null}

          {!loading && !error && farms.length === 0 ? (
            <EmptyState
              title={t.web.noFarmsFound}
              description="Try clearing a filter or exploring another Tamil Nadu district."
              actionLabel={hasActiveFilters ? 'Clear Filters' : undefined}
              onAction={hasActiveFilters ? handleClearFilters : undefined}
            />
          ) : null}

          {!loading && !error && farms.length > 0 ? (
            <View style={styles.list}>
              {farms.map((farm) => {
                const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const districtLabel = pickBilingualText(
                  { en: farm.district.nameEn, ta: farm.district.nameTa },
                  locale,
                );
                const partnerBrand = getPartnerBrandLabel(farm);
                const liked = likedIds.includes(farm.id);

                return (
                  <View key={farm.id} style={[styles.farmCard, shadows.card]}>
                    <Pressable
                      onPress={() => {
                        recordMobileFarmClick({
                          farmId: farm.id,
                          campaignId: farm.campaignId ?? null,
                          clickSource: farm.isSponsored ? 'SPONSORED_SEARCH' : 'ORGANIC_SEARCH',
                        });
                        onOpenFarm(farm.slug);
                      }}
                    >
                      <View style={styles.mediaWrap}>
                        <FarmImage
                          url={getCoverMediaUrl(farm)}
                          fallbackTitle={farmName}
                          aspectRatio={16 / 10}
                          borderRadius={0}
                        />
                        {farm.isSponsored ? (
                          <View style={styles.promotedBadge}>
                            <AppText variant="caption" color="textOnPrimary" style={styles.promotedBadgeText}>
                              {farm.sponsoredLabel ?? 'Promoted'}
                            </AppText>
                          </View>
                        ) : (
                          <View style={styles.verifiedBadge}>
                            <AppIcon
                              name="shield-check"
                              size={13}
                              color={colors.deepHarvestGreen}
                              strokeWidth={2.4}
                            />
                            <AppText variant="caption" color="deepHarvestGreen">
                              Verified
                            </AppText>
                          </View>
                        )}
                        {farm.hasDining || farm.hasFarmStay ? (
                          <View style={styles.photoMoodPill}>
                            <AppIcon
                              name={farm.hasDining ? 'utensils' : 'home'}
                              size={12}
                              color="#FFFFFF"
                              strokeWidth={2.2}
                            />
                            <AppText variant="caption" color="textOnPrimary">
                              {farm.hasDining ? 'Patti Samayal' : 'Farm Stay'}
                            </AppText>
                          </View>
                        ) : null}
                      </View>

                      <View style={styles.cardBody}>
                        <View style={styles.cardTitleRow}>
                          <AppText variant="h3" color="deepHarvestGreen" numberOfLines={1} style={styles.flexOne}>
                            {farmName}
                          </AppText>
                          {partnerBrand ? (
                            <View style={styles.partnerPill}>
                              <AppText variant="caption" color="terracottaAccent">
                                {partnerBrand}
                              </AppText>
                            </View>
                          ) : null}
                        </View>

                        <View style={styles.inlineRow}>
                          <AppIcon name="map-pin" size={14} color={colors.terracottaAccent} strokeWidth={2.1} />
                          <AppText variant="bodySmall" color="textSecondary" numberOfLines={1}>
                            {farm.city ? `${farm.city}, ` : ''}
                            {districtLabel}
                          </AppText>
                        </View>

                        <View style={styles.cardFooter}>
                          <View style={styles.metaChips}>
                            {farm.hasFarmStay ? (
                              <View style={styles.metaChip}>
                                <AppIcon name="home" size={12} color={colors.deepHarvestGreen} strokeWidth={2.1} />
                                <AppText variant="caption" color="deepHarvestGreen">
                                  Stay
                                </AppText>
                              </View>
                            ) : null}
                            {farm.groupVisitSuitable ? (
                              <View style={styles.metaChip}>
                                <AppIcon name="users" size={12} color={colors.deepHarvestGreen} strokeWidth={2.1} />
                                <AppText variant="caption" color="deepHarvestGreen">
                                  Groups
                                </AppText>
                              </View>
                            ) : null}
                            {farm.approvedCapacity !== null ? (
                              <View style={styles.metaChip}>
                                <AppText variant="caption" color="textSecondary">
                                  Up to {farm.approvedCapacity}
                                </AppText>
                              </View>
                            ) : null}
                          </View>

                          <View style={styles.visitFarmBtn}>
                            <AppText variant="caption" color="textOnPrimary">
                              {locale === 'ta' ? 'பார்வையிட' : 'Visit Farm'}
                            </AppText>
                            <AppIcon name="arrow-right" size={13} color="#FFFFFF" strokeWidth={2.4} />
                          </View>
                        </View>
                      </View>
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        setLikedIds((prev) =>
                          prev.includes(farm.id)
                            ? prev.filter((id) => id !== farm.id)
                            : [...prev, farm.id],
                        )
                      }
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={liked ? `Unsave ${farmName}` : `Save ${farmName}`}
                      style={styles.heartBtn}
                    >
                      <AppIcon
                        name="heart"
                        size={18}
                        color={liked ? colors.terracottaAccent : '#FFFFFF'}
                        strokeWidth={liked ? 2.6 : 2.2}
                      />
                    </Pressable>
                  </View>
                );
              })}

              {pagination.hasNextPage && pagination.nextCursor ? (
                <AppButton
                  label={loadingMore ? 'Loading more...' : 'Show More Farms'}
                  variant="outline"
                  loading={loadingMore}
                  onPress={() =>
                    void loadFarms({ cursor: pagination.nextCursor, append: true })
                  }
                />
              ) : null}
            </View>
          ) : null}
        </View>
      </ScrollView>

      <DistrictPickerSheet
        open={districtSheetOpen}
        locale={locale}
        districts={districts}
        selectedDistrictId={districtId}
        onSelect={(id) => {
          setDistrictId(id);
          setDistrictSheetOpen(false);
        }}
        onClose={() => setDistrictSheetOpen(false)}
      />

      <CategoryPickerSheet
        open={categorySheetOpen}
        locale={locale}
        categories={categories}
        selectedCode={categoryCode}
        onSelect={(code) => setCategoryCode(code)}
        onClose={() => setCategorySheetOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.warmAlabaster },
  content: { paddingBottom: 108, gap: 16 },
  headerBlock: { paddingHorizontal: 18, paddingTop: 14, gap: 4 },
  eyebrow: { fontWeight: '800', letterSpacing: 1 },
  greetingTitle: { fontSize: 30, lineHeight: 35 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 18,
  },
  searchBar: {
    flex: 1,
    height: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: colors.textPrimary,
    paddingVertical: 0,
  },
  filterCircleBtn: {
    width: 50,
    height: 50,
    borderRadius: radius.pill,
    backgroundColor: colors.deepHarvestGreen,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterBadgeDot: {
    position: 'absolute',
    top: 10,
    right: 10,
    width: 9,
    height: 9,
    borderRadius: radius.pill,
    backgroundColor: colors.terracottaAccent,
    borderWidth: 1.5,
    borderColor: colors.deepHarvestGreen,
  },
  chipsStrip: { paddingHorizontal: 18, gap: 8 },
  chipPill: {
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipPillActive: {
    backgroundColor: colors.deepHarvestGreen,
    borderColor: colors.deepHarvestGreen,
  },
  chipPillAccent: {
    backgroundColor: colors.terracottaAccent,
    borderColor: colors.terracottaAccent,
  },
  sectionBlock: { gap: 10, marginBottom: 8 },
  sectionHead: { paddingHorizontal: 18 },
  featuredStrip: { paddingHorizontal: 18, paddingTop: 4, paddingBottom: 10, gap: 12 },
  featuredCard: {
    width: 224,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  featuredMediaWrap: { position: 'relative' },
  featuredBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(250,249,246,0.94)',
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  featuredBody: { paddingHorizontal: 12, paddingVertical: 10, gap: 2 },
  resultsSection: { paddingHorizontal: 18, gap: 12 },
  resultsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resultsRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  list: { gap: 18 },
  farmCard: {
    borderRadius: 24,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    position: 'relative',
  },
  mediaWrap: { position: 'relative' },
  verifiedBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(250,249,246,0.94)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  promotedBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.deepHarvestGreen,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  promotedBadgeText: {
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  photoMoodPill: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(19, 56, 34, 0.78)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  heartBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(19, 56, 34, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: { padding: 15, gap: 7 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  partnerPill: {
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 4,
  },
  metaChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, flex: 1 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.sandSurface,
    borderRadius: radius.pill,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  visitFarmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.deepHarvestGreen,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  flexOne: { flex: 1 },
});

const sheetStyles = StyleSheet.create({
  layer: { zIndex: 40, justifyContent: 'flex-end' },
  scrim: { backgroundColor: 'rgba(12, 26, 17, 0.42)' },
  sheet: {
    backgroundColor: colors.warmAlabaster,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 10,
    paddingHorizontal: 18,
    maxHeight: '72%',
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.borderStrong,
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.sandSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: { maxHeight: 360 },
  listContent: { gap: 8, paddingBottom: 12 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  optionActive: {
    borderColor: colors.deepHarvestGreen,
    backgroundColor: colors.softSage,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.sandSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircleActive: { backgroundColor: colors.deepHarvestGreen },
  flexOne: { flex: 1 },
});
