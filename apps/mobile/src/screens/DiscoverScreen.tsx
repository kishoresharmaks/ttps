import {
  FARM_EVENT_CATEGORY_LABELS,
  FarmEventDto,
  SupportedLocale,
  pickBilingualText,
} from '@ttps/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  ImageBackground,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  View,
} from 'react-native';
import { FarmImage } from '../components/FarmImage';
import {
  DistrictPickerSheet,
  getCoverMediaUrl,
} from '../components/home';
import {
  FARM_EVENTS_TILES,
  HERO_BANNER_IMAGE,
  HOME_CATEGORY_PILLS,
  LEARN_FARMING_TILES,
  SPECIAL_FEATURES_TILES,
  type CuratedTileItem,
  type HomeCategoryPill,
} from '../components/home/home-curated-data';
import {
  AppIcon,
  AppText,
  EmptyState,
  ErrorState,
  LoadingView,
  type AppIconName,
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
import { colors } from '../theme';
import type { ExploreInitialParams } from './ExploreScreen';

export interface DiscoverScreenProps {
  locale: SupportedLocale;
  onChangeLocale: (next: SupportedLocale) => void;
  onOpenFarm: (slug: string) => void;
  onOpenExplore: (params?: ExploreInitialParams) => void;
  onOpenBookings: () => void;
  onOpenGroupsRewards?: () => void;
}

function HeartToggleButton({
  liked,
  farmName,
  onPress,
}: {
  liked: boolean;
  farmName: string;
  onPress: () => void;
}) {
  const scale = useRef(new Animated.Value(1)).current;

  function handlePress() {
    Animated.sequence([
      Animated.timing(scale, { toValue: 0.72, duration: 85, useNativeDriver: true }),
      Animated.spring(scale, {
        toValue: 1,
        damping: 7,
        stiffness: 320,
        mass: 0.6,
        useNativeDriver: true,
      }),
    ]).start();
    onPress();
  }

  return (
    <Pressable
      onPress={handlePress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={liked ? `Unsave ${farmName}` : `Save ${farmName}`}
      className="h-8 w-8 items-center justify-center rounded-full border border-white/70 bg-black/35"
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <AppIcon
          name="heart"
          size={16}
          color={liked ? colors.terracottaAccent : '#FFFFFF'}
          strokeWidth={liked ? 2.5 : 2.1}
        />
      </Animated.View>
    </Pressable>
  );
}

function SectionHeading({
  icon,
  iconBg,
  iconColor,
  title,
  subtitle,
  seeAllLabel,
  onSeeAll,
}: {
  icon: AppIconName;
  iconBg: string;
  iconColor: string;
  title: string;
  subtitle: string;
  seeAllLabel: string;
  onSeeAll: () => void;
}) {
  return (
    <View className="flex-row items-center justify-between gap-2 px-4">
      <View className="flex-1 flex-row items-center gap-2.5">
        <View
          className="h-9 w-9 items-center justify-center rounded-xl"
          style={{ backgroundColor: iconBg }}
        >
          <AppIcon name={icon} size={20} color={iconColor} strokeWidth={2.2} />
        </View>
        <View className="flex-1">
          <AppText variant="h3" color="textPrimary">
            {title}
          </AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {subtitle}
          </AppText>
        </View>
      </View>

      <Pressable
        onPress={onSeeAll}
        accessibilityRole="button"
        accessibilityLabel={`${seeAllLabel} ${title}`}
        className="flex-row items-center gap-1 py-1 pl-2"
      >
        <AppText variant="label" color="deepHarvestGreen">
          {seeAllLabel}
        </AppText>
        <AppIcon name="arrow-right" size={14} color={colors.deepHarvestGreen} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}

function CuratedTileRow({
  items,
  locale,
  onPressTile,
}: {
  items: CuratedTileItem[];
  locale: SupportedLocale;
  onPressTile: (item: CuratedTileItem) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2.5 px-4"
    >
      {items.map((item) => {
        const label = locale === 'ta' ? item.labelTa : item.labelEn;
        return (
          <Pressable
            key={item.id}
            onPress={() => onPressTile(item)}
            accessibilityRole="button"
            accessibilityLabel={label.replace('\n', ' ')}
            className="h-32 w-28 overflow-hidden rounded-2xl border border-border bg-card"
          >
            <Image
              source={item.image}
              resizeMode="cover"
              className="h-full w-full"
            />
            <View className="absolute inset-x-0 bottom-0 bg-black/55 px-2 pb-2 pt-3">
              <AppText
                variant="caption"
                color="surface"
                numberOfLines={2}
                style={{ fontWeight: '700', lineHeight: 14, textAlign: 'center' }}
              >
                {label}
              </AppText>
            </View>
          </Pressable>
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
  onOpenBookings,
}: DiscoverScreenProps) {
  const [districts, setDistricts] = useState<MobileDistrictItem[]>([]);
  const [farms, setFarms] = useState<MobileFarmCardItem[]>([]);
  const [liveEvents, setLiveEvents] = useState<FarmEventDto[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<FarmEventDto | null>(null);
  const [selectedDistrictId, setSelectedDistrictId] = useState<string | null>(null);
  const [districtSheetOpen, setDistrictSheetOpen] = useState(false);
  const [activePill, setActivePill] = useState<HomeCategoryPill['id']>('all');
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedDistrict = useMemo(
    () => districts.find((d) => d.id === selectedDistrictId) ?? null,
    [districts, selectedDistrictId],
  );

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setErrorMsg(null);
    try {
      const [districtList, page, eventList] = await Promise.all([
        fetchMobileDistricts(),
        fetchMobileFarmsPage({
          limit: 12,
          ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
        }),
        fetchMobilePublicEvents({
          limit: 12,
          ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
        }),
      ]);
      setDistricts(districtList);
      setFarms(page.items);
      setLiveEvents(eventList);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load verified farms.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedDistrictId]);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const toggleLike = (farmId: string) => {
    setLikedIds((prev) => ({ ...prev, [farmId]: !prev[farmId] }));
  };

  const handlePillPress = (pill: HomeCategoryPill) => {
    setActivePill(pill.id);
    if (pill.exploreParams) {
      onOpenExplore({
        ...pill.exploreParams,
        ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
      });
    }
  };

  const handleTilePress = (tile: CuratedTileItem) => {
    onOpenExplore({
      ...tile.exploreParams,
      ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
    });
  };

  const seeAllLabel = locale === 'ta' ? 'அனைத்தும்' : 'See All';

  return (
    <View className="flex-1 bg-background">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="pb-6"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadData(true)}
            tintColor={colors.deepHarvestGreen}
          />
        }
      >
        {/* Illustrated Thatha & Patti Hero Header */}
        <ImageBackground
          source={HERO_BANNER_IMAGE}
          resizeMode="cover"
          className="w-full"
          style={{ height: 158 }}
        >
          {/* Top Action Row */}
          <View className="flex-row items-start justify-between px-3 pt-3">
            <Pressable
              onPress={() => onOpenExplore(selectedDistrictId ? { districtId: selectedDistrictId } : undefined)}
              accessibilityRole="button"
              accessibilityLabel="Open menu"
              className="h-9 w-9 items-center justify-center rounded-full bg-white/80"
            >
              <AppIcon name="menu" size={20} color={colors.deepHarvestGreen} strokeWidth={2.4} />
            </Pressable>

            {/* Centered Brand Mark & Bilingual Title */}
            <View className="flex-1 items-center px-2 pt-0.5">
              <View className="mb-0.5 rounded-full bg-white/75 p-1">
                <AppIcon name="leaf" size={16} color={colors.success} strokeWidth={2.5} />
              </View>
              <AppText
                variant="caption"
                color="deepHarvestGreen"
                style={{ fontWeight: '800', fontSize: 13, lineHeight: 16, textAlign: 'center' }}
              >
                தாத்தா தோட்டம்
              </AppText>
              <AppText
                variant="caption"
                color="terracottaAccent"
                style={{ fontWeight: '800', fontSize: 12, lineHeight: 15, textAlign: 'center' }}
              >
                பாட்டி சமையல்
              </AppText>
              <AppText
                variant="caption"
                color="textPrimary"
                style={{ fontWeight: '600', fontSize: 9, lineHeight: 12, textAlign: 'center' }}
              >
                Thatha Thottam • Patti Samayal
              </AppText>
            </View>

            <View className="flex-row items-center gap-1.5">
              <Pressable
                onPress={onOpenBookings}
                accessibilityRole="button"
                accessibilityLabel="Bookings and notifications"
                className="relative h-9 w-9 items-center justify-center rounded-full bg-white/80"
              >
                <AppIcon name="bell" size={18} color={colors.deepHarvestGreen} strokeWidth={2.2} />
                <View className="absolute right-2 top-2 h-2 w-2 rounded-full bg-destructive" />
              </Pressable>
              <Pressable
                onPress={() => onChangeLocale(locale === 'en' ? 'ta' : 'en')}
                accessibilityRole="button"
                accessibilityLabel="Switch language"
                className="h-9 w-9 items-center justify-center rounded-full bg-white/80"
              >
                <AppText variant="caption" color="deepHarvestGreen" style={{ fontWeight: '800' }}>
                  {locale === 'en' ? 'த' : 'EN'}
                </AppText>
              </Pressable>
            </View>
          </View>
        </ImageBackground>

        {/* Overlapping Split Search Pill */}
        <View className="z-10 -mt-7 px-3.5">
          <View
            className="flex-row items-center rounded-full border border-border bg-card px-2 py-2"
            style={{
              shadowColor: '#0E2A19',
              shadowOpacity: 0.12,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 4 },
              elevation: 5,
            }}
          >
            <Pressable
              onPress={() => setDistrictSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Search by District"
              className="flex-1 flex-row items-center gap-2 px-2.5 py-1"
            >
              <AppIcon name="map-pin" size={18} color={colors.deepHarvestGreen} strokeWidth={2.2} />
              <AppText variant="label" color="textPrimary" numberOfLines={1} style={{ flex: 1 }}>
                {selectedDistrict
                  ? pickBilingualText({ en: selectedDistrict.nameEn, ta: selectedDistrict.nameTa }, locale)
                  : locale === 'ta'
                    ? 'மாவட்டம் தேர்வு'
                    : 'Search by District'}
              </AppText>
              <AppIcon name="chevron-down" size={14} color={colors.textMuted} strokeWidth={2.2} />
            </Pressable>

            <View className="h-6 w-px bg-border" />

            <Pressable
              onPress={() =>
                onOpenExplore(selectedDistrictId ? { districtId: selectedDistrictId } : undefined)
              }
              accessibilityRole="button"
              accessibilityLabel="Search by Location"
              className="flex-1 flex-row items-center gap-2 px-2.5 py-1"
            >
              <AppIcon name="target" size={18} color={colors.deepHarvestGreen} strokeWidth={2.2} />
              <AppText variant="label" color="textPrimary" numberOfLines={1} style={{ flex: 1 }}>
                {locale === 'ta' ? 'இடம் தேடுக' : 'Search by Location'}
              </AppText>
              <AppIcon name="chevron-down" size={14} color={colors.textMuted} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>

        {/* Horizontal Category Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2 px-3.5 pt-3.5 pb-1"
        >
          {HOME_CATEGORY_PILLS.map((pill) => {
            const active = activePill === pill.id;
            return (
              <Pressable
                key={pill.id}
                onPress={() => handlePillPress(pill)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                className={`flex-row items-center gap-1.5 rounded-full border px-3.5 py-2 ${
                  active
                    ? 'border-primary bg-primary'
                    : 'border-border bg-card'
                }`}
              >
                <AppIcon
                  name={pill.icon}
                  size={15}
                  color={active ? '#FFFFFF' : pill.iconTint}
                  strokeWidth={2.2}
                />
                <AppText
                  variant="caption"
                  color={active ? 'surface' : 'textPrimary'}
                  style={{ fontWeight: '700' }}
                >
                  {locale === 'ta' ? pill.labelTa : pill.labelEn}
                </AppText>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Verified / Top Farms Carousel */}
        <View className="mt-5 gap-3">
          <SectionHeading
            icon="star"
            iconBg="#FEF3C7"
            iconColor="#D97706"
            title={locale === 'ta' ? 'சிறந்த பண்ணைகள்' : 'Verified Farms'}
            subtitle={
              locale === 'ta'
                ? 'அங்கீகரிக்கப்பட்ட தமிழ்நாடு பண்ணைகள்'
                : 'Verified farms across Tamil Nadu'
            }
            seeAllLabel={seeAllLabel}
            onSeeAll={() =>
              onOpenExplore(selectedDistrictId ? { districtId: selectedDistrictId } : undefined)
            }
          />

          {loading ? (
            <View className="px-4 py-6">
              <LoadingView message="Loading verified farms..." />
            </View>
          ) : errorMsg ? (
            <View className="px-4">
              <ErrorState message={errorMsg} onRetry={() => void loadData(false)} />
            </View>
          ) : farms.length === 0 ? (
            <View className="px-4">
              <EmptyState
                title="No verified farms found"
                description="Try another district or browse all live locations."
                actionLabel="Reset District"
                onAction={() => setSelectedDistrictId(null)}
              />
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-3 px-4"
            >
              {farms.map((farm) => {
                const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const locationLabel =
                  farm.city?.trim() ||
                  pickBilingualText({ en: farm.district.nameEn, ta: farm.district.nameTa }, locale);
                const coverUrl = getCoverMediaUrl(farm);
                const badgeText =
                  farm.approvedCapacity && farm.approvedCapacity > 0
                    ? `Verified · Up to ${farm.approvedCapacity}`
                    : 'Verified Farm';

                return (
                  <Pressable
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
                    className="h-52 w-40 overflow-hidden rounded-2xl border border-border bg-card"
                  >
                    <FarmImage
                      url={coverUrl}
                      fallbackTitle={farmName}
                      height={208}
                      borderRadius={0}
                      style={{ width: '100%', height: '100%' }}
                    />

                    {/* Top-right heart button */}
                    <View className="absolute right-2.5 top-2.5">
                      <HeartToggleButton
                        liked={Boolean(likedIds[farm.id])}
                        farmName={farmName}
                        onPress={() => toggleLike(farm.id)}
                      />
                    </View>

                    {/* Bottom overlay with real Verified pill + name + location */}
                    <View className="absolute inset-x-0 bottom-0 bg-black/55 px-2.5 pb-2.5 pt-3">
                      <View className="mb-1.5 self-start flex-row items-center gap-1 rounded-full bg-card px-2 py-0.5">
                        <AppIcon name="shield-check" size={11} color={colors.success} strokeWidth={2.5} />
                        <AppText
                          variant="caption"
                          color="textPrimary"
                          style={{ fontSize: 10, fontWeight: '700' }}
                        >
                          {badgeText}
                        </AppText>
                      </View>
                      <AppText
                        variant="label"
                        color="surface"
                        numberOfLines={1}
                        style={{ fontWeight: '700' }}
                      >
                        {farmName}
                      </AppText>
                      <View className="mt-0.5 flex-row items-center gap-1">
                        <AppIcon name="map-pin" size={11} color="#FFFFFF" strokeWidth={2.2} />
                        <AppText
                          variant="caption"
                          color="surface"
                          numberOfLines={1}
                          style={{ fontSize: 11, opacity: 0.92 }}
                        >
                          {locationLabel}
                        </AppText>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* Farm Events */}
        <View className="mt-6 gap-3">
          <SectionHeading
            icon="calendar"
            iconBg="#FEE4E2"
            iconColor="#B42318"
            title={locale === 'ta' ? 'பண்ணை நிகழ்வுகள்' : 'Farm Events'}
            subtitle={
              locale === 'ta'
                ? 'நமது பண்ணைகளில் தனித்துவமான அனுபவங்கள்'
                : 'Unique experiences at our farms'
            }
            seeAllLabel={seeAllLabel}
            onSeeAll={() =>
              onOpenExplore({
                groupVisitSuitable: true,
                ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
              })
            }
          />
          {liveEvents.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2.5 px-4"
            >
              {liveEvents.map((ev) => {
                const evTitle = pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale);
                const imgUrl = ev.imageUrl ? resolveMobileMediaUrl(ev.imageUrl) : null;
                return (
                  <Pressable
                    key={ev.id}
                    onPress={() => setSelectedEvent(ev)}
                    accessibilityRole="button"
                    accessibilityLabel={evTitle}
                    className="h-36 w-36 overflow-hidden rounded-2xl border border-border bg-card"
                  >
                    <FarmImage
                      url={imgUrl}
                      fallbackTitle={evTitle}
                      height={144}
                      borderRadius={0}
                      style={{ width: '100%', height: '100%' }}
                    />
                    <View className="absolute left-2 top-2 rounded-full bg-card px-2 py-0.5">
                      <AppText variant="caption" color="deepHarvestGreen" style={{ fontSize: 9, fontWeight: '700' }}>
                        {ev.eventDate}
                      </AppText>
                    </View>
                    <View className="absolute inset-x-0 bottom-0 bg-black/60 px-2 pb-2 pt-2.5">
                      <AppText
                        variant="caption"
                        color="surface"
                        numberOfLines={2}
                        style={{ fontWeight: '700', lineHeight: 14 }}
                      >
                        {evTitle}
                      </AppText>
                      <AppText
                        variant="caption"
                        color="surface"
                        numberOfLines={1}
                        style={{ fontSize: 10, opacity: 0.85 }}
                      >
                        {ev.farmName}
                      </AppText>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <CuratedTileRow
              items={FARM_EVENTS_TILES}
              locale={locale}
              onPressTile={handleTilePress}
            />
          )}
        </View>

        {/* Learn Farming */}
        <View className="mt-6 gap-3">
          <SectionHeading
            icon="leaf"
            iconBg="#E7EFE9"
            iconColor="#2E7D32"
            title={locale === 'ta' ? 'விவசாயம் கற்க' : 'Learn Farming'}
            subtitle={
              locale === 'ta'
                ? 'இயற்கை விவசாயம் கற்று, பயிற்சி பெறுங்கள்'
                : 'Learn, practice and experience farming'
            }
            seeAllLabel={seeAllLabel}
            onSeeAll={() =>
              onOpenExplore({
                search: 'organic',
                ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
              })
            }
          />
          <CuratedTileRow
            items={LEARN_FARMING_TILES}
            locale={locale}
            onPressTile={handleTilePress}
          />
        </View>

        {/* Our Special Features */}
        <View className="mt-6 gap-3">
          <SectionHeading
            icon="layers"
            iconBg="#EDE9FE"
            iconColor="#6D28D9"
            title={locale === 'ta' ? 'சிறப்பு அம்சங்கள்' : 'Our Special Features'}
            subtitle={
              locale === 'ta'
                ? 'விழாக்கள், பணி, கற்றல் மற்றும் குடும்ப சந்திப்புகள்'
                : 'Host, celebrate, work, learn and bring people together'
            }
            seeAllLabel={seeAllLabel}
            onSeeAll={() =>
              onOpenExplore({
                groupVisitSuitable: true,
                ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
              })
            }
          />
          <CuratedTileRow
            items={SPECIAL_FEATURES_TILES}
            locale={locale}
            onPressTile={handleTilePress}
          />
        </View>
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

      <Modal
        visible={Boolean(selectedEvent)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedEvent(null)}
      >
        <View className="flex-1 justify-end bg-black/50">
          {selectedEvent ? (
            <View className="max-h-[85%] overflow-hidden rounded-t-3xl bg-card">
              <ScrollView>
                <FarmImage
                  url={selectedEvent.imageUrl ? resolveMobileMediaUrl(selectedEvent.imageUrl) : null}
                  fallbackTitle={selectedEvent.titleEn}
                  height={210}
                  borderRadius={0}
                />
                <Pressable
                  onPress={() => setSelectedEvent(null)}
                  accessibilityRole="button"
                  accessibilityLabel="Close event details"
                  className="absolute right-3 top-3 h-9 w-9 items-center justify-center rounded-full bg-black/55"
                >
                  <AppIcon name="x" size={18} color="#FFFFFF" strokeWidth={2.4} />
                </Pressable>

                <View className="gap-3 p-4 pb-8">
                  <View className="flex-row flex-wrap items-center gap-2">
                    <View className="rounded-full bg-muted px-2.5 py-1">
                      <AppText variant="caption" color="deepHarvestGreen" style={{ fontWeight: '700' }}>
                        {pickBilingualText(FARM_EVENT_CATEGORY_LABELS[selectedEvent.category], locale)}
                      </AppText>
                    </View>
                    <AppText variant="caption" color="textMuted">
                      {selectedEvent.eventDate}
                      {selectedEvent.endDate ? ` – ${selectedEvent.endDate}` : ''}
                      {selectedEvent.startTime ? ` · ${selectedEvent.startTime}` : ''}
                    </AppText>
                  </View>

                  <AppText variant="h2" color="textPrimary">
                    {pickBilingualText({ en: selectedEvent.titleEn, ta: selectedEvent.titleTa }, locale)}
                  </AppText>

                  <AppText variant="caption" color="deepHarvestGreen" style={{ fontWeight: '600' }}>
                    {pickBilingualText({ en: selectedEvent.farmName, ta: selectedEvent.farmNameTa }, locale)}
                    {' · '}
                    {pickBilingualText({ en: selectedEvent.districtNameEn, ta: selectedEvent.districtNameTa }, locale)}
                  </AppText>

                  <AppText variant="body" color="textSecondary">
                    {pickBilingualText(
                      { en: selectedEvent.descriptionEn, ta: selectedEvent.descriptionTa },
                      locale,
                    )}
                  </AppText>

                  {selectedEvent.entryFeePaise !== null || selectedEvent.maxCapacity !== null ? (
                    <View className="flex-row flex-wrap gap-3 rounded-xl border border-border bg-background p-3">
                      {selectedEvent.entryFeePaise !== null ? (
                        <View>
                          <AppText variant="caption" color="textMuted">
                            Entry Fee
                          </AppText>
                          <AppText variant="label" color="textPrimary">
                            {selectedEvent.entryFeePaise === 0
                              ? 'Free Entry'
                              : `₹${Math.round(selectedEvent.entryFeePaise / 100)} / person`}
                          </AppText>
                        </View>
                      ) : null}
                      {selectedEvent.maxCapacity !== null ? (
                        <View>
                          <AppText variant="caption" color="textMuted">
                            Capacity
                          </AppText>
                          <AppText variant="label" color="textPrimary">
                            Up to {selectedEvent.maxCapacity} guests
                          </AppText>
                        </View>
                      ) : null}
                    </View>
                  ) : null}

                  {selectedEvent.highlights ? (
                    <View className="rounded-xl bg-muted/60 p-3">
                      <AppText variant="caption" color="deepHarvestGreen" style={{ fontWeight: '700' }}>
                        Highlights
                      </AppText>
                      <AppText variant="caption" color="textPrimary">
                        {selectedEvent.highlights}
                      </AppText>
                    </View>
                  ) : null}

                  <View className="mt-1 flex-row flex-wrap gap-2">
                    <Pressable
                      onPress={() => {
                        const slug = selectedEvent.farmSlug;
                        setSelectedEvent(null);
                        onOpenFarm(slug);
                      }}
                      className="flex-1 items-center justify-center rounded-xl bg-primary px-4 py-3"
                    >
                      <AppText variant="label" color="surface" style={{ fontWeight: '700' }}>
                        View Farm
                      </AppText>
                    </Pressable>
                    {selectedEvent.contactPhone ? (
                      <Pressable
                        onPress={() => void Linking.openURL(buildPhoneCallUrl(selectedEvent.contactPhone!))}
                        className="items-center justify-center rounded-xl border border-border bg-background px-4 py-3"
                      >
                        <AppText variant="label" color="deepHarvestGreen">
                          Call
                        </AppText>
                      </Pressable>
                    ) : null}
                    {selectedEvent.contactWhatsapp ? (
                      <Pressable
                        onPress={() => void Linking.openURL(buildWhatsAppUrl(selectedEvent.contactWhatsapp!))}
                        className="items-center justify-center rounded-xl border border-border bg-background px-4 py-3"
                      >
                        <AppText variant="label" color="deepHarvestGreen">
                          WhatsApp
                        </AppText>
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
