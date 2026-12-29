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
  DistrictPickerSheet,
  EventsDirectoryModal,
  type EventsDirectoryFilter,
  getCoverMediaUrl,
} from '../components/home';
import {
  HOME_CATEGORY_PILLS,
  type HomeCategoryPill,
} from '../components/home/home-curated-data';
import {
  AppIcon,
  EmptyState,
  ErrorState,
  LoadingView,
} from '../components/ui';
import {
  MobileDistrictItem,
  MobileFarmCardItem,
  buildPhoneCallUrl,
  buildWhatsAppUrl,
  fetchMobileDistricts,
  fetchMobileFarmsPage,
  fetchMobilePublicEvents,
  resolveMobileMediaUrl,
  trackMobileEvent,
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
  const [districts, setDistricts] = useState<MobileDistrictItem[]>([]);
  const [allFarms, setAllFarms] = useState<MobileFarmCardItem[]>([]);
  const [farms, setFarms] = useState<MobileFarmCardItem[]>([]);
  const [events, setEvents] = useState<FarmEventDto[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<FarmEventDto | null>(null);
  const [selectedDistrictId, setSelectedDistrictId] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [districtSheetOpen, setDistrictSheetOpen] = useState(false);
  const [eventsDirOpen, setEventsDirOpen] = useState(false);
  const [eventsDirFilter, setEventsDirFilter] = useState<EventsDirectoryFilter>('ALL');
  const [activePill, setActivePill] = useState<HomeCategoryPill['id']>('all');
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
  const workshopEvents = useMemo(
    () => events.filter((e) => e.category === 'WORKSHOP'),
    [events],
  );
  const staysAndGroups = useMemo(
    () => farms.filter((f) => f.hasFarmStay || f.groupVisitSuitable),
    [farms],
  );

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const [districtList, unfilteredFarms, filteredFarms, eventList] = await Promise.all([
          fetchMobileDistricts(),
          fetchMobileFarmsPage({ limit: 50 }),
          selectedDistrictId
            ? fetchMobileFarmsPage({ limit: 25, districtId: selectedDistrictId })
            : Promise.resolve(null),
          fetchMobilePublicEvents({
            limit: 40,
            ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
          }),
        ]);
        setDistricts(districtList);
        setAllFarms(unfilteredFarms.items);
        setFarms(filteredFarms ? filteredFarms.items : unfilteredFarms.items);
        setEvents(eventList);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load verified farms.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedDistrictId],
  );

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const displayedFarms = useMemo(
    () => (activePill === 'farm-stay' ? farms.filter((f) => Boolean(f.hasFarmStay)) : farms),
    [activePill, farms],
  );
  const showVerifiedFarms = activePill === 'all' || activePill === 'farm-stay';
  const showFarmEvents = activePill === 'all' || activePill === 'events';
  const showWorkshops = activePill === 'all' || activePill === 'learn';
  const showStaysAndGroups = activePill === 'all' || activePill === 'features';

  const handlePillPress = (pill: HomeCategoryPill) => {
    LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
    setActivePill(pill.id);
  };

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

        {/* Airbnb-style elevated horizontal category chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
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

          {HOME_CATEGORY_PILLS.map((pill) => {
            const active = activePill === pill.id;
            return (
              <SpringPressable
                key={pill.id}
                onPress={() => handlePillPress(pill)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.chip, active ? styles.chipActive : styles.chipInactive]}
              >
                <AppIcon
                  name={pill.icon}
                  size={15}
                  color={active ? '#FFFFFF' : pill.iconTint}
                  strokeWidth={2.2}
                />
                <Text
                  style={[
                    styles.chipLabel,
                    active ? styles.chipLabelActive : styles.chipLabelInactive,
                  ]}
                >
                  {locale === 'ta' ? pill.labelTa : pill.labelEn}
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
        {/* Band 1: 3-up compact peeking row — Explore by District */}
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

        {/* Band 2: 2-up peeking Hero Carousel — Verified Farms */}
        {showVerifiedFarms ? (
        <View style={styles.sectionBlock}>
          <AirbnbSectionHeader
            title={
              activePill === 'farm-stay'
                ? activeDistrictName
                  ? locale === 'ta'
                    ? `${activeDistrictName} தங்குமிடப் பண்ணைகள்`
                    : `Farm stays in ${activeDistrictName}`
                  : locale === 'ta'
                    ? 'பண்ணை தங்குமிடங்கள்'
                    : 'Verified farm stays'
                : activeDistrictName
                  ? locale === 'ta'
                    ? `${activeDistrictName} பண்ணைகள்`
                    : `Verified farms in ${activeDistrictName}`
                  : locale === 'ta'
                    ? 'சரிபார்க்கப்பட்ட பண்ணைகள்'
                    : 'Verified farms in Tamil Nadu'
            }
            subtitle={
              locale === 'ta'
                ? 'அங்கீகரிக்கப்பட்ட கிராமிய அனுபவங்கள்'
                : 'Inspected working farms & authentic village hosts'
            }
            onSeeAll={() =>
              onOpenExplore({
                ...(activePill === 'farm-stay' ? { hasFarmStay: true } : {}),
                ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
              })
            }
            accessibilityLabel="See all verified farms"
          />

          {loading ? (
            <View style={styles.statePad}>
              <LoadingView message="Loading verified farms..." />
            </View>
          ) : errorMsg ? (
            <View style={styles.statePad}>
              <ErrorState message={errorMsg} onRetry={() => void loadData(false)} />
            </View>
          ) : displayedFarms.length === 0 ? (
            <View style={styles.statePad}>
              <EmptyState
                title={activePill === 'farm-stay' ? 'No farm stays found here' : 'No verified farms found'}
                description="Try another district or switch back to All."
                actionLabel="Reset Filters"
                onAction={() => {
                  LayoutAnimation.configureNext(PILL_SPRING_LAYOUT);
                  setActivePill('all');
                  setSelectedDistrictId(null);
                }}
              />
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={232}
              snapToAlignment="start"
              contentContainerStyle={styles.horizontalList}
            >
              {displayedFarms.map((farm) => {
                const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const locationLabel =
                  farm.city?.trim() ||
                  pickBilingualText(
                    { en: farm.district.nameEn, ta: farm.district.nameTa },
                    locale,
                  );
                const coverUrl = getCoverMediaUrl(farm);
                const features = [
                  farm.hasFarmStay ? (locale === 'ta' ? 'தங்குமிடம்' : 'Farm Stay') : null,
                  farm.hasDining ? (locale === 'ta' ? 'உணவு' : 'Dining') : null,
                ]
                  .filter(Boolean)
                  .join(' · ');
                const capText =
                  farm.approvedCapacity && farm.approvedCapacity > 0
                    ? locale === 'ta'
                      ? `${farm.approvedCapacity} விருந்தினர் வரை`
                      : `Up to ${farm.approvedCapacity} guests`
                    : locale === 'ta'
                      ? 'நேரடித் தொடர்பு'
                      : 'Direct host contact';

                return (
                  <SpringPressable
                    key={farm.id}
                    onPress={() => {
                      void trackMobileEvent({
                        eventType: 'farm_profile_viewed',
                        farmId: farm.id,
                        districtId: farm.district.id,
                        locale,
                      });
                      onOpenFarm(farm.slug);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`${farmName}, ${locationLabel}`}
                    style={styles.heroCard}
                  >
                    <View style={styles.heroImageWrap}>
                      <FarmImage
                        url={coverUrl}
                        fallbackTitle={farmName}
                        height={194}
                        borderRadius={20}
                        style={styles.fillCard}
                      />
                      <View style={styles.floatingWhitePill}>
                        <AppIcon name="shield-check" size={11} color={FOREST_GREEN} strokeWidth={2.5} />
                        <Text style={styles.floatingPillText}>TTPS Verified</Text>
                      </View>
                    </View>
                    <View style={styles.cardMeta}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {farmName}
                      </Text>
                      <Text style={styles.cardSub} numberOfLines={1}>
                        {locationLabel} · {capText}
                      </Text>
                      <Text style={styles.cardPrice} numberOfLines={1}>
                        {features || (locale === 'ta' ? 'கிராமிய அனுபவம்' : 'Working farm visit')}
                      </Text>
                    </View>
                  </SpringPressable>
                );
              })}
            </ScrollView>
          )}
        </View>
        ) : null}

        {/* Band 3: Upcoming Farm Events */}
        {showFarmEvents ? (
        <View style={styles.sectionBlock}>
          <AirbnbSectionHeader
            title={locale === 'ta' ? 'வரவிருக்கும் பண்ணை நிகழ்வுகள்' : 'Upcoming farm events'}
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
        ) : null}

        {/* Band 4: Learn Farming Workshops */}
        {showWorkshops ? (
        <View style={styles.sectionBlock}>
          <AirbnbSectionHeader
            title={locale === 'ta' ? 'விவசாயம் கற்க' : 'Learn farming workshops'}
            subtitle={
              locale === 'ta'
                ? 'நேரடி இயற்கை விவசாயப் பயிற்சிகள்'
                : 'Hands-on organic & kitchen garden sessions'
            }
            onSeeAll={() => openEventsDirectory('WORKSHOP')}
            accessibilityLabel="See all farming workshops"
          />
          {workshopEvents.length > 0 ? (
            <EventCarouselRow
              events={workshopEvents}
              locale={locale}
              badgePrefix={locale === 'ta' ? 'பயிற்சி' : 'Workshop'}
              onPressEvent={setSelectedEvent}
            />
          ) : (
            <Text style={styles.emptyInlineText}>
              {locale === 'ta'
                ? 'இந்த மாவட்டத்தில் பயிற்சிகள் இல்லை.'
                : 'No upcoming workshops in this district yet.'}
            </Text>
          )}
        </View>
        ) : null}

        {/* Band 5: Farm Stays & Group Visits */}
        {showStaysAndGroups && staysAndGroups.length > 0 ? (
          <View style={styles.sectionBlock}>
            <AirbnbSectionHeader
              title={locale === 'ta' ? 'தங்குமிடம் & குழுப் பயணங்கள்' : 'Stays & group hosts'}
              subtitle={
                locale === 'ta'
                  ? 'குடும்பம், நண்பர்கள் மற்றும் நிறுவனங்களுக்கு'
                  : 'For families, friends & corporate teams'
              }
              onSeeAll={() =>
                onOpenExplore({
                  stayOrGroup: true,
                  ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
                })
              }
              accessibilityLabel="See all stays and group hosts"
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={232}
              snapToAlignment="start"
              contentContainerStyle={styles.horizontalList}
            >
              {staysAndGroups.slice(0, 8).map((farm) => {
                const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const coverUrl = getCoverMediaUrl(farm);
                const tag = farm.hasFarmStay
                  ? locale === 'ta'
                    ? 'தங்குமிடம்'
                    : 'Farm Stay'
                  : locale === 'ta'
                    ? 'குழு விருந்து'
                    : 'Group Host';
                return (
                  <SpringPressable
                    key={`stay-${farm.id}`}
                    onPress={() => onOpenFarm(farm.slug)}
                    style={styles.heroCard}
                  >
                    <View style={styles.eventImageWrap}>
                      <FarmImage
                        url={coverUrl}
                        fallbackTitle={farmName}
                        height={156}
                        borderRadius={20}
                        style={styles.fillCard}
                      />
                      <View style={styles.floatingWhitePill}>
                        <Text style={styles.floatingPillText}>{tag}</Text>
                      </View>
                    </View>
                    <View style={styles.cardMeta}>
                      <Text style={styles.cardTitle} numberOfLines={1}>
                        {farmName}
                      </Text>
                      <Text style={styles.cardSub} numberOfLines={1}>
                        {farm.city || farm.district.nameEn}
                      </Text>
                    </View>
                  </SpringPressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>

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
