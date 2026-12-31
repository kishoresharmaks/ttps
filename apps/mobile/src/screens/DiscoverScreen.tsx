import {
  FARM_EVENT_CATEGORY_LABELS,
  FarmEventDto,
  SupportedLocale,
  pickBilingualText,
} from '@ttps/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Keyboard,
  LayoutAnimation,
  Linking,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  UIManager,
  useWindowDimensions,
  View,
} from 'react-native';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

const PILL_SPRING_LAYOUT = {
  duration: 240,
  create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  update: { type: LayoutAnimation.Types.spring, springDamping: 0.86 },
  delete: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
};
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FarmImage } from '../components/FarmImage';
import {
  ActivitiesDirectoryModal,
  ActivityCard,
  DistrictPickerSheet,
  EventsDirectoryModal,
  type EventsDirectoryFilter,
  getCoverMediaUrl,
} from '../components/home';
import {
  AppIcon,
  EmptyState,
  ErrorState,
  LoadingView,
} from '../components/ui';
import {
  MobileCatalogueItem,
  MobileDistrictItem,
  MobileFarmCardItem,
  buildPhoneCallUrl,
  buildWhatsAppUrl,
  fetchMobileCatalogues,
  fetchMobileDistricts,
  fetchMobileFarmsPage,
  fetchMobilePublicEvents,
  resolveMobileMediaUrl,
} from '../mobile-api';
import type { ExploreInitialParams } from './ExploreScreen';

export interface DiscoverScreenProps {
  locale: SupportedLocale;
  onChangeLocale: (next: SupportedLocale) => void;
  onOpenFarm: (slug: string) => void;
  onOpenExplore: (params?: ExploreInitialParams) => void;
  onOpenBookings: () => void;
  onOpenGroupsRewards?: () => void;
}

const FOREST_GREEN = '#244B35';
const FOREST_SOFT = '#EBF2ED';
const CANVAS_WHITE = '#FFFFFF';
const TEXT_PRIMARY = '#18241C';
const TEXT_SECONDARY = '#647068';
const HAIRLINE = '#ECEAE4';

