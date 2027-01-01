import { SupportedLocale } from '@ttps/shared';
import { ComponentRef, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Image,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { getCoverMediaUrl } from '../components/home/home-helpers';
import { AppIcon, AppIconName } from '../components/ui';
import { APP_LOGO_SOURCE } from '../lib/brand-assets';
import { MobileFarmCardItem, fetchMobileFarmsPage } from '../mobile-api';
import { colors, radius, spacing } from '../theme';

export interface WelcomeCarouselScreenProps {
  locale: SupportedLocale;
  onChangeLocale?: (next: SupportedLocale) => void;
  onComplete: () => void;
  onSignIn: () => void;
  isAuthenticated?: boolean;
}

interface SlideContent {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  photoLabel: string;
  photoIcon: AppIconName;
  highlights: Array<{ icon: AppIconName; label: string }>;
  gradStart: string;
  gradEnd: string;
  accentBg: string;
  accentColor: string;
}

const SLIDES: Record<SupportedLocale, SlideContent[]> = {
  en: [
    {
      id: 'village',
      eyebrow: 'WELCOME TO TTPS',
      title: 'Step into real\nvillage life',
      body: 'Wake up to coconut groves, fresh morning air, and warm hospitality from Tamil Nadu farming families.',
      photoLabel: 'Tamil Nadu Villages',
      photoIcon: 'leaf',
      highlights: [
        { icon: 'home', label: 'Peaceful Stays' },
        { icon: 'sparkles', label: 'Fresh Mornings' },
        { icon: 'shield-check', label: 'Trusted Hosts' },
      ],
      gradStart: '#0E2E1B',
      gradEnd: '#25613B',
      accentBg: '#E6F1E8',
      accentColor: colors.deepHarvestGreen,
    },
    {
      id: 'samayal',
      eyebrow: 'PATTI SAMAYAL',
      title: "Taste grandma's\ntraditional kitchen",
      body: 'Gather around home-cooked village meals, heirloom recipes, and farm-to-plate feasts made with love.',
      photoLabel: 'Fresh from the Hearth',
      photoIcon: 'utensils',
      highlights: [
        { icon: 'utensils', label: 'Village Meals' },
        { icon: 'leaf', label: 'Farm-Fresh' },
        { icon: 'heart', label: 'Family Recipes' },
      ],
      gradStart: '#6E2A0E',
      gradEnd: '#CE622E',
      accentBg: '#FDECE3',
      accentColor: colors.terracottaAccent,
    },
    {
      id: 'together',
      eyebrow: 'TOGETHER ON THE FARM',
      title: 'Make memories\ntogether',
      body: 'Bring your family, school, or team for joyful farm days — and earn little rewards every time you visit.',
      photoLabel: 'Families & Groups',
      photoIcon: 'users',
      highlights: [
        { icon: 'users', label: 'Group Outings' },
        { icon: 'award', label: 'Visit Rewards' },
        { icon: 'check-circle', label: 'Easy Planning' },
      ],
      gradStart: '#0B3E2F',
      gradEnd: '#1E7358',
      accentBg: '#E2F2EC',
      accentColor: '#0F4C3A',
    },
  ],
  ta: [
    {
      id: 'village',
      eyebrow: 'TTPS-க்கு நல்வரவு',
      title: 'உண்மையான கிராம\nவாழ்க்கையை உணருங்கள்',
      body: 'தென்னந்தோப்புகள், காலைக் காற்று மற்றும் தமிழ்நாடு விவசாயக் குடும்பங்களின் அன்பான விருந்தோம்பலை அனுபவியுங்கள்.',
      photoLabel: 'தமிழ்நாடு கிராமங்கள்',
      photoIcon: 'leaf',
      highlights: [
        { icon: 'home', label: 'அமைதியான தங்குமிடம்' },
        { icon: 'sparkles', label: 'இயற்கை காலை' },
        { icon: 'shield-check', label: 'நம்பகமான பண்ணைகள்' },
      ],
      gradStart: '#0E2E1B',
      gradEnd: '#25613B',
      accentBg: '#E6F1E8',
      accentColor: colors.deepHarvestGreen,
    },
    {
      id: 'samayal',
      eyebrow: 'பாட்டி சமையல்',
      title: 'பாரம்பரிய பாட்டி\nசமையலின் சுவை',
      body: 'மண் வாசனையோடு அன்பால் சமைக்கப்பட்ட கிராமத்து உணவுகள் மற்றும் பண்ணை விருந்துகளைக் குடும்பத்துடன் சுவையுங்கள்.',
      photoLabel: 'கிராமத்து விருந்து',
      photoIcon: 'utensils',
      highlights: [
        { icon: 'utensils', label: 'வீட்டு உணவு' },
        { icon: 'leaf', label: 'இயற்கை பொருட்கள்' },
        { icon: 'heart', label: 'பாரம்பரிய சுவை' },
      ],
      gradStart: '#6E2A0E',
      gradEnd: '#CE622E',
      accentBg: '#FDECE3',
      accentColor: colors.terracottaAccent,
    },
    {
      id: 'together',
      eyebrow: 'இணைந்து கொண்டாடுவோம்',
      title: 'அழகான நினைவுகளை\nஉருவாக்குங்கள்',
      body: 'குடும்பம், பள்ளி அல்லது நண்பர்களுடன் மகிழ்ச்சியான பண்ணைப் பயணங்கள் சென்று ஒவ்வொரு முறையும் வெகுமதிகளைப் பெறுங்கள்.',
      photoLabel: 'குடும்பம் & குழுக்கள்',
      photoIcon: 'users',
      highlights: [
        { icon: 'users', label: 'குழுப் பயணங்கள்' },
        { icon: 'award', label: 'பயண வெகுமதிகள்' },
        { icon: 'check-circle', label: 'எளிய திட்டமிடல்' },
      ],
      gradStart: '#0B3E2F',
      gradEnd: '#1E7358',
      accentBg: '#E2F2EC',
      accentColor: '#0F4C3A',
    },
  ],
};

function VillageFallbackScene({
  gradId,
  gradStart,
  gradEnd,
  width,
  height,
}: {
  gradId: string;
  gradStart: string;
  gradEnd: string;
  width: number;
  height: number;
}) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill} viewBox="0 0 400 500" preserveAspectRatio="xMidYMid slice">
      <Defs>
        <LinearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor={gradStart} />
          <Stop offset="100%" stopColor={gradEnd} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={400} height={500} fill={`url(#${gradId})`} />
      {/* Warm rising sun */}
      <Circle cx={295} cy={128} r={72} fill="rgba(255,232,190,0.14)" />
      <Circle cx={295} cy={128} r={42} fill="rgba(255,224,166,0.22)" />
      {/* Rolling distant hills */}
      <Path d="M0 320 Q110 245 230 295 T400 270 L400 500 L0 500 Z" fill="rgba(255,255,255,0.08)" />
      <Path d="M0 365 Q140 305 260 350 T400 330 L400 500 L0 500 Z" fill="rgba(255,255,255,0.1)" />
      {/* Organic canopy / leaf silhouettes */}
      <Ellipse cx={78} cy={220} rx={58} ry={82} fill="rgba(255,255,255,0.08)" />
      <Path d="M78 165 L78 360" stroke="rgba(255,255,255,0.16)" strokeWidth={3} />
    </Svg>
  );
}

