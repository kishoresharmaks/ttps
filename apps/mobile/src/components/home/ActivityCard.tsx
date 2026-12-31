import { SupportedLocale, pickBilingualText } from '@ttps/shared';
import { memo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { type MobileCatalogueItem, resolveMobileMediaUrl } from '../../mobile-api';
import { AppIcon } from '../ui';
import { formatVerifiedFarmCount, getActivityIconName } from './activity-helpers';

export {
  ACTIVITY_GROUP_CHIPS,
  formatVerifiedFarmCount,
  getActivityGroup,
  getActivityIconName,
  type ActivityGroup,
} from './activity-helpers';

const FOREST_GREEN = '#244B35';
const WARM_IVORY = '#FAF6EE';
const SAND_FALLBACK = '#EDE7DA';

export interface ActivityCardProps {
  activity: MobileCatalogueItem;
  locale: SupportedLocale;
  onPress: (activity: MobileCatalogueItem) => void;
  style?: StyleProp<ViewStyle>;
}

export const ActivityCard = memo(function ActivityCard({
  activity,
  locale,
  onPress,
  style,
}: ActivityCardProps) {
  const scale = useRef(new Animated.Value(1)).current;
  const [imageFailed, setImageFailed] = useState(false);

  const label = pickBilingualText({ en: activity.labelEn, ta: activity.labelTa }, locale);
  const iconName = getActivityIconName(`${activity.code} ${activity.labelEn}`);
  const resolvedImage = activity.imageUrl ? resolveMobileMediaUrl(activity.imageUrl) : null;
  const farmCount =
    typeof activity.verifiedFarmCount === 'number' ? activity.verifiedFarmCount : null;
  const countText = farmCount !== null ? formatVerifiedFarmCount(farmCount, locale) : null;
  const gradientId = `actGrad_${activity.id}`;

  const handlePressIn = () => {
    Animated.spring(scale, {
      toValue: 0.96,
      speed: 44,
      bounciness: 0,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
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
      onPress={() => onPress(activity)}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      accessibilityRole="button"
      accessibilityLabel={countText ? `${label}, ${countText}` : label}
      style={style}
    >
      <Animated.View style={[styles.card, { transform: [{ scale }] }]}>
        {resolvedImage && !imageFailed ? (
          <Image
            source={{ uri: resolvedImage }}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            onError={() => setImageFailed(true)}
            accessibilityLabel={label}
          />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.fallbackBg]}>
            <AppIcon name={iconName} size={32} color={FOREST_GREEN} strokeWidth={1.6} />
          </View>
        )}

        {/* Smooth SVG bottom scrim gradient — zero native dependency, OTA-safe */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor="#0E1B13" stopOpacity="0" />
                <Stop offset="42%" stopColor="#0E1B13" stopOpacity="0.14" />
                <Stop offset="74%" stopColor="#0E1B13" stopOpacity="0.62" />
                <Stop offset="100%" stopColor="#0B160F" stopOpacity="0.88" />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill={`url(#${gradientId})`} />
          </Svg>
        </View>

        {/* Bottom Content Overlay */}
        <View style={styles.overlayBottom}>
          <View style={styles.titleBlock}>
            <View style={styles.titleRow}>
              <View style={styles.iconWrap}>
                <AppIcon name={iconName} size={15} color="#FFFFFF" strokeWidth={2.2} />
              </View>
              <Text style={styles.title} numberOfLines={2}>
                {label}
              </Text>
            </View>

            <View style={styles.footerRow}>
              {countText ? (
                <View style={styles.countBadge}>
                  <AppIcon name="map-pin" size={11} color={FOREST_GREEN} strokeWidth={2.4} />
                  <Text style={styles.countText} numberOfLines={1}>
                    {countText}
                  </Text>
                </View>
              ) : (
                <View />
              )}

              <View style={styles.arrowCircle}>
                <AppIcon name="arrow-right" size={15} color={FOREST_GREEN} strokeWidth={2.5} />
              </View>
            </View>
          </View>
        </View>
      </Animated.View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    width: '100%',
    aspectRatio: 1.25,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: SAND_FALLBACK,
    justifyContent: 'flex-end',
  },
  fallbackBg: {
    backgroundColor: '#E6EEE8',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 32,
  },
  overlayBottom: {
    paddingHorizontal: 11,
    paddingBottom: 10,
    paddingTop: 18,
  },
  titleBlock: {
    gap: 7,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  iconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 1,
  },
  title: {
    flex: 1,
    fontSize: 15.5,
    lineHeight: 19,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
    textShadowColor: 'rgba(0, 0, 0, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  countBadge: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: WARM_IVORY,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  countText: {
    fontSize: 11,
    fontWeight: '700',
    color: FOREST_GREEN,
    letterSpacing: 0.05,
  },
  arrowCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
});
