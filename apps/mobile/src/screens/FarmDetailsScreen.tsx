import {
  FARM_EVENT_CATEGORY_LABELS,
  FarmEventDto,
  SupportedLocale,
  getTranslations,
  pickBilingualText,
} from '@ttps/shared';
import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Linking,
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FarmImage } from '../components/FarmImage';
import { AppIcon, ErrorState, LoadingView } from '../components/ui';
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
  hasMobileTokenStorage,
  resolveMobileMediaUrl,
  submitMobileFarmLead,
  trackMobileEvent,
} from '../mobile-api';

export interface FarmDetailsScreenProps {
  slug: string;
  locale: SupportedLocale;
  onBack: () => void;
  onBookExperience: (experienceId?: string) => void;
  onOpenFarmer?: (farmerId: string) => void;
}

const CANVAS_GROUPED = '#F5F4F0';
const FOREST_GREEN = '#244B35';
const FOREST_SOFT = '#EBF2ED';
const CANVAS_WHITE = '#FFFFFF';
const CREAM_SOFT = '#FAF6EE';
const CREAM_BORDER = '#EDE4D3';
const TEXT_PRIMARY = '#18241C';
const TEXT_SECONDARY = '#5C6760';
const HAIRLINE = '#ECE9E2';

function isSafeWebsiteUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function SpringButton({
  children,
  onPress,
  style,
  containerStyle,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  onPress: () => void;
  style?: object | Array<object | undefined>;
  containerStyle?: object | Array<object | undefined>;
  accessibilityLabel?: string;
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
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={containerStyle}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

export function FarmDetailsScreen({
  slug,
  locale,
  onBack,
  onBookExperience,
  onOpenFarmer,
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
  const [showFullAbout, setShowFullAbout] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [guestModalAction, setGuestModalAction] = useState<'call' | 'whatsapp' | null>(null);
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestLocation, setGuestLocation] = useState('');
  const [guestError, setGuestError] = useState<string | null>(null);
  const [guestSubmitting, setGuestSubmitting] = useState(false);

  const GUEST_STORE_KEY = 'ttps_guest_lead_contact';

  const openExternalContact = useCallback(
    (kind: 'call' | 'whatsapp') => {
      if (!farm) return;
      if (kind === 'call' && farm.publicContactPhone) {
        void Linking.openURL(buildPhoneCallUrl(farm.publicContactPhone));
      } else if (kind === 'whatsapp' && farm.publicContactWhatsapp) {
        void Linking.openURL(buildWhatsAppUrl(farm.publicContactWhatsapp));
      }
    },
    [farm],
  );

  const handleContactPress = useCallback(
    async (kind: 'call' | 'whatsapp') => {
      if (!farm) return;
      const action = kind === 'call' ? 'call_clicked' : 'whatsapp_clicked';

      const tokens = await hasMobileTokenStorage().catch(() => null);
      if (tokens?.accessToken) {
        void submitMobileFarmLead({ farmId: farm.id, action });
        openExternalContact(kind);
        return;
      }

      try {
        const raw = await SecureStore.getItemAsync(GUEST_STORE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { name?: string; phone?: string; location?: string };
          setGuestName(parsed.name ?? '');
          setGuestPhone(parsed.phone ?? '');
          setGuestLocation(parsed.location ?? '');
        }
      } catch {
        // ignore storage errors
      }
      setGuestError(null);
      setGuestModalAction(kind);
    },
    [farm, locale, openExternalContact],
  );

  const handleGuestLeadSubmit = useCallback(async () => {
    if (!farm || !guestModalAction) return;
    const cleanName = guestName.trim();
    const cleanPhone = guestPhone.trim();
    const cleanLocation = guestLocation.trim();
    const digits = cleanPhone.replace(/[^0-9]/g, '');

    if (cleanName.length < 2) {
      setGuestError('Please enter your name.');
      return;
    }
    if (digits.length < 10 || digits.length > 15) {
      setGuestError('Please enter a valid 10-digit mobile number.');
      return;
    }
    if (cleanLocation.length < 2) {
      setGuestError('Please enter your city or location.');
      return;
    }

    setGuestSubmitting(true);
    setGuestError(null);
    try {
      await SecureStore.setItemAsync(
        GUEST_STORE_KEY,
        JSON.stringify({ name: cleanName, phone: cleanPhone, location: cleanLocation }),
      ).catch(() => {});
      await submitMobileFarmLead({
        farmId: farm.id,
        action: guestModalAction === 'call' ? 'call_clicked' : 'whatsapp_clicked',
        guestName: cleanName,
        guestPhone: cleanPhone,
        guestLocation: cleanLocation,
      });
      const kindToOpen = guestModalAction;
      setGuestModalAction(null);
      openExternalContact(kindToOpen);
    } finally {
      setGuestSubmitting(false);
    }
  }, [farm, guestLocation, guestModalAction, guestName, guestPhone, openExternalContact]);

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
      void submitMobileFarmLead({
        farmId: detail.id,
        action: 'profile_viewed',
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
    setCopiedMsg(locale === 'ta' ? 'இணைப்பு நகலெடுக்கப்பட்டது' : 'Link copied');
    setTimeout(() => setCopiedMsg(null), 2200);
  }

  async function handleShare(currentFarm: MobileFarmDetail) {
    const shareFarmName = pickBilingualText({ en: currentFarm.name, ta: currentFarm.nameTa }, locale);
    const shareDistrict = pickBilingualText(
      { en: currentFarm.district.nameEn, ta: currentFarm.district.nameTa },
      locale,
    );
    const shareDesc = (
      pickBilingualText({ en: currentFarm.description, ta: currentFarm.descriptionTa }, locale) ||
      t.mobile.subtitle
    )
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
    const shareUrl = `${getMobileWebBaseUrl()}/${locale}/farms/${encodeURIComponent(currentFarm.slug)}`;
    const shareTitle = `${shareFarmName} — ${shareDistrict}, Tamil Nadu | TTPS`;
    const shareMessage = `${shareTitle}\n${shareDesc}\n\n${shareUrl}`;

    trackMobileEvent({
      eventType: 'share_clicked',
      farmId: currentFarm.id,
      districtId: currentFarm.district.id,
      locale,
    });
    await Share.share({
      title: shareTitle,
      message: shareMessage,
      url: shareUrl,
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
        <View style={[styles.floatingTopBar, { top: Math.max(insets.top, 12) }]}>
          <SpringButton onPress={onBack} accessibilityLabel="Back" style={styles.glassCircleBtn}>
            <View style={styles.flipIcon}>
              <AppIcon name="chevron-right" size={20} color={TEXT_PRIMARY} strokeWidth={2.5} />
            </View>
          </SpringButton>
        </View>
        <View style={styles.centerState}>
          <LoadingView
            message={locale === 'ta' ? 'பண்ணை விவரங்களைத் திறக்கிறது...' : 'Loading farm story...'}
          />
        </View>
      </View>
    );
  }

  if (error || !farm) {
    return (
      <View style={styles.root}>
        <StatusBar barStyle="dark-content" />
        <View style={[styles.floatingTopBar, { top: Math.max(insets.top, 12) }]}>
          <SpringButton onPress={onBack} accessibilityLabel="Back" style={styles.glassCircleBtn}>
            <View style={styles.flipIcon}>
              <AppIcon name="chevron-right" size={20} color={TEXT_PRIMARY} strokeWidth={2.5} />
            </View>
          </SpringButton>
        </View>
        <View style={styles.centerState}>
          <ErrorState
            message={error ?? 'Unable to load farm details'}
            onRetry={() => void loadFarm()}
          />
        </View>
      </View>
    );
  }

  const farmName = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
  const districtName = pickBilingualText(
    { en: farm.district.nameEn, ta: farm.district.nameTa },
    locale,
  );
  const locationLine = [farm.villageArea, farm.city, farm.taluk, districtName, farm.pincode]
    .filter(Boolean)
    .join(', ');
  const hostName =
    farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName
      ? farm.partnerBrandName
      : farm.farmerDisplayName || farmName;
  const hostInitial = hostName.slice(0, 1).toUpperCase();
  const descriptionText =
    pickBilingualText({ en: farm.description, ta: farm.descriptionTa }, locale) ||
    t.mobile.subtitle;
  const storyText =
    farm.story || farm.storyTa
      ? pickBilingualText({ en: farm.story, ta: farm.storyTa }, locale)
      : '';
  const safePartnerWebsite = isSafeWebsiteUrl(farm.partnerProfile?.websiteUrl);

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Math.max(bottomBarHeight + 24, 40) }}
      >
        {/* Full-Bleed Swipeable Photo Gallery */}
        <View style={styles.heroWrap}>
          {farm.media.length > 0 ? (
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
                  accessibilityLabel={`View photo ${index + 1}`}
                  style={{ width: windowWidth }}
                >
                  <FarmImage
                    url={photo.url}
                    fallbackTitle={`${farmName} photo ${index + 1}`}
                    height={330}
                    borderRadius={0}
                  />
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <FarmImage url={null} fallbackTitle={farmName} height={290} borderRadius={0} />
          )}

          {/* Floating Glass Back Control Only */}
          <View style={[styles.floatingTopBar, { top: Math.max(insets.top, 12) }]}>
            <SpringButton onPress={onBack} accessibilityLabel="Back" style={styles.glassCircleBtn}>
              <View style={styles.flipIcon}>
                <AppIcon name="chevron-right" size={20} color={TEXT_PRIMARY} strokeWidth={2.5} />
              </View>
            </SpringButton>
          </View>

          {farm.media.length > 0 ? (
            <View style={styles.counterPill} pointerEvents="none">
              <Text style={styles.counterPillText}>
                {Math.min(activePhotoIndex + 1, farm.media.length)} / {farm.media.length}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Apple Inset Grouped Section Stack */}
        <View style={styles.body}>
          {/* Photo Transparency Strip when < 4 photos */}
          {farm.media.length < 4 ? (
            <View style={styles.photoNoticeStrip}>
              <Text style={styles.photoNoticeText}>
                {farm.media.length}{' '}
                {locale === 'ta'
                  ? 'சரிபார்க்கப்பட்ட புகைப்படம் உள்ளது. கூடுதல் புகைப்படங்களுக்கு விவசாயியைத் தொடர்பு கொள்ளவும்.'
                  : 'verified photo uploaded so far. Ask the host on WhatsApp/Call for entrance, stay, dining & restroom views.'}
              </Text>
            </View>
          ) : null}

          {/* Card 1: Overview, Host & Booking Policy */}
          <View style={styles.card}>
            <View style={styles.badgeRow}>
              <View style={styles.verifiedBadge}>
                <AppIcon name="shield-check" size={12} color={FOREST_GREEN} strokeWidth={2.5} />
                <Text style={styles.verifiedBadgeText}>
                  {locale === 'ta' ? 'சரிபார்க்கப்பட்டது' : 'TTPS Verified'}
                </Text>
              </View>
              {farm.category ? (
                <View style={styles.neutralBadge}>
                  <Text style={styles.neutralBadgeText}>
                    {pickBilingualText(
                      { en: farm.category.labelEn, ta: farm.category.labelTa },
                      locale,
                    )}
                  </Text>
                </View>
              ) : null}
              {farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName ? (
                <View style={styles.neutralBadge}>
                  <Text style={styles.neutralBadgeText}>{farm.partnerBrandName}</Text>
                </View>
              ) : null}
            </View>

            <Text style={styles.farmTitle}>{farmName}</Text>

            <View style={styles.locRow}>
              <AppIcon name="map-pin" size={14} color={FOREST_GREEN} strokeWidth={2.2} />
              <Text style={styles.locText}>{locationLine}</Text>
            </View>

            <View style={styles.divider} />

            <View style={styles.hostRow}>
              <View style={styles.hostAvatar}>
                <Text style={styles.hostAvatarText}>{hostInitial}</Text>
              </View>
              <View style={styles.flexOne}>
                {farm.farmerId && onOpenFarmer ? (
                  <Pressable onPress={() => onOpenFarmer(farm.farmerId!)}>
                    <Text style={[styles.hostName, { color: FOREST_GREEN }]}>
                      {locale === 'ta' ? `விருந்தோம்பல்: ${hostName} →` : `Hosted by ${hostName} →`}
                    </Text>
                  </Pressable>
                ) : (
                  <Text style={styles.hostName}>
                    {locale === 'ta' ? `விருந்தோம்பல்: ${hostName}` : `Hosted by ${hostName}`}
                  </Text>
                )}
                <Text style={styles.hostSub}>
                  {districtName}
                  {farm.approvedCapacity !== null
                    ? locale === 'ta'
                      ? ` · ${farm.approvedCapacity} விருந்தினர் வரை`
                      : ` · Up to ${farm.approvedCapacity} guests`
                    : ''}
                  {reviewsData.averageRating !== null
                    ? ` · ★ ${reviewsData.averageRating}`
                    : ''}
                </Text>
              </View>
            </View>

            <View style={styles.noticeCard}>
              <Text style={styles.noticeTitle}>
                {locale === 'ta'
                  ? 'தனிக் குழு முன்பதிவு · நபர் வாரியான கட்டணம்'
                  : 'Private single-group booking · Priced per guest'}
              </Text>
              <Text style={styles.noticeBody}>
                {experiences.length > 0
                  ? locale === 'ta'
                    ? 'முன்பதிவு செய்த தேதியில் உங்கள் குழுவிற்கு மட்டுமே பண்ணை ஒதுக்கப்படும். கட்டணம் விருந்தினர் எண்ணிக்கைப்படி கணக்கிடப்படும்.'
                    : 'Only your group visits the farm on your booked date (no shared groups). Total tariff is calculated per guest based on headcount.'
                  : t.web.capacityNotice}
              </Text>
            </View>
          </View>

          {/* Card 2: About This Farm */}
          <View style={styles.card}>
            <Text style={styles.sectionHeading}>
              {locale === 'ta' ? 'இந்தப் பண்ணையைப் பற்றி' : 'About this farm'}
            </Text>
            <Text style={styles.bodyCopy} numberOfLines={showFullAbout ? undefined : 4}>
              {descriptionText}
              {storyText ? `\n\n${storyText}` : ''}
            </Text>
            {descriptionText.length > 160 || storyText.length > 0 ? (
              <Pressable onPress={() => setShowFullAbout((p) => !p)} hitSlop={8}>
                <Text style={styles.readMoreText}>
                  {showFullAbout
                    ? locale === 'ta'
                      ? 'சுருக்குக'
                      : 'Show less'
                    : locale === 'ta'
                      ? 'மேலும் படிக்க'
                      : 'Show more'}
                </Text>
              </Pressable>
            ) : null}

            {safePartnerWebsite ? (
              <SpringButton
                onPress={() => void Linking.openURL(safePartnerWebsite)}
                style={styles.outlineActionBtn}
              >
                <Text style={styles.outlineActionBtnText}>
                  {locale === 'ta' ? 'பங்குதாரர் இணையதளம்' : 'Visit Partner Website'}
                </Text>
              </SpringButton>
            ) : null}
          </View>

          {/* Card 3: Experiences */}
          {experiences.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>
                {locale === 'ta' ? 'அனுபவங்களைத் தேர்வு செய்க' : 'Choose your experience'}
              </Text>
              {experiences.map((exp, idx) => (
                <View key={exp.id} style={idx > 0 ? styles.expItemBorder : undefined}>
                  <SpringButton
                    onPress={() => onBookExperience(exp.id)}
                    style={styles.expItemInner}
                  >
                    <View style={styles.expTopRow}>
                      <Text style={styles.expTitle} numberOfLines={2}>
                        {pickBilingualText({ en: exp.titleEn, ta: exp.titleTa }, locale)}
                      </Text>
                      <Text style={styles.expPrice}>
                        ₹{(exp.pricePerPersonPaise / 100).toFixed(0)}
                      </Text>
                    </View>
                    <Text style={styles.expMeta}>
                      {locale === 'ta' ? 'ஒரு நபருக்கு' : 'per guest'} · {exp.durationMinutes}{' '}
                      {locale === 'ta' ? 'நிமிடம்' : 'mins'}
                      {exp.minGuests ? ` · ${exp.minGuests}` : ''}
                      {exp.maxGuests ? `–${exp.maxGuests} guests` : ''}
                    </Text>
                    {exp.descriptionEn || exp.descriptionTa ? (
                      <Text style={styles.expDesc} numberOfLines={2}>
                        {pickBilingualText(
                          { en: exp.descriptionEn ?? null, ta: exp.descriptionTa ?? null },
                          locale,
                        )}
                      </Text>
                    ) : null}
                    <View style={styles.expLinkRow}>
                      <Text style={styles.expLinkText}>
                        {locale === 'ta' ? 'தேதிகளைப் பார்க்க' : 'See open dates'}
                      </Text>
                      <AppIcon name="arrow-right" size={14} color={FOREST_GREEN} strokeWidth={2.4} />
                    </View>
                  </SpringButton>
                </View>
              ))}
            </View>
          ) : null}

          {/* Card 4: Highlights & Amenities */}
          {farm.activities.length > 0 ||
          farm.facilities.length > 0 ||
          farm.foodItems.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>
                {locale === 'ta' ? 'உங்களுக்காகக் காத்திருப்பது' : "What's included"}
              </Text>
              {farm.activities.length > 0 ? (
                <View style={styles.pillGroup}>
                  <Text style={styles.pillGroupLabel}>
                    {locale === 'ta' ? 'செயல்பாடுகள்' : 'Activities'}
                  </Text>
                  {farm.activities.some((a) => a.imageUrl) ? (
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={{ gap: 12, paddingVertical: 4 }}
                    >
                      {farm.activities.map((act) => {
                        const actTitle = pickBilingualText(
                          { en: act.nameEn, ta: act.nameTa },
                          locale,
                        );
                        return (
                          <View
                            key={act.id}
                            style={{
                              width: 172,
                              gap: 6,
                            }}
                          >
                            {act.imageUrl ? (
                              <FarmImage
                                url={act.imageUrl}
                                fallbackTitle={actTitle}
                                aspectRatio={4 / 3}
                                borderRadius={14}
                                style={{ width: 172 }}
                              />
                            ) : null}
                            <Text style={{ fontSize: 13, fontWeight: '600', color: '#222222' }}>
                              {actTitle}
                            </Text>
                          </View>
                        );
                      })}
                    </ScrollView>
                  ) : (
                    <View style={styles.pillWrap}>
                      {farm.activities.map((act) => (
                        <View key={act.id} style={styles.amenityPill}>
                          <Text style={styles.amenityPillText}>
                            {pickBilingualText({ en: act.nameEn, ta: act.nameTa }, locale)}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              ) : null}
              {farm.foodItems.length > 0 ? (
                <View style={styles.pillGroup}>
                  <Text style={styles.pillGroupLabel}>
                    {locale === 'ta' ? 'பாட்டி சமையல்' : 'From the kitchen'}
                  </Text>
                  <View style={styles.pillWrap}>
                    {farm.foodItems.map((food) => (
                      <View key={food.id} style={styles.foodPill}>
                        <Text style={styles.foodPillText}>
                          {pickBilingualText({ en: food.nameEn, ta: food.nameTa }, locale)}
                          {food.mealType ? ` · ${food.mealType}` : ''}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
              {farm.facilities.length > 0 ? (
                <View style={styles.pillGroup}>
                  <Text style={styles.pillGroupLabel}>
                    {locale === 'ta' ? 'வசதிகள்' : 'Amenities'}
                  </Text>
                  <View style={styles.pillWrap}>
                    {farm.facilities.map((fac) => (
                      <View key={fac.id} style={styles.amenityPill}>
                        <Text style={styles.amenityPillText}>
                          {pickBilingualText({ en: fac.nameEn, ta: fac.nameTa }, locale)}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Card 5: Upcoming Events Carousel */}
          {farmEvents.length > 0 ? (
            <View style={styles.card}>
              <Text style={styles.sectionHeading}>
                {locale === 'ta' ? 'வரவிருக்கும் நிகழ்வுகள்' : 'Upcoming events at this farm'}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.eventsRow}
              >
                {farmEvents.map((ev) => {
                  const evTitle = pickBilingualText({ en: ev.titleEn, ta: ev.titleTa }, locale);
                  const imgUrl = ev.imageUrl ? resolveMobileMediaUrl(ev.imageUrl) : null;
                  return (
                    <SpringButton
                      key={ev.id}
                      onPress={() => setSelectedEvent(ev)}
                      style={styles.eventCard}
                    >
                      <View style={styles.eventImgWrap}>
                        <FarmImage
                          url={imgUrl}
                          fallbackTitle={evTitle}
                          height={128}
                          borderRadius={16}
                          style={styles.fill}
                        />
                        <View style={styles.eventDatePill}>
                          <Text style={styles.eventDateText}>{ev.eventDate.slice(5)}</Text>
                        </View>
                      </View>
                      <Text style={styles.eventCatText} numberOfLines={1}>
                        {pickBilingualText(FARM_EVENT_CATEGORY_LABELS[ev.category], locale)}
                      </Text>
                      <Text style={styles.eventTitle} numberOfLines={1}>
                        {evTitle}
                      </Text>
                      <Text style={styles.eventFee}>
                        {ev.entryFeePaise === null
                          ? 'Confirm with host'
                          : ev.entryFeePaise === 0
                            ? 'Free entry'
                            : `₹${Math.round(ev.entryFeePaise / 100)} / guest`}
                      </Text>
                    </SpringButton>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {/* Card 6: Verified Reviews & Trust */}
          <View style={styles.card}>
            <Text style={styles.sectionHeading}>
              {reviewsData.averageRating !== null
                ? `★ ${reviewsData.averageRating} · ${reviewsData.total} verified ${
                    reviewsData.total === 1 ? 'review' : 'reviews'
                  }`
                : locale === 'ta'
                  ? 'சரிபார்க்கப்பட்ட மதிப்புரைகள் (0)'
                  : 'Verified visitor reviews (0)'}
            </Text>

            {reviewsData.total > 0 ? (
              reviewsData.reviews.slice(0, 5).map((r) => (
                <View key={r.id} style={styles.reviewCard}>
                  <Text style={styles.reviewMeta}>
                    ★ {r.rating}/5 · {r.reviewerName}
                  </Text>
                  <Text style={styles.reviewBody}>
                    {r.comment || 'Enjoyed a wonderful visit.'}
                  </Text>
                  {r.hostReply ? (
                    <View
                      style={{
                        marginTop: 8,
                        borderRadius: 10,
                        backgroundColor: FOREST_SOFT,
                        padding: 10,
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: FOREST_GREEN }}>
                        Host Reply
                      </Text>
                      <Text style={{ fontSize: 12, color: '#18241C', marginTop: 2 }}>
                        {r.hostReply}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ))
            ) : (
              <View style={styles.trustBox}>
                <Text style={styles.trustTitle}>
                  {locale === 'ta'
                    ? 'இன்னும் மதிப்புரைகள் இல்லை'
                    : 'No completed-visit reviews yet'}
                </Text>
                <Text style={styles.trustCopy}>
                  {locale === 'ta'
                    ? 'TTPS போலியான மதிப்பீடுகளைக் காண்பிப்பதில்லை. வருகை முடித்த விருந்தினர்கள் மட்டுமே மதிப்புரை எழுத முடியும்.'
                    : 'TTPS never displays seeded or unverified ratings. Reviews unlock only after a guest checks in and completes a visit.'}
                </Text>
                <View style={styles.trustGrid}>
                  <View style={styles.trustCell}>
                    <Text style={styles.trustCellTitle}>Farm Verified</Text>
                    <Text style={styles.trustCellSub}>TTPS Admin</Text>
                  </View>
                  <View style={styles.trustCell}>
                    <Text style={styles.trustCellTitle}>Capacity</Text>
                    <Text style={styles.trustCellSub}>
                      {farm.approvedCapacity !== null
                        ? `Up to ${farm.approvedCapacity}`
                        : 'Ask host'}
                    </Text>
                  </View>
                </View>
              </View>
            )}
          </View>

          {/* Card 7: Location & Direct Contact (Fixed Full-Width 2x2 Grid) */}
          <View style={styles.card}>
            <Text style={styles.sectionHeading}>
              {locale === 'ta' ? 'இருப்பிடம் & நேரடித் தொடர்பு' : 'Location & direct contact'}
            </Text>

            <View style={styles.locationBlock}>
              <AppIcon name="map-pin" size={16} color={FOREST_GREEN} strokeWidth={2.2} />
              <View style={styles.flexOne}>
                <Text style={styles.locationTitle}>{farm.address || locationLine}</Text>
                {farm.roadAccessInfo ? (
                  <Text style={styles.smallMeta}>Road access: {farm.roadAccessInfo}</Text>
                ) : null}
                {farm.parkingInfo ? (
                  <Text style={styles.smallMeta}>Parking: {farm.parkingInfo}</Text>
                ) : null}
              </View>
            </View>

            {commercialTerms ? (
              <View style={styles.policyStrip}>
                <Text style={styles.policyText}>
                  Free cancellation up to {commercialTerms.fullRefundNoticeHours}h before visit;{' '}
                  {Math.round(commercialTerms.partialRefundBps / 100)}% refund up to{' '}
                  {commercialTerms.partialRefundNoticeHours}h before.
                </Text>
              </View>
            ) : null}

            <View style={styles.actionGridRow}>
              {farm.publicContactPhone ? (
                <SpringButton
                  onPress={() => void handleContactPress('call')}
                  containerStyle={styles.flexOne}
                  style={styles.contactPrimaryBtn}
                >
                  <Text style={styles.contactPrimaryText}>{t.web.callAction}</Text>
                </SpringButton>
              ) : null}
              {farm.publicContactWhatsapp ? (
                <SpringButton
                  onPress={() => void handleContactPress('whatsapp')}
                  containerStyle={styles.flexOne}
                  style={styles.contactAccentBtn}
                >
                  <Text style={styles.contactPrimaryText}>{t.web.whatsappAction}</Text>
                </SpringButton>
              ) : null}
            </View>

            <View style={styles.actionGridRow}>
              <SpringButton
                onPress={() => void handleShare(farm)}
                containerStyle={styles.flexOne}
                style={styles.secondaryPill}
              >
                <Text style={styles.secondaryPillText}>
                  {locale === 'ta' ? 'பண்ணையைப் பகிர்' : 'Share Farm'}
                </Text>
              </SpringButton>
              <SpringButton
                onPress={() => void handleCopyUrl(farm)}
                containerStyle={styles.flexOne}
                style={styles.secondaryPill}
              >
                <Text style={styles.secondaryPillText}>
                  {copiedMsg || (locale === 'ta' ? 'இணைப்பை நகலெடு' : 'Copy Link')}
                </Text>
              </SpringButton>
            </View>

            {farm.latitude !== null && farm.longitude !== null ? (
              <SpringButton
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
                style={styles.mapsRowBtn}
              >
                <View style={styles.mapsRowLeft}>
                  <AppIcon name="map-pin" size={16} color={FOREST_GREEN} strokeWidth={2.2} />
                  <Text style={styles.mapsRowText}>
                    {locale === 'ta' ? 'கூகுள் மேப்பில் வழி காண்க' : 'Open Directions in Google Maps'}
                  </Text>
                </View>
                <AppIcon name="chevron-right" size={16} color={TEXT_SECONDARY} strokeWidth={2.2} />
              </SpringButton>
            ) : null}
          </View>
        </View>
      </ScrollView>

      {/* Event Details Modal */}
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
                      selectedEvent.imageUrl ? resolveMobileMediaUrl(selectedEvent.imageUrl) : null
                    }
                    fallbackTitle={selectedEvent.titleEn}
                    height={210}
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
                    {pickBilingualText(FARM_EVENT_CATEGORY_LABELS[selectedEvent.category], locale)}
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
                      { en: selectedEvent.descriptionEn, ta: selectedEvent.descriptionTa },
                      locale,
                    )}
                  </Text>
                  <View style={styles.evModalStatus}>
                    <Text style={styles.evModalStatusText}>
                      Status:{' '}
                      {selectedEvent.status === 'CANCELLED'
                        ? 'Cancelled'
                        : 'Scheduled — confirm with host'}
                      . Confirm schedule and availability before travel.
                    </Text>
                  </View>
                </View>
              </ScrollView>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* Guest Lead Capture Modal */}
      <Modal
        visible={guestModalAction !== null}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!guestSubmitting) setGuestModalAction(null);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{
            flex: 1,
            justifyContent: 'center',
            padding: 20,
            backgroundColor: 'rgba(0,0,0,0.52)',
          }}
        >
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 24,
              padding: 22,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={{ fontSize: 18, fontWeight: '700', color: '#18241C' }}>
                {guestModalAction === 'call' ? 'Connect via Phone' : 'Connect via WhatsApp'}
              </Text>
              <Pressable
                onPress={() => setGuestModalAction(null)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <AppIcon name="x" size={20} color="#647068" strokeWidth={2.2} />
              </Pressable>
            </View>

            <Text style={{ fontSize: 13, color: '#647068', lineHeight: 18 }}>
              Share your quick details so the host of {farm.name} knows who is reaching out.
            </Text>

            {guestError ? (
              <View style={{ backgroundColor: '#FEF2F2', borderRadius: 12, padding: 10 }}>
                <Text style={{ fontSize: 12, color: '#B91C1C', fontWeight: '600' }}>
                  {guestError}
                </Text>
              </View>
            ) : null}

            <TextInput
              value={guestName}
              onChangeText={setGuestName}
              placeholder="Your Name *"
              placeholderTextColor="#8B948E"
              style={{
                borderWidth: 1,
                borderColor: '#DCE2DE',
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 11,
                fontSize: 14,
                color: '#18241C',
              }}
            />
            <TextInput
              value={guestPhone}
              onChangeText={setGuestPhone}
              keyboardType="phone-pad"
              placeholder="Mobile Number (10 digits) *"
              placeholderTextColor="#8B948E"
              style={{
                borderWidth: 1,
                borderColor: '#DCE2DE',
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 11,
                fontSize: 14,
                color: '#18241C',
              }}
            />
            <TextInput
              value={guestLocation}
              onChangeText={setGuestLocation}
              placeholder="Your City / Location *"
              placeholderTextColor="#8B948E"
              style={{
                borderWidth: 1,
                borderColor: '#DCE2DE',
                borderRadius: 12,
                paddingHorizontal: 14,
                paddingVertical: 11,
                fontSize: 14,
                color: '#18241C',
              }}
            />

            <SpringButton
              onPress={() => void handleGuestLeadSubmit()}
              style={{
                backgroundColor: guestModalAction === 'call' ? FOREST_GREEN : '#E0740F',
                borderRadius: 999,
                paddingVertical: 13,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 4,
                opacity: guestSubmitting ? 0.65 : 1,
              }}
            >
              <Text style={{ color: '#FFFFFF', fontSize: 15, fontWeight: '700' }}>
                {guestSubmitting
                  ? 'Connecting...'
                  : guestModalAction === 'call'
                    ? 'Continue to Call'
                    : 'Continue to WhatsApp'}
              </Text>
            </SpringButton>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Full-Screen Photo Lightbox */}
      {farm.media.length > 0 ? (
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
                    fallbackTitle={`${farmName} photo ${index + 1}`}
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
      {experiences.length > 0 ? (
        <View style={[styles.stickyBar, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View>
            <Text style={styles.stickyPriceLabel}>
              {locale === 'ta' ? 'ஆரம்பக் கட்டணம்' : 'Starting from'}
            </Text>
            <Text style={styles.stickyPrice}>
              ₹{((lowestPricePaise ?? 0) / 100).toFixed(0)}
              <Text style={styles.stickyPriceUnit}>
                {locale === 'ta' ? ' / நபர்' : ' / guest'}
              </Text>
            </Text>
          </View>
          <SpringButton
            onPress={() => onBookExperience(experiences[0]?.id)}
            style={styles.reserveBtn}
          >
            <Text style={styles.reserveBtnText}>
              {locale === 'ta' ? 'முன்பதிவு செய்ய' : 'Reserve'}
            </Text>
            <AppIcon name="arrow-right" size={16} color="#FFFFFF" strokeWidth={2.4} />
          </SpringButton>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: CANVAS_GROUPED },
  centerState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  heroWrap: { position: 'relative', backgroundColor: '#EAE7DF' },
  floatingTopBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  glassCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(24, 36, 28, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.14,
        shadowRadius: 8,
      },
      android: { elevation: 4 },
    }),
  },
  flipIcon: { transform: [{ rotate: '180deg' }] },
  counterPill: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(24, 36, 28, 0.72)',
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  counterPillText: { fontSize: 11.5, fontWeight: '700', color: '#FFFFFF' },
  body: { backgroundColor: CANVAS_GROUPED, paddingHorizontal: 14, paddingTop: 12, gap: 12 },
  card: {
    backgroundColor: CANVAS_WHITE,
    borderRadius: 20,
    padding: 16,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#E8E4DA',
    ...Platform.select({
      ios: {
        shadowColor: '#18241C',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 8,
      },
      android: { elevation: 1 },
    }),
  },
  photoNoticeStrip: {
    borderRadius: 14,
    backgroundColor: '#FCFAF5',
    borderWidth: 1,
    borderColor: CREAM_BORDER,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  photoNoticeText: { fontSize: 11.5, lineHeight: 16, color: '#5C4B32' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: HAIRLINE },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 12,
    backgroundColor: FOREST_SOFT,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  verifiedBadgeText: { fontSize: 11, fontWeight: '700', color: FOREST_GREEN },
  neutralBadge: {
    borderRadius: 12,
    backgroundColor: '#F4F3EF',
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  neutralBadgeText: { fontSize: 11, fontWeight: '600', color: TEXT_SECONDARY },
  farmTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.45,
    lineHeight: 29,
  },
  locRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  locText: { flex: 1, fontSize: 13.5, color: TEXT_SECONDARY },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  hostAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: FOREST_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostAvatarText: { fontSize: 17, fontWeight: '800', color: '#FFFFFF' },
  flexOne: { flex: 1 },
  hostName: { fontSize: 15, fontWeight: '700', color: TEXT_PRIMARY },
  hostSub: { fontSize: 12.5, color: TEXT_SECONDARY, marginTop: 1 },
  noticeCard: {
    borderRadius: 14,
    backgroundColor: CREAM_SOFT,
    borderWidth: 1,
    borderColor: CREAM_BORDER,
    padding: 13,
    gap: 3,
  },
  noticeTitle: { fontSize: 12.5, fontWeight: '700', color: '#4B2E13' },
  noticeBody: { fontSize: 12, lineHeight: 17.5, color: '#5F4B32' },
  sectionHeading: {
    fontSize: 18,
    fontWeight: '700',
    color: TEXT_PRIMARY,
    letterSpacing: -0.3,
  },
  bodyCopy: { fontSize: 14.5, lineHeight: 22, color: '#333F37' },
  readMoreText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: FOREST_GREEN,
    textDecorationLine: 'underline',
  },
  outlineActionBtn: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: FOREST_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  outlineActionBtnText: { fontSize: 13.5, fontWeight: '700', color: FOREST_GREEN },
  expItemBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: HAIRLINE,
    paddingTop: 12,
  },
  expItemInner: { gap: 4 },
  expTopRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 },
  expTitle: { flex: 1, fontSize: 15, fontWeight: '700', color: TEXT_PRIMARY },
  expPrice: { fontSize: 15, fontWeight: '800', color: FOREST_GREEN },
  expMeta: { fontSize: 12, color: TEXT_SECONDARY },
  expDesc: { fontSize: 13, lineHeight: 18, color: '#46524A' },
  expLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  expLinkText: { fontSize: 12.5, fontWeight: '700', color: FOREST_GREEN },
  pillGroup: { gap: 6 },
  pillGroupLabel: { fontSize: 11.5, fontWeight: '700', color: TEXT_SECONDARY, textTransform: 'uppercase', letterSpacing: 0.45 },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  amenityPill: {
    borderRadius: 12,
    backgroundColor: '#F4F3EF',
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  amenityPillText: { fontSize: 12.5, fontWeight: '600', color: TEXT_PRIMARY },
  foodPill: {
    borderRadius: 12,
    backgroundColor: CREAM_SOFT,
    borderWidth: 1,
    borderColor: CREAM_BORDER,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  foodPillText: { fontSize: 12.5, fontWeight: '600', color: '#4B2E13' },
  eventsRow: { gap: 12, paddingRight: 8 },
  eventCard: { width: 204, gap: 4 },
  eventImgWrap: { width: 204, height: 128, borderRadius: 16, overflow: 'hidden', backgroundColor: '#F4F3EF' },
  fill: { width: '100%', height: '100%' },
  eventDatePill: {
    position: 'absolute',
    top: 8,
    left: 8,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  eventDateText: { fontSize: 11, fontWeight: '700', color: TEXT_PRIMARY },
  eventCatText: { fontSize: 10.5, fontWeight: '700', color: FOREST_GREEN, textTransform: 'uppercase', marginTop: 2 },
  eventTitle: { fontSize: 14, fontWeight: '700', color: TEXT_PRIMARY },
  eventFee: { fontSize: 12, fontWeight: '600', color: TEXT_SECONDARY },
  reviewCard: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: HAIRLINE,
    backgroundColor: '#FCFBF8',
    padding: 13,
    gap: 4,
  },
  reviewMeta: { fontSize: 12.5, fontWeight: '700', color: TEXT_PRIMARY },
  reviewBody: { fontSize: 13.5, lineHeight: 19, color: '#3F4B43' },
  trustBox: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CREAM_BORDER,
    backgroundColor: '#FCFBF8',
    padding: 13,
    gap: 8,
  },
  trustTitle: { fontSize: 14, fontWeight: '700', color: TEXT_PRIMARY },
  trustCopy: { fontSize: 12.5, lineHeight: 18, color: TEXT_SECONDARY },
  trustGrid: { flexDirection: 'row', gap: 8, marginTop: 2 },
  trustCell: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#ECE6DA',
    backgroundColor: CANVAS_WHITE,
    padding: 10,
  },
  trustCellTitle: { fontSize: 12, fontWeight: '700', color: FOREST_GREEN },
  trustCellSub: { fontSize: 11.5, color: TEXT_SECONDARY, marginTop: 1 },
  locationBlock: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  locationTitle: { fontSize: 14, fontWeight: '600', color: TEXT_PRIMARY, lineHeight: 20 },
  smallMeta: { fontSize: 12.5, lineHeight: 18, color: TEXT_SECONDARY, marginTop: 2 },
  policyStrip: {
    borderRadius: 12,
    backgroundColor: '#F6F5F1',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  policyText: { fontSize: 12, lineHeight: 17, color: TEXT_SECONDARY },
  actionGridRow: { flexDirection: 'row', gap: 10 },
  contactPrimaryBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: FOREST_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  contactAccentBtn: {
    height: 46,
    borderRadius: 14,
    backgroundColor: '#C2611A',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  contactPrimaryText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  secondaryPill: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DCD6C9',
    backgroundColor: CANVAS_WHITE,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryPillText: { fontSize: 13.5, fontWeight: '700', color: FOREST_GREEN },
  mapsRowBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: '#F6F5F1',
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mapsRowLeft: { flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 },
  mapsRowText: { fontSize: 13.5, fontWeight: '700', color: TEXT_PRIMARY },
  evModalBackdrop: { flex: 1, backgroundColor: 'rgba(20, 30, 24, 0.5)', justifyContent: 'flex-end' },
  evModalSheet: { maxHeight: '82%', backgroundColor: CANVAS_WHITE, borderTopLeftRadius: 28, borderTopRightRadius: 28, overflow: 'hidden' },
  evModalClose: { position: 'absolute', top: 14, right: 14, width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(0,0,0,0.58)', alignItems: 'center', justifyContent: 'center' },
  evModalBody: { padding: 20, gap: 10 },
  evModalCat: { fontSize: 11.5, fontWeight: '700', color: FOREST_GREEN, textTransform: 'uppercase' },
  evModalTitle: { fontSize: 20, fontWeight: '700', color: TEXT_PRIMARY },
  evModalDesc: { fontSize: 14, lineHeight: 21, color: '#3D4840' },
  evModalStatus: { borderRadius: 12, backgroundColor: '#FCFAF5', borderWidth: 1, borderColor: CREAM_BORDER, padding: 11 },
  evModalStatusText: { fontSize: 12, lineHeight: 17, color: '#5C4727' },
  viewerRoot: { flex: 1, backgroundColor: '#0E1510', justifyContent: 'center' },
  viewerTopBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  viewerCounter: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  viewerCloseBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' },
  viewerScrollContent: { alignItems: 'center' },
  viewerSlide: { alignItems: 'center', justifyContent: 'center' },
  stickyBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(24, 36, 28, 0.14)',
    paddingHorizontal: 18,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...Platform.select({
      ios: {
        shadowColor: '#18241C',
        shadowOffset: { width: 0, height: -6 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
      },
      android: { elevation: 12 },
    }),
  },
  stickyPriceLabel: { fontSize: 11.5, color: TEXT_SECONDARY },
  stickyPrice: { fontSize: 20, fontWeight: '800', color: TEXT_PRIMARY },
  stickyPriceUnit: { fontSize: 13, fontWeight: '500', color: TEXT_SECONDARY },
  reserveBtn: {
    height: 46,
    borderRadius: 23,
    backgroundColor: FOREST_GREEN,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reserveBtnText: { fontSize: 14.5, fontWeight: '700', color: '#FFFFFF' },
});