export function WelcomeCarouselScreen({
  locale,
  onChangeLocale,
  onComplete,
  onSignIn,
  isAuthenticated = false,
}: WelcomeCarouselScreenProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scrollX = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [farms, setFarms] = useState<MobileFarmCardItem[]>([]);

  useEffect(() => {
    let active = true;
    void fetchMobileFarmsPage({ limit: 3 })
      .then((res) => {
        if (!active) return;
        setFarms(res.items.filter((f) => Boolean(getCoverMediaUrl(f))));
      })
      .catch(() => {
        // Fallback SVG rural scenery renders seamlessly if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const slides = SLIDES[locale];
  const isLast = activeIndex === slides.length - 1;
  const heroHeight = Math.round(height * 0.56);

  function handleMomentumEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const page = Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1));
    setActiveIndex(Math.max(0, Math.min(slides.length - 1, page)));
  }

  function scrollToSlide(index: number) {
    setActiveIndex(index);
    scrollRef.current?.scrollTo({ x: index * width, animated: true });
  }

  function handleNext() {
    if (isLast) {
      onComplete();
      return;
    }
    scrollToSlide(activeIndex + 1);
  }

  const nextWidth = scrollX.interpolate({
    inputRange: [0, width, width * 2],
    outputRange: [118, 118, 178],
    extrapolate: 'clamp',
  });

  return (
    <View style={styles.root}>
      <StatusBar barStyle="light-content" />

      {/* Top Hero Image Stage with parallax cross-fade */}
      <View style={[styles.heroStage, { height: heroHeight }]}>
        {slides.map((slide, index) => {
          const farm = farms[index] ?? farms[0] ?? null;
          const coverUrl = getCoverMediaUrl(farm);
          const opacity = scrollX.interpolate({
            inputRange: [(index - 1) * width, index * width, (index + 1) * width],
            outputRange: [0, 1, 0],
            extrapolate: 'clamp',
          });
          const imgScale = scrollX.interpolate({
            inputRange: [(index - 1) * width, index * width, (index + 1) * width],
            outputRange: [1.1, 1.02, 1.1],
            extrapolate: 'clamp',
          });
          const imgShift = scrollX.interpolate({
            inputRange: [(index - 1) * width, index * width, (index + 1) * width],
            outputRange: [24, 0, -24],
            extrapolate: 'clamp',
          });

          return (
            <Animated.View
              key={slide.id}
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, { opacity }]}
            >
              <VillageFallbackScene
                gradId={`welcome-scene-${slide.id}`}
                gradStart={slide.gradStart}
                gradEnd={slide.gradEnd}
                width={width}
                height={heroHeight}
              />
              {coverUrl ? (
                <Animated.View
                  style={[
                    StyleSheet.absoluteFill,
                    { transform: [{ scale: imgScale }, { translateX: imgShift }] },
                  ]}
                >
                  <Image source={{ uri: coverUrl }} style={styles.heroPhoto} resizeMode="cover" />
                  <View style={styles.photoScrimTop} />
                  <View style={styles.photoScrimBottom} />
                </Animated.View>
              ) : null}

              {/* Floating warm location / mood pill */}
              <View style={styles.photoPillWrap}>
                <View style={styles.photoPill}>
                  <AppIcon name={slide.photoIcon} size={14} color="#FFFFFF" strokeWidth={2.2} />
                  <Text style={styles.photoPillText}>
                    {index === 0 && farm?.district?.nameEn
                      ? `${farm.city ? `${farm.city}, ` : ''}${farm.district.nameEn}`
                      : slide.photoLabel}
                  </Text>
                </View>
              </View>
            </Animated.View>
          );
        })}

        {/* Persistent Top Overlay Bar */}
        <View style={[styles.topBar, { paddingTop: Math.max(insets.top, 12) }]}>
          <View style={styles.brandMark}>
            <Image source={APP_LOGO_SOURCE} style={styles.brandLogoImg} resizeMode="contain" />
            <Text style={styles.brandMarkText}>TTPS</Text>
          </View>

          <View style={styles.topRightRow}>
            {onChangeLocale ? (
              <Pressable
                onPress={() => onChangeLocale(locale === 'en' ? 'ta' : 'en')}
                accessibilityRole="button"
                accessibilityLabel="Switch language"
                style={styles.glassPill}
              >
                <Text style={styles.glassPillText}>{locale === 'en' ? 'தமிழ்' : 'EN'}</Text>
              </Pressable>
            ) : null}
            {!isLast ? (
              <Pressable
                onPress={() => scrollToSlide(slides.length - 1)}
                accessibilityRole="button"
                accessibilityLabel="Skip welcome tour"
                style={styles.glassPill}
              >
                <Text style={styles.glassPillText}>{locale === 'en' ? 'Skip' : 'தவிர்'}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>

      {/* Curved Warm Alabaster Storytelling Sheet */}
      <View style={styles.sheet}>
        <Animated.ScrollView
          ref={scrollRef}
          horizontal
          pagingEnabled
          bounces={false}
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={16}
          onMomentumScrollEnd={handleMomentumEnd}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
            useNativeDriver: false,
          })}
          style={styles.flexOne}
        >
          {slides.map((slide, index) => {
            const textOpacity = scrollX.interpolate({
              inputRange: [(index - 0.7) * width, index * width, (index + 0.7) * width],
              outputRange: [0.2, 1, 0.2],
              extrapolate: 'clamp',
            });
            const textShift = scrollX.interpolate({
              inputRange: [(index - 1) * width, index * width, (index + 1) * width],
              outputRange: [26, 0, -26],
              extrapolate: 'clamp',
            });

            return (
              <View key={slide.id} style={[styles.slideCopyWrap, { width }]}>
                <Animated.View
                  style={[
                    styles.copyInner,
                    { opacity: textOpacity, transform: [{ translateX: textShift }] },
                  ]}
                >
                  <Text style={[styles.eyebrow, { color: slide.accentColor }]}>
                    {slide.eyebrow}
                  </Text>
                  <Text style={styles.title}>{slide.title}</Text>
                  <Text style={styles.body}>{slide.body}</Text>

                  <View style={styles.highlightRow}>
                    {slide.highlights.map((chip) => (
                      <View
                        key={chip.label}
                        style={[styles.highlightChip, { backgroundColor: slide.accentBg }]}
                      >
                        <AppIcon
                          name={chip.icon}
                          size={13}
                          color={slide.accentColor}
                          strokeWidth={2.2}
                        />
                        <Text style={[styles.highlightText, { color: slide.accentColor }]}>
                          {chip.label}
                        </Text>
                      </View>
                    ))}
                  </View>
                </Animated.View>
              </View>
            );
          })}
        </Animated.ScrollView>

        {/* Bottom Controls */}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) }]}>
          <View style={styles.dotsRow}>
            {slides.map((slide, index) => {
              const dotWidth = scrollX.interpolate({
                inputRange: [(index - 1) * width, index * width, (index + 1) * width],
                outputRange: [8, 28, 8],
                extrapolate: 'clamp',
              });
              const dotColor = scrollX.interpolate({
                inputRange: [(index - 1) * width, index * width, (index + 1) * width],
                outputRange: ['#D6CFC2', colors.deepHarvestGreen, '#D6CFC2'],
                extrapolate: 'clamp',
              });
              return (
                <Animated.View
                  key={slide.id}
                  style={[styles.dot, { width: dotWidth, backgroundColor: dotColor }]}
                />
              );
            })}
          </View>

          <View style={styles.actionRow}>
            {!isAuthenticated ? (
              <Pressable
                onPress={onSignIn}
                accessibilityRole="button"
                accessibilityLabel="Sign in"
                style={styles.signInBtn}
              >
                <Text style={styles.signInText}>
                  {locale === 'en' ? 'Sign in' : 'உள்நுழைய'}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.signInSpacer} />
            )}

            <Animated.View style={{ width: nextWidth }}>
              <Pressable
                onPress={handleNext}
                accessibilityRole="button"
                accessibilityLabel={isLast ? 'Explore Farms' : 'Next'}
                style={styles.nextBtn}
              >
                <Text style={styles.nextBtnText}>
                  {isLast
                    ? locale === 'en'
                      ? 'Explore Farms'
                      : 'தொடங்குங்கள்'
                    : locale === 'en'
                      ? 'Next'
                      : 'அடுத்து'}
                </Text>
                <AppIcon name="arrow-right" size={18} color="#FFFFFF" strokeWidth={2.3} />
              </Pressable>
            </Animated.View>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.warmAlabaster,
  },
  flexOne: {
    flex: 1,
  },
  heroStage: {
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  heroPhoto: {
    width: '100%',
    height: '100%',
  },
  photoScrimTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 110,
    backgroundColor: 'rgba(14, 34, 21, 0.34)',
  },
  photoScrimBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 120,
    backgroundColor: 'rgba(14, 34, 21, 0.38)',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    zIndex: 10,
  },
  brandMark: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: radius.pill,
    paddingLeft: 4,
    paddingRight: 12,
    paddingVertical: 4,
  },
  brandLogoImg: {
    width: 24,
    height: 24,
  },
  brandMarkText: {
    color: colors.deepHarvestGreen,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  topRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  glassPill: {
    backgroundColor: 'rgba(19, 56, 34, 0.56)',
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
  },
  glassPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  photoPillWrap: {
    position: 'absolute',
    bottom: 42,
    left: spacing.lg,
  },
  photoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(19, 56, 34, 0.78)',
    borderRadius: radius.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
  },
  photoPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  sheet: {
    flex: 1,
    marginTop: -28,
    backgroundColor: colors.warmAlabaster,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    paddingTop: 26,
    justifyContent: 'space-between',
    shadowColor: '#0E2A19',
    shadowOpacity: 0.14,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -6 },
    elevation: 8,
  },
  slideCopyWrap: {
    paddingHorizontal: spacing.lg,
    justifyContent: 'flex-start',
  },
  copyInner: {
    gap: 11,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  title: {
    color: colors.deepHarvestGreen,
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
  },
  body: {
    color: colors.textSecondary,
    fontSize: 15,
    lineHeight: 22,
  },
  highlightRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  highlightChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  highlightText: {
    fontSize: 12,
    fontWeight: '700',
  },
  footer: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xs,
    gap: 18,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    height: 8,
    borderRadius: radius.pill,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  signInBtn: {
    paddingVertical: 12,
    paddingHorizontal: 6,
  },
  signInSpacer: {
    width: 48,
  },
  signInText: {
    color: colors.deepHarvestGreen,
    fontSize: 15,
    fontWeight: '700',
  },
  nextBtn: {
    height: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.deepHarvestGreen,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 20,
    shadowColor: '#0E2A19',
    shadowOpacity: 0.22,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  nextBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
