import { SUPPORTED_LOCALES, SupportedLocale, getTranslations } from '@ttps/shared';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { resolveMobileMediaUrl } from '../../mobile-api';
import { APP_LOGO_SOURCE } from '../../lib/brand-assets';
import { colors, radius, shadows, sizes, spacing } from '../../theme';
import { AppIcon, AppText } from '../ui';
import { HOME_COPY } from './home-helpers';

export interface HomeHeroSectionProps {
  locale: SupportedLocale;
  heroImageUrl?: string | null;
  onChangeLocale: (next: SupportedLocale) => void;
  onExplore: () => void;
}

export function HomeHeroSection({
  locale,
  heroImageUrl,
  onChangeLocale,
  onExplore,
}: HomeHeroSectionProps) {
  const t = getTranslations(locale);
  const copy = HOME_COPY[locale];
  const [imageFailed, setImageFailed] = useState(false);
  const showImage = Boolean(heroImageUrl) && !imageFailed;

  return (
    <View style={[styles.heroCard, shadows.raised]}>
      {showImage ? (
        <Image
          source={{ uri: resolveMobileMediaUrl(heroImageUrl!) }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={StyleSheet.absoluteFill} accessibilityElementsHidden>
          <View style={styles.organicOrbLarge} />
          <View style={styles.organicOrbAccent} />
          <View style={styles.organicOrbSmall} />
        </View>
      )}

      <View
        style={[
          StyleSheet.absoluteFill,
          showImage ? styles.imageOverlay : styles.solidOverlay,
        ]}
        accessibilityElementsHidden
      />

      <View style={styles.inner}>
        <View style={styles.topRow}>
          <View style={styles.brandPill}>
            <Image source={APP_LOGO_SOURCE} style={styles.brandLogoImg} resizeMode="contain" />
            <AppText variant="caption" color="textOnPrimary" numberOfLines={1}>
              {copy.heroBrand}
            </AppText>
          </View>

          <View style={styles.langGroup}>
            {SUPPORTED_LOCALES.map((loc) => {
              const active = loc === locale;
              return (
                <Pressable
                  key={loc}
                  onPress={() => onChangeLocale(loc)}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Switch language to ${t.common.languages[loc]}`}
                  style={({ pressed }) => [
                    styles.langChip,
                    active ? styles.langChipActive : undefined,
                    pressed ? styles.pressed : undefined,
                  ]}
                >
                  <AppText
                    variant="caption"
                    color={active ? 'deepHarvestGreen' : 'textOnPrimary'}
                    numberOfLines={1}
                  >
                    {loc === 'en' ? 'EN' : t.common.languages[loc]}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.copyBlock}>
          <AppText variant="display" color="textOnPrimary">
            {copy.heroHeadline}
          </AppText>
          <AppText variant="body" color="textOnPrimary" style={styles.description}>
            {copy.heroDescription}
          </AppText>
        </View>

        <View style={styles.footerRow}>
          <Pressable
            onPress={onExplore}
            accessibilityRole="button"
            accessibilityLabel={copy.heroCta}
            android_ripple={{ color: colors.overlay }}
            style={({ pressed }) => [styles.ctaButton, pressed ? styles.pressed : undefined]}
          >
            <AppText variant="button" color="textOnAccent" numberOfLines={1}>
              {copy.heroCta}
            </AppText>
            <AppIcon name="arrow-right" size={16} color={colors.textOnAccent} strokeWidth={2.2} />
          </Pressable>

          <View style={styles.trustRow}>
            <AppIcon name="shield-check" size={15} color={colors.softSage} strokeWidth={2} />
            <AppText variant="caption" color="softSage" style={styles.trustText}>
              {copy.heroTrustNote}
            </AppText>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heroCard: {
    minHeight: 264,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: colors.deepHarvestGreen,
  },
  imageOverlay: {
    backgroundColor: colors.heroOverlay,
  },
  solidOverlay: {
    backgroundColor: 'rgba(19, 56, 34, 0.28)',
  },
  organicOrbLarge: {
    position: 'absolute',
    right: -46,
    top: -40,
    width: 196,
    height: 196,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(231, 239, 233, 0.1)',
  },
  organicOrbAccent: {
    position: 'absolute',
    left: -58,
    bottom: -64,
    width: 180,
    height: 180,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(212, 101, 47, 0.24)',
  },
  organicOrbSmall: {
    position: 'absolute',
    right: 48,
    bottom: 24,
    width: 82,
    height: 82,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(242, 236, 225, 0.08)',
  },
  inner: {
    padding: spacing.lg,
    justifyContent: 'space-between',
    gap: spacing.md,
    minHeight: 264,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: 4,
    paddingRight: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(250, 249, 246, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(250, 249, 246, 0.25)',
    minHeight: 34,
  },
  brandLogoImg: {
    width: 24,
    height: 24,
  },
  langGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(250, 249, 246, 0.32)',
    backgroundColor: 'rgba(19, 56, 34, 0.5)',
    gap: 2,
  },
  langChip: {
    minHeight: 32,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  langChipActive: {
    backgroundColor: colors.warmAlabaster,
  },
  copyBlock: {
    gap: spacing.xs,
  },
  description: {
    opacity: 0.94,
    maxWidth: 340,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  ctaButton: {
    minHeight: sizes.buttonHeight,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.terracottaAccent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  trustText: {
    flexShrink: 1,
  },
  pressed: {
    opacity: 0.88,
  },
});
