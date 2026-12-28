import {
  FARM_EVENT_CATEGORY_LABELS,
  FarmEventDto,
  SupportedLocale,
  pickBilingualText,
} from '@ttps/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  ImageBackground,
  Linking,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { FarmImage } from '../components/FarmImage';
import { DistrictPickerSheet, getCoverMediaUrl } from '../components/home';
import {
  HERO_BANNER_IMAGE,
  HOME_CATEGORY_PILLS,
  type HomeCategoryPill,
} from '../components/home/home-curated-data';
import {
  AppIcon,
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

const BORDER_SUBTLE = '#E5DED0';
const BG_ALABASTER = '#FAF9F6';
const SURFACE_WHITE = '#FFFFFF';
const GREEN_DEEP = colors.deepHarvestGreen; // #133822
const TEXT_DARK = '#18241C';
const TEXT_MUTED = '#68736B';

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
      style={styles.heartBtn}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <AppIcon
          name="heart"
          size={16}
          color={liked ? '#E14E3D' : '#FFFFFF'}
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
    <View style={styles.sectionHeader}>
      <View style={styles.sectionHeaderLeft}>
        <View style={[styles.sectionIconTile, { backgroundColor: iconBg }]}>
          <AppIcon name={icon} size={19} color={iconColor} strokeWidth={2.2} />
        </View>
        <View style={styles.flexOne}>
          <Text style={styles.sectionTitle} numberOfLines={1}>
            {title}
          </Text>
          <Text style={styles.sectionSubtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
      </View>

      <Pressable
        onPress={onSeeAll}
        accessibilityRole="button"
        accessibilityLabel={`${seeAllLabel} ${title}`}
        style={styles.seeAllBtn}
      >
        <Text style={styles.seeAllText}>{seeAllLabel}</Text>
        <AppIcon name="arrow-right" size={14} color={GREEN_DEEP} strokeWidth={2.4} />
      </Pressable>
    </View>
  );
}

