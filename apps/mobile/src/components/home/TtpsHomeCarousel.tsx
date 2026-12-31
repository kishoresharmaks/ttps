import type { SupportedLocale } from '@ttps/shared';
import { useRef } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors, radius, spacing } from '../../theme';
import { FarmImage } from '../FarmImage';
import { AppIcon, AppText } from '../ui';

export interface TtpsPromoItem {
  id: string;
  eyebrow: string;
  title: string;
  cta: string;
  bgColor: string;
  accentCircle: string;
  textColor: 'textOnPrimary' | 'textPrimary';
  pillBg: string;
  pillTextColor: 'deepHarvestGreen' | 'terracottaAccent' | 'textOnPrimary';
  onPress: () => void;
}

export interface TtpsHomeCarouselProps {
  locale: SupportedLocale;
  heroPhotoUrl?: string | null;
  onOpenExplore: () => void;
  onOpenGroupsRewards: () => void;
}

const PROMO_HEIGHT = 152;

export function TtpsHomeCarousel({
  locale,
  heroPhotoUrl,
  onOpenExplore,
  onOpenGroupsRewards,
}: TtpsHomeCarouselProps) {
  const { width } = useWindowDimensions();
  const scrollX = useRef(new Animated.Value(0)).current;

  const promos: TtpsPromoItem[] =
    locale === 'ta'
      ? [
          {
            id: 'verified',
            eyebrow: 'சரிபார்க்கப்பட்ட பண்ணைகள்',
            title: 'கிராமிய வாழ்வின்\nஆன்மாவை உணருங்கள்',
            cta: 'பண்ணைகளைக் காண்க',
            bgColor: colors.deepHarvestGreen,
            accentCircle: '#1F5434',
            textColor: 'textOnPrimary',
            pillBg: colors.warmAlabaster,
            pillTextColor: 'deepHarvestGreen',
            onPress: onOpenExplore,
          },
          {
            id: 'groups',
            eyebrow: 'பள்ளி & நிறுவனங்கள்',
            title: 'உங்கள் குழுவிற்கான\nபண்ணை வருகைகள்',
            cta: 'குழு திட்டங்கள்',
            bgColor: colors.terracottaAccent,
            accentCircle: '#B54E1E',
            textColor: 'textOnPrimary',
            pillBg: colors.warmAlabaster,
            pillTextColor: 'terracottaAccent',
            onPress: onOpenGroupsRewards,
          },
          {
            id: 'rewards',
            eyebrow: 'TTPS நம்பிக்கைப் பரிசு',
            title: 'ஒவ்வொரு வருகைக்கும்\nபுள்ளிகள் பெறுங்கள்',
            cta: 'புள்ளிகளைக் காண்க',
            bgColor: '#1F7A5C',
            accentCircle: '#145942',
            textColor: 'textOnPrimary',
            pillBg: colors.warmAlabaster,
            pillTextColor: 'deepHarvestGreen',
            onPress: onOpenGroupsRewards,
          },
        ]
      : [
          {
            id: 'verified',
            eyebrow: 'Verified Rural Farms',
            title: 'Discover the soul\nof village life',
            cta: 'Explore farms',
            bgColor: colors.deepHarvestGreen,
            accentCircle: '#1F5434',
            textColor: 'textOnPrimary',
            pillBg: colors.warmAlabaster,
            pillTextColor: 'deepHarvestGreen',
            onPress: onOpenExplore,
          },
          {
            id: 'groups',
            eyebrow: 'School & Corporate',
            title: 'Bring your group\ncloser to nature',
            cta: 'Group programs',
            bgColor: colors.terracottaAccent,
            accentCircle: '#B54E1E',
            textColor: 'textOnPrimary',
            pillBg: colors.warmAlabaster,
            pillTextColor: 'terracottaAccent',
            onPress: onOpenGroupsRewards,
          },
          {
            id: 'rewards',
            eyebrow: 'TTPS Visit Points',
            title: 'Earn rewards on\ncompleted visits',
            cta: 'View points',
            bgColor: '#1F7A5C',
            accentCircle: '#145942',
            textColor: 'textOnPrimary',
            pillBg: colors.warmAlabaster,
            pillTextColor: 'deepHarvestGreen',
            onPress: onOpenGroupsRewards,
          },
        ];

  return (
    <View>
      <Animated.ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        accessibilityLabel="TTPS highlights carousel"
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: scrollX } } }],
          { useNativeDriver: false },
        )}
      >
        {promos.map((promo, index) => {
          const inputRange = [(index - 1) * width, index * width, (index + 1) * width];
          const translateX = scrollX.interpolate({
            inputRange,
            outputRange: [34, 0, -34],
            extrapolate: 'clamp',
          });
          const rotate = scrollX.interpolate({
            inputRange,
            outputRange: ['36deg', '0deg', '-36deg'],
            extrapolate: 'clamp',
          });

          return (
            <View key={promo.id} style={[styles.slide, { width }]}>
              <View style={[styles.card, { backgroundColor: promo.bgColor }]}>
                <Svg width={260} height={260} style={styles.rings} pointerEvents="none">
                  <Circle
                    cx={130}
                    cy={130}
                    r={126}
                    stroke="#FAF9F6"
                    strokeOpacity={0.14}
                    strokeWidth={1.5}
                    fill="none"
                  />
                  <Circle cx={130} cy={130} r={100} fill={promo.accentCircle} fillOpacity={0.65} />
                </Svg>

                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.plate,
                    { transform: [{ translateX }, { rotate }] },
                  ]}
                >
                  <FarmImage
                    url={heroPhotoUrl}
                    fallbackTitle="TTPS"
                    height={146}
                    borderRadius={73}
                  />
                </Animated.View>

                <View style={styles.body}>
                  <AppText variant="caption" color={promo.textColor} style={styles.eyebrow}>
                    {promo.eyebrow.toUpperCase()}
                  </AppText>
                  <AppText variant="h1" color={promo.textColor} style={styles.title}>
                    {promo.title}
                  </AppText>
                  <Pressable
                    onPress={promo.onPress}
                    accessibilityRole="button"
                    accessibilityLabel={promo.cta}
                    hitSlop={6}
                    style={({ pressed }) => [
                      styles.ctaPill,
                      { backgroundColor: promo.pillBg },
                      pressed ? styles.pressed : undefined,
                    ]}
                  >
                    <AppText variant="caption" color={promo.pillTextColor}>
                      {promo.cta}
                    </AppText>
                    <AppIcon
                      name="arrow-right"
                      size={13}
                      color={
                        promo.pillTextColor === 'terracottaAccent'
                          ? colors.terracottaAccent
                          : colors.deepHarvestGreen
                      }
                      strokeWidth={2.4}
                    />
                  </Pressable>
                </View>
              </View>
            </View>
          );
        })}
      </Animated.ScrollView>

      <View style={styles.dots}>
        {promos.map((promo, index) => {
          const inputRange = [(index - 1) * width, index * width, (index + 1) * width];
          const dotWidth = scrollX.interpolate({
            inputRange,
            outputRange: [6, 18, 6],
            extrapolate: 'clamp',
          });
          const opacity = scrollX.interpolate({
            inputRange,
            outputRange: [0.25, 1, 0.25],
            extrapolate: 'clamp',
          });
          return (
            <Animated.View
              key={promo.id}
              style={[styles.dot, { width: dotWidth, opacity }]}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  slide: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.xs,
  },
  card: {
    height: PROMO_HEIGHT,
    borderRadius: 22,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  rings: {
    position: 'absolute',
    right: -84,
    top: -54,
  },
  plate: {
    position: 'absolute',
    right: -30,
    top: 3,
    width: 152,
    height: 152,
    borderRadius: 76,
    borderWidth: 3,
    borderColor: 'rgba(250, 249, 246, 0.88)',
    overflow: 'hidden',
    backgroundColor: colors.sandSurface,
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: {
    flex: 1,
    paddingLeft: spacing.lg,
    paddingRight: 132,
    justifyContent: 'center',
    alignItems: 'flex-start',
    gap: 6,
  },
  eyebrow: {
    opacity: 0.85,
    letterSpacing: 1,
  },
  title: {
    lineHeight: 26,
  },
  ctaPill: {
    marginTop: 6,
    minHeight: 32,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
  },
  dot: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.deepHarvestGreen,
  },
  pressed: {
    opacity: 0.86,
  },
});
