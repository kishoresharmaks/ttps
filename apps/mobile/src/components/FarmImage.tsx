import { useState } from 'react';
import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { AppText } from './ui';
import { resolveMobileMediaUrl } from '../mobile-api';
import { colors, radius, spacing } from '../theme';

export interface FarmImageProps {
  url?: string | null;
  fallbackTitle: string;
  height?: number;
  aspectRatio?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function FarmImage({
  url,
  fallbackTitle,
  height = 160,
  aspectRatio,
  borderRadius,
  style,
}: FarmImageProps) {
  const [failed, setFailed] = useState(false);
  const sizeStyle: ViewStyle = aspectRatio ? { aspectRatio } : { height };
  const radiusStyle: ViewStyle | undefined =
    borderRadius !== undefined ? { borderRadius } : undefined;

  if (!url || failed) {
    const initial = fallbackTitle.trim().slice(0, 1).toUpperCase() || 'T';
    return (
      <View
        style={[styles.placeholder, sizeStyle, radiusStyle, style]}
        accessibilityLabel={fallbackTitle}
      >
        <View style={styles.emblem}>
          <AppText variant="h2" color="deepHarvestGreen">
            {initial}
          </AppText>
        </View>
        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          Photo unavailable
        </AppText>
      </View>
    );
  }

  return (
    <View style={[styles.frame, sizeStyle, radiusStyle, style]}>
      <Image
        source={{ uri: resolveMobileMediaUrl(url) }}
        style={styles.image}
        resizeMode="cover"
        onError={() => setFailed(true)}
        accessibilityLabel={fallbackTitle}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    width: '100%',
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.sandSurface,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    width: '100%',
    borderRadius: radius.md,
    backgroundColor: colors.sandSurface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xxs,
    padding: spacing.sm,
  },
  emblem: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