function SpringPressable({
  children,
  onPress,
  style,
  accessibilityRole,
  accessibilityLabel,
  accessibilityState,
}: {
  children: React.ReactNode;
  onPress: () => void;
  style?: object | Array<object | undefined>;
  accessibilityRole?: 'button' | 'tab';
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const onPressIn = () => {
    Animated.spring(scale, {
      toValue: 0.96,
      speed: 42,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  };

  const onPressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      damping: 24,
      stiffness: 320,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={accessibilityState}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

function AirbnbSectionHeader({
  title,
  subtitle,
  onSeeAll,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  onSeeAll: () => void;
  accessibilityLabel: string;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View style={styles.sectionTitleWrap}>
        <Text style={styles.sectionTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text style={styles.sectionSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <SpringPressable
        onPress={onSeeAll}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={styles.arrowCircle}
      >
        <AppIcon name="arrow-right" size={16} color={TEXT_PRIMARY} strokeWidth={2.3} />
      </SpringPressable>
    </View>
  );
}

function EventCarouselRow({
  events,
  locale,
  badgePrefix,
  onPressEvent,
}: {
  events: FarmEventDto[];
  locale: SupportedLocale;
  badgePrefix?: string;
  onPressEvent: (ev: FarmEventDto) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      snapToInterval={232}
      snapToAlignment="start"
      contentContainerStyle={styles.horizontalList}
    >
      {events.map((ev) => {
        const evTitle = pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale);
        const farmLabel = pickBilingualText({ en: ev.farmName, ta: ev.farmNameTa }, locale);
        const districtLabel = pickBilingualText(
          { en: ev.districtNameEn, ta: ev.districtNameTa },
          locale,
        );
        const imgUrl = ev.imageUrl ? resolveMobileMediaUrl(ev.imageUrl) : null;
        const feeText =
          ev.entryFeePaise === null
            ? locale === 'ta'
              ? 'உறுதிப்படுத்தவும்'
              : 'Confirm with host'
            : ev.entryFeePaise === 0
              ? locale === 'ta'
                ? 'இலவசம்'
                : 'Free entry'
              : `₹${Math.round(ev.entryFeePaise / 100)} / guest`;

        return (
          <SpringPressable
            key={ev.id}
            onPress={() => onPressEvent(ev)}
            accessibilityRole="button"
            accessibilityLabel={evTitle}
            style={styles.heroCard}
          >
            <View style={styles.eventImageWrap}>
              <FarmImage
                url={imgUrl}
                fallbackTitle={evTitle}
                height={156}
                borderRadius={20}
                style={styles.fillCard}
              />
              <View style={styles.floatingWhitePill}>
                <Text style={styles.floatingPillText}>
                  {badgePrefix ? `${badgePrefix} · ` : ''}
                  {ev.eventDate.slice(5)}
                </Text>
              </View>
            </View>
            <View style={styles.cardMeta}>
              <Text style={styles.cardTitle} numberOfLines={1}>
                {evTitle}
              </Text>
              <Text style={styles.cardSub} numberOfLines={1}>
                {farmLabel} · {districtLabel}
              </Text>
              <Text style={styles.cardPrice}>{feeText}</Text>
            </View>
          </SpringPressable>
        );
      })}
    </ScrollView>
  );
}

export function DiscoverScreen({
  locale,
  onChangeLocale,
  onOpenFarm,
  onOpenExplore,
}: DiscoverScreenProps) {
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const activityCardWidth = Math.max(136, Math.floor((screenWidth - 40 - 12) / 2));
  const [districts, setDistricts] = useState<MobileDistrictItem[]>([]);
  const [allFarms, setAllFarms] = useState<MobileFarmCardItem[]>([]);
  const [farms, setFarms] = useState<MobileFarmCardItem[]>([]);
  const [events, setEvents] = useState<FarmEventDto[]>([]);
  const [activityTags, setActivityTags] = useState<MobileCatalogueItem[]>([]);
  const [farmCategories, setFarmCategories] = useState<MobileCatalogueItem[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<FarmEventDto | null>(null);
  const [selectedDistrictId, setSelectedDistrictId] = useState<string | null>(null);
  const [selectedCategoryCode, setSelectedCategoryCode] = useState<string | null>(null);
  const [filterFarmStay, setFilterFarmStay] = useState(false);
  const [filterDining, setFilterDining] = useState(false);
  const [filterGroupVisit, setFilterGroupVisit] = useState(false);
  const [sortTopRated, setSortTopRated] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [districtSheetOpen, setDistrictSheetOpen] = useState(false);
  const [eventsDirOpen, setEventsDirOpen] = useState(false);
  const [eventsDirFilter, setEventsDirFilter] = useState<EventsDirectoryFilter>('ALL');
  const [activitiesDirOpen, setActivitiesDirOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedDistrict = useMemo(
    () => districts.find((d) => d.id === selectedDistrictId) ?? null,
    [districts, selectedDistrictId],
  );

  const districtStats = useMemo(() => {
    const map = new Map<string, { count: number; coverUrl: string | null }>();
    for (const farm of allFarms) {
      const current = map.get(farm.district.id);
      const cover = getCoverMediaUrl(farm);
      map.set(farm.district.id, {
        count: (current?.count ?? 0) + 1,
        coverUrl: current?.coverUrl ?? cover,
      });
    }
    return map;
  }, [allFarms]);

  const farmEvents = useMemo(
    () => events.filter((e) => e.category !== 'WORKSHOP'),
    [events],
  );
  // Top Rated Farms: auto-filtered by selectedDistrictId, ranked by avg rating then reviewCount.
  // If fewer than 3 rated farms exist in the selected district, supplement up to 3 with verified farms.
  const topRatedFarms = useMemo(() => {
    const sorted = [...farms].sort((a, b) => {
      const ra = a.averageRating ?? -1;
      const rb = b.averageRating ?? -1;
      if (rb !== ra) return rb - ra;
      return (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
    });
    const rated = sorted.filter((f) => (f.reviewCount ?? 0) > 0 && f.averageRating !== null);
    if (rated.length >= 3) return rated.slice(0, 8);
    const seen = new Set(rated.map((f) => f.id));
    const supplement = sorted.filter((f) => !seen.has(f.id)).slice(0, 3 - rated.length);
    return [...rated, ...supplement];
  }, [farms]);

  const hasAnyFilter = Boolean(
    selectedDistrictId ||
      selectedCategoryCode ||
      filterFarmStay ||
      filterDining ||
      filterGroupVisit ||
      sortTopRated,
  );

  const clearAllFilters = () => {
    LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
    setSelectedDistrictId(null);
    setSelectedCategoryCode(null);
    setFilterFarmStay(false);
    setFilterDining(false);
    setFilterGroupVisit(false);
    setSortTopRated(false);
  };

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      const hasApiFilter = Boolean(
        selectedDistrictId ||
          selectedCategoryCode ||
          filterFarmStay ||
          filterDining ||
          filterGroupVisit ||
          sortTopRated,
      );
      try {
        const [districtList, unfilteredFarms, filteredFarms, eventList, catalogueList] =
          await Promise.all([
            fetchMobileDistricts(),
            fetchMobileFarmsPage({ limit: 50 }),
            hasApiFilter
              ? fetchMobileFarmsPage({
                  limit: 50,
                  ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
                  ...(selectedCategoryCode ? { categoryCode: selectedCategoryCode } : {}),
                  ...(filterFarmStay ? { hasFarmStay: true } : {}),
                  ...(filterDining ? { hasDining: true } : {}),
                  ...(filterGroupVisit ? { groupVisitSuitable: true } : {}),
                  ...(sortTopRated ? { sort: 'top_rated' } : {}),
                })
              : Promise.resolve(null),
            fetchMobilePublicEvents({
              limit: 40,
              ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
            }),
            fetchMobileCatalogues(
              selectedDistrictId ? { districtId: selectedDistrictId } : undefined,
            ).catch(() => [] as MobileCatalogueItem[]),
          ]);
        setDistricts(districtList);
        setAllFarms(unfilteredFarms.items);
        setFarms(filteredFarms ? filteredFarms.items : unfilteredFarms.items);
        setEvents(eventList);
        setActivityTags(catalogueList.filter((c) => c.category === 'ACTIVITY_TAG'));
        setFarmCategories(catalogueList.filter((c) => c.category === 'FARM_CATEGORY'));
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load verified farms.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      filterDining,
      filterFarmStay,
      filterGroupVisit,
      selectedCategoryCode,
      selectedDistrictId,
      sortTopRated,
    ],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const openEventsDirectory = (filter: EventsDirectoryFilter) => {
    setEventsDirFilter(filter);
    setEventsDirOpen(true);
  };

  const handleToggleSearch = (open: boolean) => {
    LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
    setSearchOpen(open);
    if (!open) {
      Keyboard.dismiss();
    }
  };

  const handleSearchSubmit = () => {
    const trimmed = searchText.trim();
    LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
    setSearchOpen(false);
    Keyboard.dismiss();
    onOpenExplore({
      ...(trimmed ? { search: trimmed } : {}),
      ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
    });
  };

  const homeActivities = useMemo(() => {
    return [...activityTags]
      .filter((a) => (typeof a.verifiedFarmCount === 'number' ? a.verifiedFarmCount > 0 : true))
      .sort((a, b) => {
        const diff = (b.verifiedFarmCount ?? 0) - (a.verifiedFarmCount ?? 0);
        if (diff !== 0) return diff;
        return a.sortOrder - b.sortOrder;
      })
      .slice(0, 6);
  }, [activityTags]);

  const handleOpenActivity = useCallback(
    (act: MobileCatalogueItem) => {
      const actLabel = pickBilingualText({ en: act.labelEn, ta: act.labelTa }, locale);
      onOpenExplore({
        activityId: act.id,
        activityLabel: actLabel,
        ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
        ...(selectedCategoryCode ? { categoryCode: selectedCategoryCode } : {}),
        ...(filterFarmStay ? { hasFarmStay: true } : {}),
        ...(filterDining ? { hasDining: true } : {}),
        ...(filterGroupVisit ? { groupVisitSuitable: true } : {}),
      });
    },
    [
      filterDining,
      filterFarmStay,
      filterGroupVisit,
      locale,
      onOpenExplore,
      selectedCategoryCode,
      selectedDistrictId,
    ],
  );

  const activeDistrictName = selectedDistrict
    ? pickBilingualText({ en: selectedDistrict.nameEn, ta: selectedDistrict.nameTa }, locale)
    : null;

  return (
    <View style={styles.screen}>
      {/* Clean Airbnb-inspired single morphing search pill header */}
      <View style={styles.topHeader}>
        <View style={[styles.searchPill, searchOpen ? styles.searchPillExpanded : undefined]}>
          {!searchOpen ? (
            <>
              <Pressable
                onPress={() => handleToggleSearch(true)}
                accessibilityRole="button"
                accessibilityLabel="Start your search"
                style={styles.searchPillMain}
              >
                <AppIcon name="search" size={18} color={FOREST_GREEN} strokeWidth={2.4} />
                <View style={styles.searchPillTextWrap}>
                  <Text style={styles.searchPillTitle} numberOfLines={1}>
                    {searchText.trim()
                      ? searchText.trim()
                      : locale === 'ta'
                        ? 'தேடலைத் தொடங்கவும்'
                        : 'Start your search'}
                  </Text>
                  <Text style={styles.searchPillSub} numberOfLines={1}>
                    {activeDistrictName
                      ? `${activeDistrictName} · ${locale === 'ta' ? 'மாவட்டம் மாற்றவும்' : 'Change district'}`
                      : locale === 'ta'
                        ? 'அனைத்து மாவட்டங்கள் · பண்ணை · உணவு'
                        : 'All districts · Farms · Stays · Events'}
                  </Text>
                </View>
              </Pressable>

              <Pressable
                onPress={() => onChangeLocale(locale === 'en' ? 'ta' : 'en')}
                accessibilityRole="button"
                accessibilityLabel="Switch language"
                style={styles.langPillBtn}
              >
                <Text style={styles.langPillText}>{locale === 'en' ? 'த' : 'EN'}</Text>
              </Pressable>
            </>
          ) : (
            <View style={styles.searchExpandedInside}>
              <AppIcon name="search" size={17} color={FOREST_GREEN} strokeWidth={2.4} />
              <TextInput
                value={searchText}
                onChangeText={setSearchText}
                onSubmitEditing={handleSearchSubmit}
                returnKeyType="search"
                autoFocus
                placeholder={
                  locale === 'ta' ? 'பண்ணை, கிராமம், உணவு…' : 'Search farms, villages, food…'
                }
                placeholderTextColor={TEXT_SECONDARY}
                style={styles.inlineInput}
                accessibilityLabel="Search farms, villages, or food"
              />
              <SpringPressable
                onPress={() => setDistrictSheetOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Filter by district"
                style={styles.districtChipInside}
              >
                <AppIcon name="map-pin" size={13} color={FOREST_GREEN} strokeWidth={2.4} />
                <Text style={styles.districtChipInsideText} numberOfLines={1}>
                  {activeDistrictName ?? (locale === 'ta' ? 'மாவட்டம்' : 'District')}
                </Text>
              </SpringPressable>
              <Pressable
                onPress={() => {
                  if (searchText.length > 0) {
                    setSearchText('');
                  } else {
                    handleToggleSearch(false);
                  }
                }}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={searchText.length > 0 ? 'Clear search' : 'Close search'}
                style={styles.closeSearchBtn}
              >
                <AppIcon name="x" size={15} color={TEXT_PRIMARY} strokeWidth={2.4} />
              </Pressable>
            </View>
          )}
        </View>

        {/* Real-time dynamic filter chips (live API-backed) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <SpringPressable
            onPress={clearAllFilters}
            accessibilityRole="button"
            accessibilityState={{ selected: !hasAnyFilter }}
            style={[styles.chip, !hasAnyFilter ? styles.chipActive : styles.chipInactive]}
          >
            <AppIcon
              name="grid"
              size={14}
              color={!hasAnyFilter ? '#FFFFFF' : FOREST_GREEN}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.chipLabel,
                !hasAnyFilter ? styles.chipLabelActive : styles.chipLabelInactive,
              ]}
            >
              {locale === 'ta' ? 'அனைத்தும்' : 'All'}
            </Text>
          </SpringPressable>

          {activeDistrictName ? (
            <SpringPressable
              onPress={() => {
                LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
                setSelectedDistrictId(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Clear district filter ${activeDistrictName}`}
              style={[styles.chip, styles.chipActive]}
            >
              <AppIcon name="map-pin" size={13} color="#FFFFFF" strokeWidth={2.3} />
              <Text style={[styles.chipLabel, styles.chipLabelActive]}>
                {activeDistrictName}
              </Text>
              <AppIcon name="x" size={13} color="#FFFFFF" strokeWidth={2.4} />
            </SpringPressable>
          ) : null}

          <SpringPressable
            onPress={() => {
              LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
              setSortTopRated((v) => !v);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: sortTopRated }}
            style={[styles.chip, sortTopRated ? styles.chipActive : styles.chipInactive]}
          >
            <AppIcon
              name="star"
              size={14}
              color={sortTopRated ? '#FFFFFF' : '#C27803'}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.chipLabel,
                sortTopRated ? styles.chipLabelActive : styles.chipLabelInactive,
              ]}
            >
              {locale === 'ta' ? 'சிறந்தவை' : 'Top Rated'}
            </Text>
          </SpringPressable>

          <SpringPressable
            onPress={() => {
              LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
              setFilterFarmStay((v) => !v);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: filterFarmStay }}
            style={[styles.chip, filterFarmStay ? styles.chipActive : styles.chipInactive]}
          >
            <AppIcon
              name="home"
              size={14}
              color={filterFarmStay ? '#FFFFFF' : '#C2591E'}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.chipLabel,
                filterFarmStay ? styles.chipLabelActive : styles.chipLabelInactive,
              ]}
            >
              {locale === 'ta' ? 'தங்குமிடம்' : 'Farm Stay'}
            </Text>
          </SpringPressable>

          <SpringPressable
            onPress={() => {
              LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
              setFilterDining((v) => !v);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: filterDining }}
            style={[styles.chip, filterDining ? styles.chipActive : styles.chipInactive]}
          >
            <AppIcon
              name="utensils"
              size={14}
              color={filterDining ? '#FFFFFF' : '#79543B'}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.chipLabel,
                filterDining ? styles.chipLabelActive : styles.chipLabelInactive,
              ]}
            >
              {locale === 'ta' ? 'உணவு' : 'Dining'}
            </Text>
          </SpringPressable>

          <SpringPressable
            onPress={() => {
              LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
              setFilterGroupVisit((v) => !v);
            }}
            accessibilityRole="button"
            accessibilityState={{ selected: filterGroupVisit }}
            style={[styles.chip, filterGroupVisit ? styles.chipActive : styles.chipInactive]}
          >
            <AppIcon
              name="users"
              size={14}
              color={filterGroupVisit ? '#FFFFFF' : FOREST_GREEN}
              strokeWidth={2.2}
            />
            <Text
              style={[
                styles.chipLabel,
                filterGroupVisit ? styles.chipLabelActive : styles.chipLabelInactive,
              ]}
            >
              {locale === 'ta' ? 'குழுப் பயணம்' : 'Group Visits'}
            </Text>
          </SpringPressable>

          {farmCategories.map((cat) => {
            const active = selectedCategoryCode === cat.code;
            const catLabel = pickBilingualText({ en: cat.labelEn, ta: cat.labelTa }, locale);
            return (
              <SpringPressable
                key={cat.id}
                onPress={() => {
                  LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
                  setSelectedCategoryCode((prev) => (prev === cat.code ? null : cat.code));
                }}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active ? styles.chipActive : styles.chipInactive]}
              >
                <AppIcon
                  name="leaf"
                  size={14}
                  color={active ? '#FFFFFF' : FOREST_GREEN}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.chipLabel,
                    active ? styles.chipLabelActive : styles.chipLabelInactive,
                  ]}
                >
                  {catLabel}
                </Text>
              </SpringPressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadData(true)}
            tintColor={FOREST_GREEN}
          />
        }
      >
        {/* 3. Explore by District */}
        {districts.length > 0 ? (
          <View style={styles.sectionBlock}>
            <AirbnbSectionHeader
              title={locale === 'ta' ? 'மாவட்டம் வாரியாக' : 'Explore by district'}
              onSeeAll={() => setDistrictSheetOpen(true)}
              accessibilityLabel="Choose district"
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={128}
              snapToAlignment="start"
              contentContainerStyle={styles.horizontalList}
            >
              {districts.map((dist) => {
                const stat = districtStats.get(dist.id);
                const selected = selectedDistrictId === dist.id;
                const distName = pickBilingualText(
                  { en: dist.nameEn, ta: dist.nameTa },
                  locale,
                );
                return (
                  <SpringPressable
                    key={dist.id}
                    onPress={() =>
                      setSelectedDistrictId((prev) => (prev === dist.id ? null : dist.id))
                    }
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${distName}, ${stat?.count ?? 0} farms`}
                    style={styles.compactCard}
                  >
                    <View
                      style={[
                        styles.compactImageFrame,
                        selected ? styles.compactImageSelected : undefined,
                      ]}
                    >
                      <FarmImage
                        url={stat?.coverUrl ?? null}
                        fallbackTitle={distName}
                        height={114}
                        borderRadius={16}
                        style={styles.fillCard}
                      />
                    </View>
                    <Text
                      style={[
                        styles.compactTitle,
                        selected ? styles.compactTitleSelected : undefined,
                      ]}
                      numberOfLines={1}
                    >
                      {distName}
                    </Text>
                    <Text style={styles.compactMeta} numberOfLines={1}>
                      {stat?.count ?? 0}{' '}
                      {locale === 'ta' ? 'பண்ணைகள்' : stat?.count === 1 ? 'farm' : 'farms'}
                    </Text>
                  </SpringPressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* 4. Top Rated Farms (auto-filtered by selected district) */}
        {loading ? (
          <View style={styles.statePad}>
            <LoadingView message="Loading verified farms..." />
          </View>
        ) : errorMsg ? (
          <View style={styles.statePad}>
            <ErrorState message={errorMsg} onRetry={() => void loadData(false)} />
          </View>
        ) : topRatedFarms.length > 0 ? (
          <View style={styles.sectionBlock}>
            <AirbnbSectionHeader
              title={
                activeDistrictName
                  ? locale === 'ta'
                    ? `${activeDistrictName} — சிறந்த மதிப்பீடு`
                    : `Top rated in ${activeDistrictName}`
                  : locale === 'ta'
                    ? 'சிறந்த மதிப்பீடு பெற்ற பண்ணைகள்'
                    : 'Top rated farms'
              }
              onSeeAll={() =>
                onOpenExplore({
                  ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
                  ...(selectedCategoryCode ? { categoryCode: selectedCategoryCode } : {}),
                  ...(filterFarmStay ? { hasFarmStay: true } : {}),
                  ...(filterDining ? { hasDining: true } : {}),
                  ...(filterGroupVisit ? { groupVisitSuitable: true } : {}),
                })
              }
              accessibilityLabel="See all top rated farms"
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              contentContainerStyle={styles.horizontalList}
            >
              {topRatedFarms.map((farm) => {
                const name = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const distLabel = pickBilingualText(
                  { en: farm.district.nameEn, ta: farm.district.nameTa },
                  locale,
                );
                const cover = getCoverMediaUrl(farm);
                const hasRating =
                  typeof farm.averageRating === 'number' && (farm.reviewCount ?? 0) > 0;
                return (
                  <SpringPressable
                    key={farm.id}
                    onPress={() => onOpenFarm(farm.slug)}
                    accessibilityRole="button"
                    accessibilityLabel={`${name}${hasRating ? `, rated ${farm.averageRating}` : ''}`}
                    style={{ width: 208, marginRight: 12 }}
                  >
                    <View
                      style={{
                        width: 208,
                        aspectRatio: 4 / 3,
                        borderRadius: 16,
                        overflow: 'hidden',
                        borderWidth: 1,
                        borderColor: HAIRLINE,
                        backgroundColor: FOREST_SOFT,
                      }}
                    >
                      <FarmImage
                        url={cover}
                        fallbackTitle={name}
                        aspectRatio={4 / 3}
                        borderRadius={15}
                        style={{ width: 208 }}
                      />
                    </View>
                    <View
                      style={{
                        marginTop: 8,
                        flexDirection: 'row',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 6,
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          flex: 1,
                          fontSize: 14,
                          fontWeight: '700',
                          color: TEXT_PRIMARY,
                        }}
                      >
                        {name}
                      </Text>
                      {hasRating ? (
                        <Text style={{ fontSize: 12, fontWeight: '700', color: FOREST_GREEN }}>
                          ★ {farm.averageRating!.toFixed(1)} ({farm.reviewCount})
                        </Text>
                      ) : (
                        <Text style={{ fontSize: 11, fontWeight: '600', color: TEXT_SECONDARY }}>
                          New
                        </Text>
                      )}
                    </View>
                    <Text
                      numberOfLines={1}
                      style={{ fontSize: 12, color: TEXT_SECONDARY, marginTop: 1 }}
                    >
                      {distLabel}
                    </Text>
                  </SpringPressable>
                );
              })}
            </ScrollView>
          </View>
        ) : (
          <View style={styles.statePad}>
            <EmptyState
              title="No verified farms found here"
              description="Try another district or clear filters."
              actionLabel="Reset Filters"
              onAction={clearAllFilters}
            />
          </View>
        )}

        {/* 5. Events */}
        <View style={styles.sectionBlock}>
            <AirbnbSectionHeader
              title={locale === 'ta' ? 'வரவிருக்கும் பண்ணை நிகழ்வுகள்' : 'Events'}
              subtitle={
                locale === 'ta'
                  ? 'திருவிழாக்கள், விளையாட்டுகள் & விருந்துகள்'
                  : 'Festivals, rural games & seasonal feasts'
              }
              onSeeAll={() => openEventsDirectory('EVENTS')}
              accessibilityLabel="See all farm events"
            />
            {farmEvents.length > 0 ? (
              <EventCarouselRow
                events={farmEvents}
                locale={locale}
                onPressEvent={setSelectedEvent}
              />
            ) : (
              <Text style={styles.emptyInlineText}>
                {locale === 'ta'
                  ? 'இந்த மாவட்டத்தில் நிகழ்வுகள் இல்லை.'
                  : 'No upcoming events in this district yet.'}
              </Text>
            )}
        </View>

        {/* 6. Explore Farm Activities (Vayal Organic Modernism 2-column grid) */}
        {loading || homeActivities.length > 0 ? (
          <View style={styles.sectionBlock}>
            <View style={styles.activitiesHeader}>
              <View style={styles.activitiesHeaderLeft}>
                <Text style={styles.activitiesTitle}>
                  {locale === 'ta' ? 'பண்ணை செயல்பாடுகளை ஆராயுங்கள்' : 'Explore farm activities'}
                </Text>
                <Text style={styles.activitiesSubtitle}>
                  {locale === 'ta'
                    ? 'சரிபார்க்கப்பட்ட பண்ணைகளில் உண்மையான அனுபவங்கள்.'
                    : 'Discover authentic experiences across verified farms.'}
                </Text>
              </View>
              <SpringPressable
                onPress={() => setActivitiesDirOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="View all farm activities"
                style={styles.viewAllPillBtn}
              >
                <Text style={styles.viewAllPillText}>
                  {locale === 'ta' ? 'அனைத்தும்' : 'View All'}
                </Text>
                <AppIcon name="arrow-right" size={14} color={FOREST_GREEN} strokeWidth={2.4} />
              </SpringPressable>
            </View>

            {loading ? (
              <View style={styles.activitiesGrid}>
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <View
                    key={`act-skel-${idx}`}
                    style={[styles.activitySkeleton, { width: activityCardWidth }]}
                  />
                ))}
              </View>
            ) : (
              <View style={styles.activitiesGrid}>
                {homeActivities.map((act) => (
                  <ActivityCard
                    key={act.id}
                    activity={act}
                    locale={locale}
                    onPress={handleOpenActivity}
                    style={{ width: activityCardWidth }}
                  />
                ))}
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>

      <ActivitiesDirectoryModal
        open={activitiesDirOpen}
        locale={locale}
        activities={activityTags}
        loading={loading}
        districtLabel={activeDistrictName}
        onSelectActivity={handleOpenActivity}
        onClose={() => setActivitiesDirOpen(false)}
      />

      <DistrictPickerSheet
        open={districtSheetOpen}
        districts={districts}
        selectedDistrictId={selectedDistrictId ?? ''}
        locale={locale}
        onSelect={(id) => {
          setSelectedDistrictId(id || null);
          setDistrictSheetOpen(false);
        }}
        onClose={() => setDistrictSheetOpen(false)}
      />

      <EventsDirectoryModal
        open={eventsDirOpen}
        locale={locale}
        districts={districts}
        initialDistrictId={selectedDistrictId ?? ''}
        initialFilter={eventsDirFilter}
        onSelectEvent={(ev) => {
          setEventsDirOpen(false);
          setSelectedEvent(ev);
        }}
        onClose={() => setEventsDirOpen(false)}
      />

      {/* Event Details Modal */}
      <Modal
        visible={Boolean(selectedEvent)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedEvent(null)}
      >
        <View style={styles.modalBackdrop}>
          {selectedEvent ? (
            <View style={styles.modalSheet}>
              <ScrollView>
                <View>
                  <FarmImage
                    url={
                      selectedEvent.imageUrl ? resolveMobileMediaUrl(selectedEvent.imageUrl) : null
                    }
                    fallbackTitle={selectedEvent.titleEn}
                    height={220}
                    borderRadius={0}
                  />
                  <Pressable
                    onPress={() => setSelectedEvent(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Close event details"
                    style={styles.modalCloseBtn}
                  >
                    <AppIcon name="x" size={18} color="#FFFFFF" strokeWidth={2.4} />
                  </Pressable>
                </View>

                <View style={styles.modalBody}>
                  <View style={styles.modalMetaRow}>
                    <View style={styles.modalCatPill}>
                      <Text style={styles.modalCatText}>
                        {pickBilingualText(
                          FARM_EVENT_CATEGORY_LABELS[selectedEvent.category],
                          locale,
                        )}
                      </Text>
                    </View>
                    <Text style={styles.modalDateText}>
                      {selectedEvent.eventDate}
                      {selectedEvent.endDate ? ` – ${selectedEvent.endDate}` : ''}
                      {selectedEvent.startTime ? ` · ${selectedEvent.startTime}` : ''}
                    </Text>
                  </View>

                  <Text style={styles.modalTitle}>
                    {pickBilingualText(
                      { en: selectedEvent.titleEn, ta: selectedEvent.titleTa },
                      locale,
                    )}
                  </Text>

                  <Text style={styles.modalFarmSub}>
                    {pickBilingualText(
                      { en: selectedEvent.farmName, ta: selectedEvent.farmNameTa },
                      locale,
                    )}
                    {' · '}
                    {pickBilingualText(
                      { en: selectedEvent.districtNameEn, ta: selectedEvent.districtNameTa },
                      locale,
                    )}
                  </Text>

                  <Text style={styles.modalDesc}>
                    {pickBilingualText(
                      { en: selectedEvent.descriptionEn, ta: selectedEvent.descriptionTa },
                      locale,
                    )}
                  </Text>

                  {selectedEvent.entryFeePaise !== null || selectedEvent.maxCapacity !== null ? (
                    <View style={styles.modalInfoBox}>
                      {selectedEvent.entryFeePaise !== null ? (
                        <View style={styles.flexOne}>
                          <Text style={styles.modalInfoLabel}>Entry Fee</Text>
                          <Text style={styles.modalInfoVal}>
                            {selectedEvent.entryFeePaise === 0
                              ? 'Free Entry'
                              : `₹${Math.round(selectedEvent.entryFeePaise / 100)} / person`}
                          </Text>
                        </View>
                      ) : null}
                      {selectedEvent.maxCapacity !== null ? (
                        <View style={styles.flexOne}>
                          <Text style={styles.modalInfoLabel}>Capacity</Text>
                          <Text style={styles.modalInfoVal}>
                            Up to {selectedEvent.maxCapacity} guests
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  <View style={styles.modalStatusNote}>
                    <Text style={styles.modalStatusNoteText}>
                      Status:{' '}
                      {selectedEvent.status === 'CANCELLED'
                        ? 'Cancelled'
                        : 'Scheduled — confirm with host'}
                      . Date, time, and seat availability should be confirmed directly with the
                      farmer before travel.
                    </Text>
                  </View>

                  <View style={styles.modalBtnRow}>
                    <Pressable
                      onPress={() => {
                        const slug = selectedEvent.farmSlug;
                        setSelectedEvent(null);
                        onOpenFarm(slug);
                      }}
                      style={styles.modalPrimaryBtn}
                    >
                      <Text style={styles.modalPrimaryBtnText}>View Farm</Text>
                    </Pressable>
                    {selectedEvent.contactPhone ? (
                      <Pressable
                        onPress={() =>
                          void Linking.openURL(buildPhoneCallUrl(selectedEvent.contactPhone!))
                        }
                        style={styles.modalSecondaryBtn}
                      >
                        <Text style={styles.modalSecondaryBtnText}>Call</Text>
                      </Pressable>
                    ) : null}
                    {selectedEvent.contactWhatsapp ? (
                      <Pressable
                        onPress={() =>
                          void Linking.openURL(buildWhatsAppUrl(selectedEvent.contactWhatsapp!))
                        }
                        style={styles.modalSecondaryBtn}
                      >
                        <Text style={styles.modalSecondaryBtnText}>WhatsApp</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CANVAS_WHITE,
  },
  topHeader: {
    backgroundColor: CANVAS_WHITE,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HAIRLINE,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
  },
  searchPill: {
    marginHorizontal: 16,
    minHeight: 56,
    borderRadius: 30,
    backgroundColor: CANVAS_WHITE,
    borderWidth: 1,
    borderColor: '#EBE8E2',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 16,
    paddingRight: 10,
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#18241C',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  searchPillExpanded: {
    borderColor: FOREST_GREEN,
    paddingRight: 8,
  },
  searchExpandedInside: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  districtChipInside: {
    height: 32,
    borderRadius: 16,
    backgroundColor: FOREST_SOFT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    gap: 4,
    maxWidth: 104,
  },
  districtChipInsideText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: FOREST_GREEN,
  },
  closeSearchBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F3F2EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPillMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 8,
  },
  searchPillTextWrap: {
    flex: 1,
    gap: 1,
  },
  searchPillTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.1,
  },
  searchPillSub: {
    fontSize: 11.5,
    color: TEXT_SECONDARY,
  },
  langPillBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: FOREST_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langPillText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: FOREST_GREEN,
  },
  expandedSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  inlineInputWrap: {
    flex: 1,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#DDD9D0',
    backgroundColor: '#FAF9F6',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  inlineInput: {
    flex: 1,
    fontSize: 13.5,
    color: TEXT_PRIMARY,
    paddingVertical: 0,
  },
  districtBtn: {
    height: 44,
    borderRadius: 22,
    backgroundColor: FOREST_SOFT,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 5,
    maxWidth: 126,
  },
  districtBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: FOREST_GREEN,
  },
  chipsRow: {
    paddingHorizontal: 16,
    gap: 8,
  },
  chip: {
    height: 38,
    borderRadius: 19,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#18241C',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: {
        elevation: 1,
      },
    }),
  },
  chipActive: {
    backgroundColor: FOREST_GREEN,
    borderColor: FOREST_GREEN,
  },
  chipInactive: {
    backgroundColor: CANVAS_WHITE,
    borderColor: '#E8E4DC',
  },
  chipLabel: {
    fontSize: 12.5,
    letterSpacing: 0.1,
  },
  chipLabelActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  chipLabelInactive: {
    color: TEXT_PRIMARY,
    fontWeight: '600',
  },
  scrollContent: {
    paddingTop: 18,
    gap: 26,
  },
  sectionBlock: {
    gap: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    gap: 12,
  },
  sectionTitleWrap: {
    flex: 1,
    gap: 2,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.35,
  },
  sectionSubtitle: {
    fontSize: 12.5,
    color: TEXT_SECONDARY,
  },
  arrowCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F3F2EE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  horizontalList: {
    paddingHorizontal: 16,
    gap: 12,
  },
  compactCard: {
    width: 116,
    gap: 6,
  },
  compactImageFrame: {
    width: 116,
    height: 116,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: '#F4F3EF',
  },
  compactImageSelected: {
    borderColor: FOREST_GREEN,
  },
  compactTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: TEXT_PRIMARY,
    letterSpacing: -0.1,
  },
  compactTitleSelected: {
    color: FOREST_GREEN,
    fontWeight: '700',
  },
  compactMeta: {
    fontSize: 11.5,
    color: TEXT_SECONDARY,
  },
  heroCard: {
    width: 220,
    gap: 8,
  },
  heroImageWrap: {
    width: 220,
    height: 194,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#F4F3EF',
  },
  eventImageWrap: {
    width: 220,
    height: 156,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#F4F3EF',
  },
  fillCard: {
    width: '100%',
    height: '100%',
  },
  floatingWhitePill: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.12,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  floatingPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: 0.05,
  },
  cardMeta: {
    gap: 2,
    paddingHorizontal: 2,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.2,
  },
  cardSub: {
    fontSize: 12.5,
    color: TEXT_SECONDARY,
  },
  cardPrice: {
    fontSize: 12.5,
    fontWeight: '600',
    color: FOREST_GREEN,
    marginTop: 1,
  },
  statePad: {
    paddingHorizontal: 16,
  },
  emptyInlineText: {
    paddingHorizontal: 16,
    fontSize: 13,
    color: TEXT_SECONDARY,
  },
  activitiesHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    gap: 12,
  },
  activitiesHeaderLeft: {
    flex: 1,
    gap: 3,
  },
  activitiesTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.4,
  },
  activitiesSubtitle: {
    fontSize: 14,
    lineHeight: 19,
    color: TEXT_SECONDARY,
  },
  viewAllPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderWidth: 1.5,
    borderColor: FOREST_GREEN,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: 'transparent',
    marginTop: 2,
  },
  viewAllPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: FOREST_GREEN,
  },
  activitiesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 20,
    gap: 12,
  },
  activitySkeleton: {
    aspectRatio: 1.25,
    borderRadius: 22,
    backgroundColor: '#EDE8DC',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 30, 24, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '86%',
    backgroundColor: CANVAS_WHITE,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 14,
    right: 14,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: {
    padding: 20,
    gap: 12,
  },
  modalMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  modalCatPill: {
    backgroundColor: FOREST_SOFT,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modalCatText: {
    fontSize: 11,
    fontWeight: '700',
    color: FOREST_GREEN,
  },
  modalDateText: {
    fontSize: 12,
    fontWeight: '600',
    color: TEXT_SECONDARY,
  },
  modalTitle: {
    fontSize: 21,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.35,
  },
  modalFarmSub: {
    fontSize: 13.5,
    fontWeight: '600',
    color: FOREST_GREEN,
  },
  modalDesc: {
    fontSize: 14,
    lineHeight: 21,
    color: '#3D4840',
  },
  modalInfoBox: {
    flexDirection: 'row',
    gap: 12,
    borderRadius: 16,
    backgroundColor: '#FAF8F3',
    borderWidth: 1,
    borderColor: '#ECE6DA',
    padding: 14,
  },
  flexOne: {
    flex: 1,
  },
  modalInfoLabel: {
    fontSize: 11.5,
    color: TEXT_SECONDARY,
  },
  modalInfoVal: {
    fontSize: 14,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    marginTop: 2,
  },
  modalStatusNote: {
    borderRadius: 14,
    backgroundColor: '#FCFAF5',
    borderWidth: 1,
    borderColor: '#EEE4D0',
    padding: 12,
  },
  modalStatusNoteText: {
    fontSize: 12,
    lineHeight: 18,
    color: '#5C4727',
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  modalPrimaryBtn: {
    flex: 1,
    height: 46,
    borderRadius: 23,
    backgroundColor: FOREST_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalSecondaryBtn: {
    height: 46,
    borderRadius: 23,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: '#DAD6CC',
    backgroundColor: CANVAS_WHITE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSecondaryBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: TEXT_PRIMARY,
  },
});
