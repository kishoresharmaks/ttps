import {
  FARM_EVENT_CATEGORY_LABELS,
  FarmEventDto,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import * as Clipboard from 'expo-clipboard';
import { useCallback, useEffect, useState } from 'react';
import {
  Dimensions,
  Linking,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FarmImage } from '../components/FarmImage';
import { AppButton, AppIcon, AppText, ErrorState, LoadingView } from '../components/ui';
import {
  MobileCommercialTerms,
  MobileExperienceItem,
  MobileFarmDetail,
  MobileReviewsResponse,
  buildGoogleMapsDirectionsUrl,
  buildPhoneCallUrl,
  buildWhatsAppUrl,
  fetchMobileFarmAvailability,
  fetchMobileFarmBySlug,
  fetchMobileFarmReviews,
  fetchMobilePublicEvents,
  getMobileWebBaseUrl,
  resolveMobileMediaUrl,
  trackMobileEvent,
} from '../mobile-api';
import { colors, radius, sizes, spacing } from '../theme';

export interface FarmDetailsScreenProps {
  slug: string;
  locale: SupportedLocale;
  onBack: () => void;
  onBookExperience: (experienceId?: string) => void;
}

function isSafeWebsiteUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function FarmDetailsScreen({
  slug,
  locale,
  onBack,
  onBookExperience,
}: FarmDetailsScreenProps) {
  const t = getTranslations(locale);
  const insets = useSafeAreaInsets();
  const windowWidth = Dimensions.get('window').width;

  const [farm, setFarm] = useState<MobileFarmDetail | null>(null);
  const [experiences, setExperiences] = useState<MobileExperienceItem[]>([]);
  const [commercialTerms, setCommercialTerms] = useState<MobileCommercialTerms | null>(null);
  const [reviewsData, setReviewsData] = useState<MobileReviewsResponse>({
    total: 0,
    averageRating: null,
    reviews: [],
  });
  const [farmEvents, setFarmEvents] = useState<FarmEventDto[]>([]);
  const [selectedEvent, setSelectedEvent] = useState<FarmEventDto | null>(null);
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const loadFarm = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [detail, avail, revs] = await Promise.all([
        fetchMobileFarmBySlug(slug),
        fetchMobileFarmAvailability(slug),
        fetchMobileFarmReviews(slug),
      ]);
      setFarm(detail);
      setExperiences(avail.experiences);
      setCommercialTerms(avail.commercialTerms ?? null);
      setReviewsData(revs);
      void fetchMobilePublicEvents({ farmId: detail.id, limit: 12 })
        .then(setFarmEvents)
        .catch(() => setFarmEvents([]));
      trackMobileEvent({
        eventType: 'farm_profile_viewed',
        farmId: detail.id,
        districtId: detail.district.id,
        locale,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load farm details');
    } finally {
      setLoading(false);
    }
  }, [slug, locale]);

  useEffect(() => {
    void loadFarm();
  }, [loadFarm]);

  async function handleCopyUrl(currentFarm: MobileFarmDetail) {
    const url = `${getMobileWebBaseUrl()}/${locale}/farms/${encodeURIComponent(currentFarm.slug)}`;
    await Clipboard.setStringAsync(url).catch(() => {});
    setCopiedMsg(locale === 'ta' ? 'இணைப்பு நகலெடுக்கப்பட்டது' : 'Link copied to share');
  }

  async function handleShare(currentFarm: MobileFarmDetail) {
    const farmName = pickBilingualText({ en: currentFarm.name, ta: currentFarm.nameTa }, locale);
    const districtName = pickBilingualText(
      { en: currentFarm.district.nameEn, ta: currentFarm.district.nameTa },
      locale,
    );
    trackMobileEvent({
      eventType: 'share_clicked',
      farmId: currentFarm.id,
      districtId: currentFarm.district.id,
      locale,
    });
    await Share.share({
      title: farmName,
      message: `${farmName} — ${districtName}`,
    }).catch(() => {});
  }

  function handleGalleryScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const idx = Math.round(event.nativeEvent.contentOffset.x / Math.max(windowWidth, 1));
    setActivePhotoIndex(idx);
  }

  const lowestPricePaise = experiences.reduce<number | null>(
    (min, exp) => (min === null || exp.pricePerPersonPaise < min ? exp.pricePerPersonPaise : min),
    null,
  );
  const bottomBarHeight = experiences.length > 0 ? 78 + Math.max(insets.bottom, 12) : 0;

  if (loading) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="dark-content" />
        <View style={[styles.heroControls, { top: Math.max(insets.top, 12) }]}>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.circleGlassBtn}
          >
            <View style={styles.flipIcon}>
              <AppIcon name="chevron-right" size={20} color="#133822" strokeWidth={2.5} />
            </View>
          </Pressable>
        </View>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <LoadingView message={locale === 'ta' ? 'பண்ணை விவரங்களைத் திறக்கிறது...' : 'Loading farm story...'} />
        </View>
      </View>
    );
  }

  if (error || !farm) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="dark-content" />
        <View style={[styles.heroControls, { top: Math.max(insets.top, 12) }]}>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.circleGlassBtn}
          >
            <View style={styles.flipIcon}>
              <AppIcon name="chevron-right" size={20} color="#133822" strokeWidth={2.5} />
            </View>
          </Pressable>
        </View>
        <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
          <ErrorState message={error ?? 'Unable to load farm details'} onRetry={() => void loadFarm()} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />

      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ paddingBottom: Math.max(bottomBarHeight + 24, 36) }}
      >
        {/* Full-bleed Bright Photo Gallery (no top shade) */}
        <View style={styles.heroWrap}>
          {farm && farm.media.length > 0 ? (
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              onMomentumScrollEnd={handleGalleryScroll}
            >
              {farm.media.map((photo, index) => (
                <Pressable
                  key={photo.id}
                  onPress={() => {
                    setActivePhotoIndex(index);
                    setViewerOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`View photo ${index + 1} full screen`}
                  style={{ width: windowWidth }}
                >
                  <FarmImage
                    url={photo.url}
                    fallbackTitle={`${farm.name} photo ${index + 1}`}
                    height={360}
                    borderRadius={0}
                  />
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <FarmImage
              url={null}
              fallbackTitle={farm?.name ?? 'Tamil Nadu Farm'}
              height={320}
              borderRadius={0}
            />
          )}

          {/* Floating Back Control Only — Clean & Unobstructed */}
          <View style={[styles.heroControls, { top: Math.max(insets.top, 12) }]}>
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={styles.circleGlassBtn}
            >
              <View style={styles.flipIcon}>
                <AppIcon name="chevron-right" size={20} color="#133822" strokeWidth={2.5} />
              </View>
            </Pressable>
          </View>

          {farm && farm.media.length > 1 ? (
            <View style={styles.photoFooterRow} pointerEvents="none">
              <View style={styles.dotsRow}>
                {farm.media.map((photo, idx) => (
                  <View
                    key={photo.id}
                    style={[
                      styles.photoDot,
                      idx === activePhotoIndex ? styles.photoDotActive : undefined,
                    ]}
                  />
                ))}
              </View>
              <View style={styles.photoCounterPill}>
                <Text style={styles.photoCounterText}>
                  {Math.min(activePhotoIndex + 1, farm.media.length)} / {farm.media.length}
                </Text>
              </View>
            </View>
          ) : null}
        </View>

        {/* Curved Warm Alabaster Sheet */}
        <View style={styles.sheet}>
          {loading ? <LoadingView message="Loading this farm..." /> : null}
          {!loading && error ? <ErrorState message={error} onRetry={() => void loadFarm()} /> : null}

          {!loading && !error && farm ? (
            <>
              {/* Badges */}
              <View style={styles.badgeRow}>
                <View style={styles.verifiedBadge}>
                  <AppIcon
                    name="shield-check"
                    size={13}
                    color={colors.deepHarvestGreen}
                    strokeWidth={2.3}
                  />
                  <AppText variant="caption" color="deepHarvestGreen">
                    {locale === 'ta' ? 'சரிபார்க்கப்பட்டது' : 'Verified Farm'}
                  </AppText>
                </View>

                {farm.category ? (
                  <View style={styles.softBadge}>
                    <AppText variant="caption" color="deepHarvestGreen">
                      {pickBilingualText(
                        { en: farm.category.labelEn, ta: farm.category.labelTa },
                        locale,
                      )}
                    </AppText>
                  </View>
                ) : null}

                {farm.partnerType === 'INDEPENDENT' ? (
                  <View style={styles.accentBadge}>
                    <AppText variant="caption" color="terracottaAccent">
                      {farm.partnerProfile?.businessBrandName ||
                        farm.partnerBrandName ||
                        'Independent Partner'}
                    </AppText>
                  </View>
                ) : farm.partnerType === 'FRANCHISE' ? (
                  <View style={styles.accentBadge}>
                    <AppText variant="caption" color="terracottaAccent">
                      {farm.partnerBrandName || 'TTPS Franchise'}
                    </AppText>
                  </View>
                ) : null}
              </View>

              {/* Title & Location */}
              <View style={styles.titleBlock}>
                <AppText variant="h1" color="deepHarvestGreen" style={styles.farmTitle}>
                  {pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale)}
                </AppText>

                <View style={styles.inlineIconRow}>
                  <AppIcon
                    name="map-pin"
                    size={15}
                    color={colors.terracottaAccent}
                    strokeWidth={2.2}
                  />
                  <AppText variant="bodySmall" color="textSecondary" style={styles.flexOne}>
                    {[
                      farm.villageArea,
                      farm.city,
                      farm.taluk,
                      pickBilingualText(
                        { en: farm.district.nameEn, ta: farm.district.nameTa },
                        locale,
                      ),
                      farm.pincode,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </AppText>
                </View>

                {farm.farmerDisplayName ? (
                  <View style={styles.hostRow}>
                    <View style={styles.hostAvatar}>
                      <AppIcon name="user" size={14} color={colors.deepHarvestGreen} strokeWidth={2.2} />
                    </View>
                    <AppText variant="bodySmall" color="textPrimary">
                      {locale === 'ta'
                        ? `விருந்தோம்பல்: ${farm.farmerDisplayName}`
                        : `Hosted warmly by ${farm.farmerDisplayName}`}
                    </AppText>
                  </View>
                ) : null}
              </View>

              {/* Story & About */}
              <View style={styles.sectionBlock}>
                <AppText variant="body" color="textPrimary" style={styles.bodyCopy}>
                  {pickBilingualText({ en: farm.description, ta: farm.descriptionTa }, locale) ||
                    t.mobile.subtitle}
                </AppText>

                {farm.story || farm.storyTa ? (
                  <View style={styles.storyQuoteCard}>
                    <AppIcon name="leaf" size={16} color={colors.deepHarvestGreen} strokeWidth={2} />
                    <AppText variant="bodySmall" color="textSecondary" style={styles.storyQuoteText}>
                      {pickBilingualText({ en: farm.story, ta: farm.storyTa }, locale)}
                    </AppText>
                  </View>
                ) : null}

                {isSafeWebsiteUrl(farm.partnerProfile?.websiteUrl) ? (
                  <AppButton
                    label={locale === 'ta' ? 'பங்குதாரர் இணையதளம்' : 'Visit Partner Website'}
                    variant="outline"
                    onPress={() =>
                      void Linking.openURL(isSafeWebsiteUrl(farm.partnerProfile?.websiteUrl)!)
                    }
                  />
                ) : null}
              </View>

              {/* Direct Contact Actions */}
              <View style={styles.contactCard}>
                <AppText variant="label" color="deepHarvestGreen">
                  {locale === 'ta' ? 'நேரடியாகத் தொடர்பு கொள்ள' : 'Talk to the Farm Host'}
                </AppText>
                <View style={styles.contactRow}>
                  {farm.publicContactPhone ? (
                    <Pressable
                      onPress={() => {
                        trackMobileEvent({
                          eventType: 'call_clicked',
                          farmId: farm.id,
                          districtId: farm.district.id,
                          locale,
                        });
                        void Linking.openURL(buildPhoneCallUrl(farm.publicContactPhone!));
                      }}
                      accessibilityRole="button"
                      style={[styles.contactPill, styles.contactPillPrimary]}
                    >
                      <AppText variant="label" color="textOnPrimary">
                        {t.web.callAction}
                      </AppText>
                    </Pressable>
                  ) : null}
                  {farm.publicContactWhatsapp ? (
                    <Pressable
                      onPress={() => {
                        trackMobileEvent({
                          eventType: 'whatsapp_clicked',
                          farmId: farm.id,
                          districtId: farm.district.id,
                          locale,
                        });
                        void Linking.openURL(buildWhatsAppUrl(farm.publicContactWhatsapp!));
                      }}
                      accessibilityRole="button"
                      style={[styles.contactPill, styles.contactPillAccent]}
                    >
                      <AppText variant="label" color="textOnPrimary">
                        {t.web.whatsappAction}
                      </AppText>
                    </Pressable>
                  ) : null}
                </View>
                <View style={styles.contactRow}>
                  {farm.latitude !== null && farm.longitude !== null ? (
                    <Pressable
                      onPress={() => {
                        trackMobileEvent({
                          eventType: 'directions_clicked',
                          farmId: farm.id,
                          districtId: farm.district.id,
                          locale,
                        });
                        void Linking.openURL(
                          buildGoogleMapsDirectionsUrl(farm.latitude!, farm.longitude!),
                        );
                      }}
                      accessibilityRole="button"
                      style={styles.contactPillOutline}
                    >
                      <AppIcon name="map-pin" size={14} color={colors.deepHarvestGreen} strokeWidth={2.2} />
                      <AppText variant="caption" color="deepHarvestGreen">
                        {t.web.directionsAction}
                      </AppText>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => void handleShare(farm)}
                    accessibilityRole="button"
                    style={styles.contactPillOutline}
                  >
                    <AppText variant="caption" color="deepHarvestGreen">
                      {t.web.shareAction}
                    </AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => void handleCopyUrl(farm)}
                    accessibilityRole="button"
                    style={styles.contactPillOutline}
                  >
                    <AppText variant="caption" color="deepHarvestGreen">
                      {locale === 'ta' ? 'இணைப்பை நகலெடு' : 'Copy Link'}
                    </AppText>
                  </Pressable>
                </View>
                {copiedMsg ? (
                  <AppText variant="caption" color="success">
                    {copiedMsg}
                  </AppText>
                ) : null}
              </View>

              {/* Experiences */}
              {experiences.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <AppText variant="h2" color="deepHarvestGreen">
                    {locale === 'ta' ? 'அனுபவங்கள்' : 'Choose Your Experience'}
                  </AppText>
                  {experiences.map((exp) => (
                    <Pressable
                      key={exp.id}
                      onPress={() => onBookExperience(exp.id)}
                      accessibilityRole="button"
                      style={styles.experienceCard}
                    >
                      <View style={styles.expHeaderRow}>
                        <AppText variant="h3" color="deepHarvestGreen" style={styles.flexOne}>
                          {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)}
                        </AppText>
                        <View style={styles.pricePill}>
                          <Text style={styles.pricePillText}>
                            ₹{(exp.pricePerPersonPaise / 100).toFixed(0)}
                          </Text>
                        </View>
                      </View>
                      <AppText variant="caption" color="textMuted">
                        {locale === 'ta' ? 'ஒரு நபருக்கு' : 'per guest'} · {exp.durationMinutes}{' '}
                        {locale === 'ta' ? 'நிமிடங்கள்' : 'mins'}
                        {exp.minGuests ? ` · ${exp.minGuests}` : ''}
                        {exp.maxGuests ? `–${exp.maxGuests} guests` : ''}
                      </AppText>
                      {exp.descriptionEn || exp.descriptionTa ? (
                        <AppText variant="bodySmall" color="textSecondary">
                          {pickBilingualText(
                            { en: exp.descriptionEn ?? null, ta: exp.descriptionTa ?? null },
                            locale,
                          )}
                        </AppText>
                      ) : null}
                      {exp.seasonalNotes ? (
                        <AppText variant="caption" color="terracottaAccent">
                          {exp.seasonalNotes}
                        </AppText>
                      ) : null}
                      <View style={styles.expCtaRow}>
                        <AppText variant="label" color="deepHarvestGreen">
                          {locale === 'ta' ? 'தேதிகளைப் பார்க்க' : 'See open dates'}
                        </AppText>
                        <AppIcon
                          name="arrow-right"
                          size={15}
                          color={colors.deepHarvestGreen}
                          strokeWidth={2.3}
                        />
                      </View>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {/* What's Waiting for You (Activities, Dining, Amenities) */}
              {farm.activities.length > 0 ||
              farm.facilities.length > 0 ||
              farm.foodItems.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <AppText variant="h2" color="deepHarvestGreen">
                    {locale === 'ta' ? 'உங்களுக்காகக் காத்திருப்பது' : "What's Waiting for You"}
                  </AppText>

                  {farm.activities.length > 0 ? (
                    <View style={styles.chipGroup}>
                      <View style={styles.inlineIconRow}>
                        <AppIcon name="sparkles" size={15} color={colors.deepHarvestGreen} strokeWidth={2.1} />
                        <AppText variant="label" color="deepHarvestGreen">
                          {locale === 'ta' ? 'செயல்பாடுகள்' : 'Farm Activities'}
                        </AppText>
                      </View>
                      <View style={styles.pillWrap}>
                        {farm.activities.map((act) => (
                          <View key={act.id} style={styles.featureChip}>
                            <AppText variant="caption" color="textPrimary">
                              {pickBilingualText({ en: act.nameEn, ta: act.nameTa }, locale)}
                            </AppText>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  {farm.foodItems.length > 0 ? (
                    <View style={styles.chipGroup}>
                      <View style={styles.inlineIconRow}>
                        <AppIcon name="utensils" size={15} color={colors.terracottaAccent} strokeWidth={2.1} />
                        <AppText variant="label" color="deepHarvestGreen">
                          {locale === 'ta' ? 'கிராமத்து உணவு' : 'From the Kitchen'}
                        </AppText>
                      </View>
                      <View style={styles.pillWrap}>
                        {farm.foodItems.map((food) => (
                          <View key={food.id} style={styles.foodChip}>
                            <AppText variant="caption" color="textPrimary">
                              {pickBilingualText({ en: food.nameEn, ta: food.nameTa }, locale)}
                              {food.mealType ? ` · ${food.mealType}` : ''}
                            </AppText>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}

                  {farm.facilities.length > 0 ? (
                    <View style={styles.chipGroup}>
                      <View style={styles.inlineIconRow}>
                        <AppIcon name="check-circle" size={15} color={colors.deepHarvestGreen} strokeWidth={2.1} />
                        <AppText variant="label" color="deepHarvestGreen">
                          {locale === 'ta' ? 'வசதிகள்' : 'Amenities & Comfort'}
                        </AppText>
                      </View>
                      <View style={styles.pillWrap}>
                        {farm.facilities.map((fac) => (
                          <View key={fac.id} style={styles.featureChip}>
                            <AppText variant="caption" color="textPrimary">
                              {pickBilingualText({ en: fac.nameEn, ta: fac.nameTa }, locale)}
                            </AppText>
                          </View>
                        ))}
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {/* Good to Know */}
              <View style={styles.infoCard}>
                <View style={styles.inlineIconRow}>
                  <AppIcon name="shield-check" size={16} color={colors.deepHarvestGreen} strokeWidth={2.2} />
                  <AppText variant="h3" color="deepHarvestGreen">
                    {locale === 'ta' ? 'தெரிந்து கொள்ள வேண்டியவை' : 'Good to Know'}
                  </AppText>
                </View>
                {farm.address ? (
                  <AppText variant="bodySmall" color="textPrimary">
                    {farm.address}
                  </AppText>
                ) : null}
                {farm.roadAccessInfo ? (
                  <AppText variant="bodySmall" color="textSecondary">
                    Road access: {farm.roadAccessInfo}
                  </AppText>
                ) : null}
                {farm.parkingInfo ? (
                  <AppText variant="bodySmall" color="textSecondary">
                    Parking: {farm.parkingInfo}
                  </AppText>
                ) : null}
                {farm.approvedCapacity !== null ? (
                  <AppText variant="bodySmall" color="textPrimary">
                    Capacity: up to {farm.approvedCapacity} guests ({t.web.capacityNotice})
                  </AppText>
                ) : null}
                {commercialTerms ? (
                  <AppText variant="caption" color="textMuted">
                    Free cancellation up to {commercialTerms.fullRefundNoticeHours}h before your
                    visit; {Math.round(commercialTerms.partialRefundBps / 100)}% refund up to{' '}
                    {commercialTerms.partialRefundNoticeHours}h before.
                  </AppText>
                ) : null}
              </View>

              {/* Upcoming Events at This Farm */}
              {farmEvents.length > 0 ? (
                <View style={styles.sectionBlock}>
                  <AppText variant="h2" color="deepHarvestGreen">
                    {locale === 'ta' ? 'வரவிருக்கும் நிகழ்வுகள்' : 'Upcoming Events at This Farm'}
                  </AppText>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.eventsScroll}
                  >
                    {farmEvents.map((ev) => {
                      const evTitle = pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale);
                      const imgUrl = ev.imageUrl ? resolveMobileMediaUrl(ev.imageUrl) : null;
                      return (
                        <Pressable
                          key={ev.id}
                          onPress={() => setSelectedEvent(ev)}
                          style={styles.eventCard}
                        >
                          <FarmImage
                            url={imgUrl}
                            fallbackTitle={evTitle}
                            height={116}
                            borderRadius={0}
                          />
                          <View style={styles.eventDatePill}>
                            <Text style={styles.eventDateText}>{ev.eventDate}</Text>
                          </View>
                          <View style={styles.eventCardBody}>
                            <Text style={styles.eventCatText} numberOfLines={1}>
                              {pickBilingualText(FARM_EVENT_CATEGORY_LABELS[ev.category], locale)}
                            </Text>
                            <Text style={styles.eventCardTitle} numberOfLines={2}>
                              {evTitle}
                            </Text>
                            {ev.entryFeePaise !== null ? (
                              <Text style={styles.eventFeeText}>
                                {ev.entryFeePaise === 0
                                  ? 'Free Entry'
                                  : `₹${Math.round(ev.entryFeePaise / 100)} / person`}
                              </Text>
                            ) : null}
                          </View>
                        </Pressable>
                      );
                    })}
                  </ScrollView>

                  <Modal
                    visible={Boolean(selectedEvent)}
                    transparent
                    animationType="slide"
                    onRequestClose={() => setSelectedEvent(null)}
                  >
                    <View style={styles.evModalBackdrop}>
                      {selectedEvent ? (
                        <View style={styles.evModalSheet}>
                          <ScrollView>
                            <View>
                              <FarmImage
                                url={
                                  selectedEvent.imageUrl
                                    ? resolveMobileMediaUrl(selectedEvent.imageUrl)
                                    : null
                                }
                                fallbackTitle={selectedEvent.titleEn}
                                height={200}
                                borderRadius={0}
                              />
                              <Pressable
                                onPress={() => setSelectedEvent(null)}
                                style={styles.evModalClose}
                              >
                                <AppIcon name="x" size={18} color="#FFFFFF" strokeWidth={2.4} />
                              </Pressable>
                            </View>
                            <View style={styles.evModalBody}>
                              <Text style={styles.evModalCat}>
                                {pickBilingualText(
                                  FARM_EVENT_CATEGORY_LABELS[selectedEvent.category],
                                  locale,
                                )}
                                {' · '}
                                {selectedEvent.eventDate}
                                {selectedEvent.startTime ? ` · ${selectedEvent.startTime}` : ''}
                              </Text>
                              <Text style={styles.evModalTitle}>
                                {pickBilingualText(
                                  { en: selectedEvent.titleEn, ta: selectedEvent.titleTa },
                                  locale,
                                )}
                              </Text>
                              <Text style={styles.evModalDesc}>
                                {pickBilingualText(
                                  {
                                    en: selectedEvent.descriptionEn,
                                    ta: selectedEvent.descriptionTa,
                                  },
                                  locale,
                                )}
                              </Text>
                              {selectedEvent.highlights ? (
                                <View style={styles.evModalHighlights}>
                                  <Text style={styles.evModalHighlightsText}>
                                    {selectedEvent.highlights}
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                          </ScrollView>
                        </View>
                      ) : null}
                    </View>
                  </Modal>
                </View>
              ) : null}

              {/* Verified Reviews */}
              {reviewsData.total > 0 ? (
                <View style={styles.sectionBlock}>
                  <AppText variant="h2" color="deepHarvestGreen">
                    Guest Stories ({reviewsData.total} · ★ {reviewsData.averageRating ?? '-'})
                  </AppText>
                  {reviewsData.reviews.slice(0, 5).map((r) => (
                    <View key={r.id} style={styles.reviewCard}>
                      <AppText variant="label" color="terracottaAccent">
                        ★ {r.rating}/5 · {r.reviewerName}
                      </AppText>
                      <AppText variant="bodySmall" color="textPrimary">
                        {r.comment || 'Enjoyed a wonderful visit.'}
                      </AppText>
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>

      {/* Full-Screen Photo Lightbox Modal */}
      {farm && farm.media.length > 0 ? (
        <Modal
          visible={viewerOpen}
          transparent={false}
          animationType="fade"
          onRequestClose={() => setViewerOpen(false)}
        >
          <View style={styles.viewerRoot}>
            <StatusBar barStyle="light-content" />
            <View style={[styles.viewerTopBar, { top: Math.max(insets.top, 14) }]}>
              <Text style={styles.viewerCounter}>
                {Math.min(activePhotoIndex + 1, farm.media.length)} / {farm.media.length}
              </Text>
              <Pressable
                onPress={() => setViewerOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close photo viewer"
                style={styles.viewerCloseBtn}
              >
                <AppIcon name="x" size={20} color="#FFFFFF" strokeWidth={2.4} />
              </Pressable>
            </View>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              contentOffset={{ x: activePhotoIndex * windowWidth, y: 0 }}
              onMomentumScrollEnd={handleGalleryScroll}
              contentContainerStyle={styles.viewerScrollContent}
            >
              {farm.media.map((photo, index) => (
                <View key={photo.id} style={[styles.viewerSlide, { width: windowWidth }]}>
                  <FarmImage
                    url={photo.url}
                    fallbackTitle={`${farm.name} photo ${index + 1}`}
                    height={Math.round(Dimensions.get('window').height * 0.62)}
                    borderRadius={0}
                  />
                </View>
              ))}
            </ScrollView>
          </View>
        </Modal>
      ) : null}
      {/* Sticky Bottom Reserve Bar */}
      {!loading && !error && farm && experiences.length > 0 ? (
        <View style={[styles.stickyBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View>
            <AppText variant="caption" color="textMuted">
              {locale === 'ta' ? 'ஆரம்பக் கட்டணம்' : 'Starting from'}
            </AppText>
            <AppText variant="h2" color="deepHarvestGreen">
              ₹{((lowestPricePaise ?? 0) / 100).toFixed(0)}
              <Text style={styles.perGuestInline}>
                {locale === 'ta' ? ' / நபர்' : ' / guest'}
              </Text>
            </AppText>
          </View>
          <Pressable
            onPress={() => onBookExperience(experiences[0]?.id)}
            accessibilityRole="button"
            style={styles.reserveCta}
          >
            <Text style={styles.reserveCtaText}>
              {locale === 'ta' ? 'முன்பதிவு செய்ய' : 'Reserve Visit'}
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
  heroWrap: { position: 'relative', backgroundColor: colors.deepHarvestGreen },
  heroControls: {
    position: 'absolute',
    left: 16,
    flexDirection: 'row',
    zIndex: 10,
  },
  circleGlassBtn: {
    width: 42,
    height: 42,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(250, 249, 246, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(19, 56, 34, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  flipIcon: { transform: [{ rotate: '180deg' }] },
  photoFooterRow: {
    position: 'absolute',
    left: 18,
    right: 18,
    bottom: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dotsRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  photoDot: {
    width: 7,
    height: 7,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  photoDotActive: {
    width: 20,
    backgroundColor: '#FFFFFF',
  },
  photoCounterPill: {
    backgroundColor: 'rgba(19, 56, 34, 0.72)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  photoCounterText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  viewerRoot: { flex: 1, backgroundColor: '#0B120E', justifyContent: 'center' },
  viewerTopBar: {
    position: 'absolute',
    left: 18,
    right: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 20,
  },
  viewerCounter: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  viewerCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerScrollContent: { alignItems: 'center' },
  viewerSlide: { justifyContent: 'center' },
  sheet: {
    marginTop: -28,
    backgroundColor: colors.warmAlabaster,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingHorizontal: 18,
    paddingTop: 22,
    gap: 20,
  },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.softSage,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  softBadge: {
    backgroundColor: colors.surfaceTint,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  accentBadge: {
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(212, 101, 47, 0.25)',
  },
  titleBlock: { gap: 8 },
  farmTitle: { fontSize: 27, lineHeight: 33 },
  inlineIconRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 },
  hostAvatar: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.softSage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionBlock: { gap: 10 },
  bodyCopy: { lineHeight: 23 },
  storyQuoteCard: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: colors.sandSurface,
    borderRadius: 16,
    padding: 14,
    borderLeftWidth: 3,
    borderLeftColor: colors.deepHarvestGreen,
  },
  storyQuoteText: { flex: 1, lineHeight: 21, fontStyle: 'italic' },
  contactCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 10,
  },
  contactRow: { flexDirection: 'row', gap: 8 },
  contactPill: {
    flex: 1,
    minHeight: sizes.minTouchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  contactPillPrimary: { backgroundColor: colors.deepHarvestGreen },
  contactPillAccent: { backgroundColor: colors.terracottaAccent },
  contactPillOutline: {
    flex: 1,
    minHeight: 40,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.warmAlabaster,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  experienceCard: {
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 6,
  },
  expHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pricePill: {
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 4,
  },
  pricePillText: { color: colors.terracottaAccent, fontSize: 13, fontWeight: '800' },
  expCtaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  chipGroup: { gap: 8 },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  featureChip: {
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  foodChip: {
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(212, 101, 47, 0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  infoCard: {
    backgroundColor: colors.sandSurface,
    borderRadius: 20,
    padding: 16,
    gap: 8,
  },
  reviewCard: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 4,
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
  perGuestInline: { fontSize: 13, fontWeight: '500', color: colors.textMuted },
  reserveCta: {
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.deepHarvestGreen,
    paddingHorizontal: 22,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reserveCtaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  flexOne: { flex: 1 },
  eventsScroll: { gap: 12, paddingVertical: 4 },
  eventCard: {
    width: 210,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5DED0',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  eventDatePill: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  eventDateText: { color: colors.deepHarvestGreen, fontSize: 10, fontWeight: '700' },
  eventCardBody: { padding: 10, gap: 3 },
  eventCatText: { color: '#518A36', fontSize: 10, fontWeight: '700', textTransform: 'uppercase' },
  eventCardTitle: { color: '#18241C', fontSize: 14, fontWeight: '700', lineHeight: 18 },
  eventFeeText: { color: '#68736B', fontSize: 12, fontWeight: '600', marginTop: 2 },
  evModalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.52)', justifyContent: 'flex-end' },
  evModalSheet: {
    maxHeight: '82%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
  evModalClose: {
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
  evModalBody: { padding: 16, paddingBottom: 28, gap: 8 },
  evModalCat: { color: '#518A36', fontSize: 12, fontWeight: '700' },
  evModalTitle: { color: '#18241C', fontSize: 20, fontWeight: '800' },
  evModalDesc: { color: '#3E4841', fontSize: 14, lineHeight: 20 },
  evModalHighlights: { backgroundColor: '#E7EFE9', borderRadius: 12, padding: 12 },
  evModalHighlightsText: { color: '#133822', fontSize: 13, fontWeight: '600' },
});
