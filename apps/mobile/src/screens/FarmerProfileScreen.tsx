import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FarmImage } from '../components/FarmImage';
import { AppIcon, ErrorState, LoadingView } from '../components/ui';
import {
  MobileFarmerProfile,
  fetchMobileFarmerProfile,
  getMobileWebBaseUrl,
} from '../mobile-api';
import { shareEntityLink } from '../lib/social-share';

const CANVAS_GROUPED = '#F5F4F0';
const FOREST_GREEN = '#244B35';
const FOREST_SOFT = '#EBF2ED';
const TEXT_PRIMARY = '#18241C';
const TEXT_SECONDARY = '#647068';
const HAIRLINE = '#E8E5DC';

export interface FarmerProfileScreenProps {
  farmerId: string;
  locale: SupportedLocale;
  onBack: () => void;
  onOpenFarm: (slug: string) => void;
}

export function FarmerProfileScreen({
  farmerId,
  locale,
  onBack,
  onOpenFarm,
}: FarmerProfileScreenProps) {
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = useState<MobileFarmerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchMobileFarmerProfile(farmerId);
      setProfile(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load host profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [farmerId]);

  if (loading) {
    return (
      <View style={[styles.root, { paddingTop: insets.top }]}>
        <StatusBar barStyle="dark-content" />
        <LoadingView message="Loading host profile..." />
      </View>
    );
  }

  if (!profile || error) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 12, paddingHorizontal: 16 }]}>
        <StatusBar barStyle="dark-content" />
        <ErrorState message={error || 'Host profile not found'} onRetry={() => void load()} />
      </View>
    );
  }

  const initials =
    profile.displayName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'TF';
  const memberYear = new Date(profile.memberSince).getFullYear();
  const { averageRating, totalReviews, breakdown } = profile.ratingSummary;

  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" />

      {/* Top Apple Header */}
      <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 12) }]}>
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={styles.backBtn}
        >
          <View style={styles.flip}>
            <AppIcon name="chevron-right" size={20} color={TEXT_PRIMARY} strokeWidth={2.4} />
          </View>
        </Pressable>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          {locale === 'ta' ? 'விவசாயி விவரம்' : 'Host Profile'}
        </Text>
        <Pressable
          onPress={() => {
            const canonicalUrl = `${getMobileWebBaseUrl()}/${locale}/farmers/${profile.id}`;
            void shareEntityLink({
              title: `Discover ${profile.displayName} – Verified Farmer at TTPS`,
              description:
                profile.bio?.trim().slice(0, 140) ||
                `Meet ${profile.displayName} and explore their verified farms on Thatha Thottam Patti Samayal.`,
              canonicalUrl,
            });
          }}
          accessibilityRole="button"
          accessibilityLabel="Share farmer profile"
          style={[styles.backBtn, { width: 'auto', paddingHorizontal: 12 }]}
        >
          <Text style={{ fontSize: 12, fontWeight: '700', color: FOREST_GREEN }}>
            Share
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Card */}
        <View style={styles.card}>
          <View style={styles.heroRow}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={styles.heroInfo}>
              <View style={styles.verifiedPill}>
                <AppIcon name="shield-check" size={12} color={FOREST_GREEN} strokeWidth={2.4} />
                <Text style={styles.verifiedPillText}>
                  {locale === 'ta' ? 'சரிபார்க்கப்பட்ட விவசாயி' : 'Verified TTPS Host'}
                </Text>
              </View>
              <Text style={styles.heroName}>{profile.displayName}</Text>
              <Text style={styles.heroSub}>
                {locale === 'ta' ? `${memberYear} முதல் உறுப்பினர்` : `Hosting since ${memberYear}`}
                {profile.districts.length > 0
                  ? ` · ${profile.districts.map((d) => pickBilingualText({ en: d.nameEn, ta: d.nameTa }, locale)).join(', ')}`
                  : ''}
              </Text>
            </View>
          </View>

          {/* 3-Column Apple Stat Bar */}
          <View style={styles.statBar}>
            <View style={styles.statCell}>
              <Text style={styles.statValue}>{profile.totalFarms}</Text>
              <Text style={styles.statLabel}>{profile.totalFarms === 1 ? 'Farm' : 'Farms'}</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statValue}>
                {averageRating !== null ? `★ ${averageRating.toFixed(1)}` : '—'}
              </Text>
              <Text style={styles.statLabel}>Overall</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statCell}>
              <Text style={styles.statValue}>{totalReviews}</Text>
              <Text style={styles.statLabel}>{totalReviews === 1 ? 'Review' : 'Reviews'}</Text>
            </View>
          </View>

          {profile.bio ? <Text style={styles.bio}>{profile.bio}</Text> : null}
        </View>

        {/* Farms by Host */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            {locale === 'ta'
              ? `${profile.displayName} பண்ணைகள்`
              : `Farms by ${profile.displayName}`}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 12 }}
          >
            {profile.farms.map((f) => {
              const title = pickBilingualText({ en: f.name, ta: f.nameTa }, locale);
              const dist = pickBilingualText(
                { en: f.district.nameEn, ta: f.district.nameTa },
                locale,
              );
              return (
                <Pressable
                  key={f.id}
                  onPress={() => onOpenFarm(f.slug)}
                  style={styles.farmCard}
                >
                  <FarmImage
                    url={f.coverUrl}
                    fallbackTitle={title}
                    aspectRatio={4 / 3}
                    borderRadius={16}
                    style={{ width: 210 }}
                  />
                  <View style={styles.farmCardBody}>
                    <View style={styles.farmTitleRow}>
                      <Text style={styles.farmTitle} numberOfLines={1}>
                        {title}
                      </Text>
                      {f.averageRating !== null && f.reviewCount > 0 ? (
                        <Text style={styles.farmRating}>★ {f.averageRating.toFixed(1)}</Text>
                      ) : null}
                    </View>
                    <Text style={styles.farmSub} numberOfLines={1}>
                      {[f.villageArea || f.city, dist].filter(Boolean).join(', ')}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        {/* Overall Ratings & Breakdown */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>
            {locale === 'ta' ? 'ஒட்டுமொத்த மதிப்பீடு' : 'Overall Host Rating'}
          </Text>
          <View style={styles.ratingRow}>
            <View style={styles.ratingBigBox}>
              <Text style={styles.ratingBig}>
                {averageRating !== null ? averageRating.toFixed(1) : '—'}
              </Text>
              <Text style={styles.ratingSub}>
                {totalReviews} verified {totalReviews === 1 ? 'review' : 'reviews'}
              </Text>
            </View>
            <View style={styles.barsWrap}>
              {[5, 4, 3, 2, 1].map((star) => {
                const count = breakdown[star] ?? 0;
                const pct = totalReviews > 0 ? Math.round((count / totalReviews) * 100) : 0;
                return (
                  <View key={star} style={styles.barRow}>
                    <Text style={styles.barLabel}>{star}★</Text>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.barCount}>{count}</Text>
                  </View>
                );
              })}
            </View>
          </View>
        </View>

        {/* Recent Verified Guest Reviews */}
        {profile.recentReviews.length > 0 ? (
          <View style={styles.card}>
            <Text style={styles.cardHeading}>
              {locale === 'ta' ? 'சமீபத்திய மதிப்புரைகள்' : 'Recent Guest Reviews'}
            </Text>
            <View style={{ gap: 12 }}>
              {profile.recentReviews.map((rev) => (
                <View key={rev.id} style={styles.reviewItem}>
                  <View style={styles.reviewTop}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.reviewerName}>{rev.reviewerName}</Text>
                      <Pressable onPress={() => onOpenFarm(rev.farmSlug)}>
                        <Text style={styles.reviewFarmLink}>
                          {pickBilingualText({ en: rev.farmName, ta: rev.farmNameTa }, locale)}
                        </Text>
                      </Pressable>
                    </View>
                    <Text style={styles.reviewScore}>★ {rev.rating}.0</Text>
                  </View>
                  {rev.comment ? <Text style={styles.reviewBody}>{rev.comment}</Text> : null}
                  {rev.hostReply ? (
                    <View style={styles.replyBox}>
                      <Text style={styles.replyTitle}>Host Reply</Text>
                      <Text style={styles.replyText}>{rev.hostReply}</Text>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: CANVAS_GROUPED },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: CANVAS_GROUPED,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: HAIRLINE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backBtnPlaceholder: { width: 38 },
  flip: { transform: [{ rotate: '180deg' }] },
  topBarTitle: { fontSize: 16, fontWeight: '700', color: TEXT_PRIMARY },
  scrollContent: { paddingHorizontal: 16, gap: 16 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    borderColor: HAIRLINE,
    gap: 14,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: FOREST_GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 22, fontWeight: '700', color: '#FFFFFF' },
  heroInfo: { flex: 1, gap: 4 },
  verifiedPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: FOREST_SOFT,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  verifiedPillText: { fontSize: 11, fontWeight: '700', color: FOREST_GREEN },
  heroName: { fontSize: 22, fontWeight: '700', color: TEXT_PRIMARY, letterSpacing: -0.3 },
  heroSub: { fontSize: 12, color: TEXT_SECONDARY },
  statBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF9F6',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HAIRLINE,
    paddingVertical: 12,
  },
  statCell: { flex: 1, alignItems: 'center' },
  statDivider: { width: 1, height: 28, backgroundColor: HAIRLINE },
  statValue: { fontSize: 18, fontWeight: '700', color: TEXT_PRIMARY },
  statLabel: { fontSize: 11, fontWeight: '500', color: TEXT_SECONDARY, marginTop: 2 },
  bio: { fontSize: 14, lineHeight: 20, color: '#3A4740' },
  section: { gap: 10 },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: TEXT_PRIMARY, paddingHorizontal: 2 },
  farmCard: {
    width: 210,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: HAIRLINE,
  },
  farmCardBody: { padding: 12, gap: 2 },
  farmTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  farmTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: TEXT_PRIMARY },
  farmRating: { fontSize: 12, fontWeight: '700', color: FOREST_GREEN },
  farmSub: { fontSize: 12, color: TEXT_SECONDARY },
  cardHeading: { fontSize: 17, fontWeight: '700', color: TEXT_PRIMARY },
  ratingRow: { flexDirection: 'row', gap: 16, alignItems: 'center' },
  ratingBigBox: {
    width: 96,
    backgroundColor: '#FAF9F6',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HAIRLINE,
    paddingVertical: 14,
    alignItems: 'center',
  },
  ratingBig: { fontSize: 32, fontWeight: '700', color: TEXT_PRIMARY },
  ratingSub: { fontSize: 10, color: TEXT_SECONDARY, marginTop: 2, textAlign: 'center' },
  barsWrap: { flex: 1, gap: 6 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barLabel: { width: 22, fontSize: 11, fontWeight: '600', color: TEXT_PRIMARY },
  barTrack: { flex: 1, height: 7, borderRadius: 999, backgroundColor: HAIRLINE, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 999, backgroundColor: FOREST_GREEN },
  barCount: { width: 20, fontSize: 11, color: TEXT_SECONDARY, textAlign: 'right' },
  reviewItem: {
    backgroundColor: '#FAF9F6',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HAIRLINE,
    padding: 12,
    gap: 6,
  },
  reviewTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  reviewerName: { fontSize: 13, fontWeight: '700', color: TEXT_PRIMARY },
  reviewFarmLink: { fontSize: 12, fontWeight: '600', color: FOREST_GREEN, marginTop: 1 },
  reviewScore: { fontSize: 12, fontWeight: '700', color: TEXT_PRIMARY },
  reviewBody: { fontSize: 13, lineHeight: 19, color: '#3A4740' },
  replyBox: { backgroundColor: FOREST_SOFT, borderRadius: 10, padding: 10, marginTop: 2 },
  replyTitle: { fontSize: 11, fontWeight: '700', color: FOREST_GREEN },
  replyText: { fontSize: 12, color: TEXT_PRIMARY, marginTop: 2 },
});