function EventCardRow({
  events,
  locale,
  onPressEvent,
}: {
  events: FarmEventDto[];
  locale: SupportedLocale;
  onPressEvent: (ev: FarmEventDto) => void;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.horizontalList}
    >
      {events.map((ev) => {
        const evTitle = pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale);
        const imgUrl = ev.imageUrl ? resolveMobileMediaUrl(ev.imageUrl) : null;
        return (
          <Pressable
            key={ev.id}
            onPress={() => onPressEvent(ev)}
            accessibilityRole="button"
            accessibilityLabel={evTitle}
            style={styles.eventCard}
          >
            <FarmImage
              url={imgUrl}
              fallbackTitle={evTitle}
              height={148}
              borderRadius={0}
              style={styles.fillCard}
            />
            <View style={styles.eventDatePill}>
              <Text style={styles.eventDateText}>{ev.eventDate.slice(5)}</Text>
            </View>
            <View style={styles.eventOverlay}>
              <Text style={styles.eventTitle} numberOfLines={2}>
                {evTitle}
              </Text>
              <Text style={styles.eventFarmName} numberOfLines={1}>
                {ev.farmName}
              </Text>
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
  const [events, setEvents] = useState<FarmEventDto[]>([]);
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

  const farmEvents = useMemo(
    () => events.filter((e) => e.category !== 'WORKSHOP'),
    [events],
  );
  const workshopEvents = useMemo(
    () => events.filter((e) => e.category === 'WORKSHOP'),
    [events],
  );
  const specialFeatureFarms = useMemo(
    () => farms.filter((f) => f.groupVisitSuitable || f.hasFarmStay),
    [farms],
  );

  const loadData = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const [districtList, page, eventList] = await Promise.all([
          fetchMobileDistricts(),
          fetchMobileFarmsPage({
            limit: 15,
            ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
          }),
          fetchMobilePublicEvents({
            limit: 40,
            ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
          }),
        ]);
        setDistricts(districtList);
        setFarms(page.items);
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

  const seeAllLabel = locale === 'ta' ? 'அனைத்தும்' : 'See All';

  return (
    <View style={styles.screen}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadData(true)}
            tintColor={GREEN_DEEP}
          />
        }
      >
        {/* Illustrated Thatha & Patti Hero Header */}
        <ImageBackground
          source={HERO_BANNER_IMAGE}
          resizeMode="cover"
          style={styles.heroBanner}
        >
          <View style={styles.heroTopRow}>
            <Pressable
              onPress={() =>
                onOpenExplore(selectedDistrictId ? { districtId: selectedDistrictId } : undefined)
              }
              accessibilityRole="button"
              accessibilityLabel="Open menu"
              style={styles.heroIconBtn}
            >
              <AppIcon name="menu" size={19} color={GREEN_DEEP} strokeWidth={2.4} />
            </Pressable>

            <View style={styles.heroBrandCenter}>
              <View style={styles.heroLeafBadge}>
                <AppIcon name="leaf" size={15} color="#2E7D32" strokeWidth={2.5} />
              </View>
              <Text style={styles.heroTitleTa}>தாத்தா தோட்டம்</Text>
              <Text style={styles.heroSubtitleTa}>பாட்டி சமையல்</Text>
              <Text style={styles.heroSubtitleEn}>Thatha Thottam • Patti Samayal</Text>
            </View>

            <View style={styles.heroRightBtns}>
              <Pressable
                onPress={onOpenBookings}
                accessibilityRole="button"
                accessibilityLabel="Bookings and notifications"
                style={styles.heroIconBtn}
              >
                <AppIcon name="bell" size={17} color={GREEN_DEEP} strokeWidth={2.2} />
                <View style={styles.notifDot} />
              </Pressable>
              <Pressable
                onPress={() => onChangeLocale(locale === 'en' ? 'ta' : 'en')}
                accessibilityRole="button"
                accessibilityLabel="Switch language"
                style={styles.heroIconBtn}
              >
                <Text style={styles.langToggleText}>{locale === 'en' ? 'த' : 'EN'}</Text>
              </Pressable>
            </View>
          </View>
        </ImageBackground>

        {/* Solid Floating Split Search Pill */}
        <View style={styles.searchPillWrap}>
          <View style={styles.searchPill}>
            <Pressable
              onPress={() => setDistrictSheetOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Search by District"
              style={styles.searchHalf}
            >
              <AppIcon name="map-pin" size={17} color={GREEN_DEEP} strokeWidth={2.2} />
              <Text style={styles.searchText} numberOfLines={1}>
                {selectedDistrict
                  ? pickBilingualText(
                      { en: selectedDistrict.nameEn, ta: selectedDistrict.nameTa },
                      locale,
                    )
                  : locale === 'ta'
                    ? 'மாவட்டம் தேர்வு'
                    : 'Search by District'}
              </Text>
              <AppIcon name="chevron-down" size={14} color={TEXT_MUTED} strokeWidth={2.2} />
            </Pressable>

            <View style={styles.searchDivider} />

            <Pressable
              onPress={() =>
                onOpenExplore(selectedDistrictId ? { districtId: selectedDistrictId } : undefined)
              }
              accessibilityRole="button"
              accessibilityLabel="Search by Location"
              style={styles.searchHalf}
            >
              <AppIcon name="target" size={17} color={GREEN_DEEP} strokeWidth={2.2} />
              <Text style={styles.searchText} numberOfLines={1}>
                {locale === 'ta' ? 'இடம் தேடுக' : 'Search by Location'}
              </Text>
              <AppIcon name="chevron-down" size={14} color={TEXT_MUTED} strokeWidth={2.2} />
            </Pressable>
          </View>
        </View>

        {/* Solid Horizontal Category Chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {HOME_CATEGORY_PILLS.map((pill) => {
            const active = activePill === pill.id;
            return (
              <Pressable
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
                <Text style={[styles.chipLabel, active ? styles.chipLabelActive : styles.chipLabelInactive]}>
                  {locale === 'ta' ? pill.labelTa : pill.labelEn}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Verified Farms (100% live DB) */}
        <View style={styles.sectionBlock}>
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
            <View style={styles.statePad}>
              <LoadingView message="Loading verified farms..." />
            </View>
          ) : errorMsg ? (
            <View style={styles.statePad}>
              <ErrorState message={errorMsg} onRetry={() => void loadData(false)} />
            </View>
          ) : farms.length === 0 ? (
            <View style={styles.statePad}>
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
              contentContainerStyle={styles.horizontalList}
            >
              {farms.map((farm) => {
                const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const locationLabel =
                  farm.city?.trim() ||
                  pickBilingualText(
                    { en: farm.district.nameEn, ta: farm.district.nameTa },
                    locale,
                  );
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
                    style={styles.farmCard}
                  >
                    <FarmImage
                      url={coverUrl}
                      fallbackTitle={farmName}
                      height={212}
                      borderRadius={0}
                      style={styles.fillCard}
                    />

                    <View style={styles.heartWrap}>
                      <HeartToggleButton
                        liked={Boolean(likedIds[farm.id])}
                        farmName={farmName}
                        onPress={() => toggleLike(farm.id)}
                      />
                    </View>

                    <View style={styles.farmOverlay}>
                      <View style={styles.verifiedPill}>
                        <AppIcon name="shield-check" size={11} color="#1D6B42" strokeWidth={2.6} />
                        <Text style={styles.verifiedPillText} numberOfLines={1}>
                          {badgeText}
                        </Text>
                      </View>
                      <Text style={styles.farmCardTitle} numberOfLines={1}>
                        {farmName}
                      </Text>
                      <View style={styles.farmLocRow}>
                        <AppIcon name="map-pin" size={11} color="#FFFFFF" strokeWidth={2.2} />
                        <Text style={styles.farmLocText} numberOfLines={1}>
                          {locationLabel}
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>

        {/* Farm Events (100% live DB) */}
        <View style={styles.sectionBlock}>
          <SectionHeading
            icon="calendar"
            iconBg="#FEE4E2"
            iconColor="#B42318"
            title={locale === 'ta' ? 'பண்ணை நிகழ்வுகள்' : 'Farm Events'}
            subtitle={
              locale === 'ta'
                ? 'நமது பண்ணைகளில் தனித்துவமான அனுபவங்கள்'
                : 'Live festivals, feasts & rural games'
            }
            seeAllLabel={seeAllLabel}
            onSeeAll={() =>
              onOpenExplore({
                groupVisitSuitable: true,
                ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
              })
            }
          />
          {farmEvents.length > 0 ? (
            <EventCardRow
              events={farmEvents}
              locale={locale}
              onPressEvent={setSelectedEvent}
            />
          ) : (
            <Text style={styles.emptyInlineText}>
              No upcoming events in this district yet.
            </Text>
          )}
        </View>

        {/* Learn Farming (100% live DB WORKSHOP events) */}
        <View style={styles.sectionBlock}>
          <SectionHeading
            icon="leaf"
            iconBg="#E7EFE9"
            iconColor="#2E7D32"
            title={locale === 'ta' ? 'விவசாயம் கற்க' : 'Learn Farming'}
            subtitle={
              locale === 'ta'
                ? 'இயற்கை விவசாயம் கற்று, பயிற்சி பெறுங்கள்'
                : 'Live hands-on workshops & farm training'
            }
            seeAllLabel={seeAllLabel}
            onSeeAll={() =>
              onOpenExplore({
                search: 'organic',
                ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
              })
            }
          />
          {workshopEvents.length > 0 ? (
            <EventCardRow
              events={workshopEvents}
              locale={locale}
              onPressEvent={setSelectedEvent}
            />
          ) : (
            <Text style={styles.emptyInlineText}>
              No upcoming workshops in this district yet.
            </Text>
          )}
        </View>

        {/* Our Special Features (100% live DB group/stay farms) */}
        {specialFeatureFarms.length > 0 ? (
          <View style={styles.sectionBlock}>
            <SectionHeading
              icon="layers"
              iconBg="#EDE9FE"
              iconColor="#6D28D9"
              title={locale === 'ta' ? 'சிறப்பு அம்சங்கள்' : 'Farm Stays & Group Visits'}
              subtitle={
                locale === 'ta'
                  ? 'குடும்பம், நண்பர்கள் மற்றும் நிறுவன சந்திப்புகள்'
                  : 'Verified stays, dining & group hosts'
              }
              seeAllLabel={seeAllLabel}
              onSeeAll={() =>
                onOpenExplore({
                  hasFarmStay: true,
                  ...(selectedDistrictId ? { districtId: selectedDistrictId } : {}),
                })
              }
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalList}
            >
              {specialFeatureFarms.slice(0, 8).map((farm) => {
                const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
                const coverUrl = getCoverMediaUrl(farm);
                const tag = farm.hasFarmStay ? 'Farm Stay' : 'Group Host';
                return (
                  <Pressable
                    key={`feat-${farm.id}`}
                    onPress={() => onOpenFarm(farm.slug)}
                    style={styles.eventCard}
                  >
                    <FarmImage
                      url={coverUrl}
                      fallbackTitle={farmName}
                      height={148}
                      borderRadius={0}
                      style={styles.fillCard}
                    />
                    <View style={styles.eventDatePill}>
                      <Text style={styles.eventDateText}>{tag}</Text>
                    </View>
                    <View style={styles.eventOverlay}>
                      <Text style={styles.eventTitle} numberOfLines={2}>
                        {farmName}
                      </Text>
                      <Text style={styles.eventFarmName} numberOfLines={1}>
                        {farm.city || farm.district.nameEn}
                      </Text>
                    </View>
                  </Pressable>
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

                  {selectedEvent.highlights ? (
                    <View style={styles.modalHighlightsBox}>
                      <Text style={styles.modalHighlightsTitle}>Highlights</Text>
                      <Text style={styles.modalHighlightsText}>{selectedEvent.highlights}</Text>
                    </View>
                  ) : null}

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
  screen: { flex: 1, backgroundColor: BG_ALABASTER },
  scrollContent: { paddingBottom: 24 },
  flexOne: { flex: 1 },
  fillCard: { width: '100%', height: '100%' },

  heroBanner: { width: '100%', height: 170 },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 12,
  },
  heroIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: '#E5DED0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroRightBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  notifDot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#D92D20',
  },
  langToggleText: { color: GREEN_DEEP, fontSize: 12, fontWeight: '800' },
  heroBrandCenter: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  heroLeafBadge: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: 999,
    padding: 4,
    marginBottom: 2,
  },
  heroTitleTa: {
    color: GREEN_DEEP,
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 18,
    textAlign: 'center',
  },
  heroSubtitleTa: {
    color: '#B54708',
    fontSize: 12,
    fontWeight: '800',
    lineHeight: 16,
    textAlign: 'center',
  },
  heroSubtitleEn: {
    color: TEXT_DARK,
    fontSize: 10,
    fontWeight: '600',
    lineHeight: 13,
    textAlign: 'center',
  },

  searchPillWrap: {
    marginTop: -26,
    paddingHorizontal: 14,
    zIndex: 10,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: SURFACE_WHITE,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: BORDER_SUBTLE,
    paddingHorizontal: 8,
    paddingVertical: 10,
    shadowColor: '#0E2A19',
    shadowOpacity: 0.14,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  searchHalf: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  searchText: { flex: 1, color: TEXT_DARK, fontSize: 13, fontWeight: '600' },
  searchDivider: { width: 1, height: 24, backgroundColor: BORDER_SUBTLE },

  chipsRow: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 4, gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipActive: { backgroundColor: GREEN_DEEP, borderColor: GREEN_DEEP },
  chipInactive: { backgroundColor: SURFACE_WHITE, borderColor: BORDER_SUBTLE },
  chipLabel: { fontSize: 12, fontWeight: '700' },
  chipLabelActive: { color: '#FFFFFF' },
  chipLabelInactive: { color: TEXT_DARK },

  sectionBlock: { marginTop: 22, gap: 12 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    gap: 8,
  },
  sectionHeaderLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionIconTile: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { color: TEXT_DARK, fontSize: 17, fontWeight: '800' },
  sectionSubtitle: { color: TEXT_MUTED, fontSize: 12, marginTop: 1 },
  seeAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  seeAllText: { color: GREEN_DEEP, fontSize: 13, fontWeight: '700' },

  statePad: { paddingHorizontal: 14, paddingVertical: 12 },
  horizontalList: { paddingHorizontal: 14, gap: 12 },
  emptyInlineText: { paddingHorizontal: 14, color: TEXT_MUTED, fontSize: 13 },

  farmCard: {
    width: 168,
    height: 212,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: SURFACE_WHITE,
    borderWidth: 1,
    borderColor: BORDER_SUBTLE,
  },
  heartWrap: { position: 'absolute', top: 10, right: 10 },
  heartBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.4)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  farmOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(12, 24, 16, 0.72)',
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 10,
  },
  verifiedPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: SURFACE_WHITE,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginBottom: 6,
  },
  verifiedPillText: { color: TEXT_DARK, fontSize: 10, fontWeight: '700' },
  farmCardTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  farmLocRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  farmLocText: { color: 'rgba(255,255,255,0.92)', fontSize: 11, fontWeight: '500', flex: 1 },

  eventCard: {
    width: 138,
    height: 148,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: SURFACE_WHITE,
    borderWidth: 1,
    borderColor: BORDER_SUBTLE,
  },
  eventDatePill: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: SURFACE_WHITE,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  eventDateText: { color: GREEN_DEEP, fontSize: 10, fontWeight: '700' },
  eventOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(12, 24, 16, 0.72)',
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  eventTitle: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', lineHeight: 15 },
  eventFarmName: { color: 'rgba(255,255,255,0.85)', fontSize: 10, marginTop: 2 },

  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.52)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    maxHeight: '86%',
    backgroundColor: SURFACE_WHITE,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  modalCloseBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBody: { padding: 16, paddingBottom: 28, gap: 10 },
  modalMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  modalCatPill: {
    backgroundColor: '#E7EFE9',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modalCatText: { color: GREEN_DEEP, fontSize: 11, fontWeight: '700' },
  modalDateText: { color: TEXT_MUTED, fontSize: 12, fontWeight: '500' },
  modalTitle: { color: TEXT_DARK, fontSize: 20, fontWeight: '800' },
  modalFarmSub: { color: GREEN_DEEP, fontSize: 13, fontWeight: '600' },
  modalDesc: { color: '#3E4841', fontSize: 14, lineHeight: 20 },
  modalInfoBox: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: BG_ALABASTER,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: BORDER_SUBTLE,
    padding: 12,
  },
  modalInfoLabel: { color: TEXT_MUTED, fontSize: 11 },
  modalInfoVal: { color: TEXT_DARK, fontSize: 14, fontWeight: '700', marginTop: 2 },
  modalHighlightsBox: {
    backgroundColor: '#E7EFE9',
    borderRadius: 12,
    padding: 12,
    gap: 3,
  },
  modalHighlightsTitle: { color: GREEN_DEEP, fontSize: 12, fontWeight: '700' },
  modalHighlightsText: { color: TEXT_DARK, fontSize: 13 },
  modalBtnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  modalPrimaryBtn: {
    flex: 1,
    backgroundColor: GREEN_DEEP,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  modalSecondaryBtn: {
    backgroundColor: BG_ALABASTER,
    borderWidth: 1,
    borderColor: BORDER_SUBTLE,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSecondaryBtnText: { color: GREEN_DEEP, fontSize: 14, fontWeight: '700' },
});
