import { SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import { Pressable, StyleSheet, View } from 'react-native';
import type { MobileFarmCardItem } from '../../mobile-api';
import { colors, radius, shadows, sizes, spacing } from '../../theme';
import { FarmImage } from '../FarmImage';
import { AppIcon, AppText } from '../ui';
import { HOME_COPY, getCoverMediaUrl, getPartnerBrandLabel } from './home-helpers';

export interface FeaturedFarmSpotlightProps {
  farm: MobileFarmCardItem;
  locale: SupportedLocale;
  onPress: (slug: string) => void;
}

export function FeaturedFarmSpotlight({ farm, locale, onPress }: FeaturedFarmSpotlightProps) {
  const t = getTranslations(locale);
  const copy = HOME_COPY[locale];
  const name = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
  const district = pickBilingualText(
    { en: farm.district.nameEn, ta: farm.district.nameTa },
    locale,
  );
  const categoryLabel = farm.category
    ? pickBilingualText({ en: farm.category.labelEn, ta: farm.category.labelTa }, locale)
    : null;
  const partnerLabel = getPartnerBrandLabel(farm);
  const coverUrl = getCoverMediaUrl(farm);
  const locationText = farm.city ? `${farm.city}, ${district}` : district;

  return (
    <Pressable
      onPress={() => onPress(farm.slug)}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${locationText}. ${copy.viewFarmCta}`}
      android_ripple={{ color: colors.surfaceTint }}
      style={({ pressed }) => [styles.card, shadows.raised, pressed ? styles.pressed : undefined]}
    >
      <View style={styles.imageContainer}>
        <FarmImage
          url={coverUrl}
          fallbackTitle={name}
          aspectRatio={16 / 10}
          borderRadius={0}
        />
        <View style={styles.verifiedBadge}>
          <AppIcon name="shield-check" size={14} color={colors.deepHarvestGreen} strokeWidth={2.2} />
          <AppText variant="caption" color="deepHarvestGreen" numberOfLines={1}>
            {copy.verifiedLabel}
          </AppText>
        </View>
      </View>

      <View style={styles.body}>
        <View style={styles.pillRow}>
          {categoryLabel ? (
            <View style={styles.categoryPill}>
              <AppText variant="caption" color="deepHarvestGreen">
                {categoryLabel}
              </AppText>
            </View>
          ) : null}
          {partnerLabel ? (
            <View style={styles.partnerPill}>
              <AppText variant="caption" color="terracottaAccent">
                {partnerLabel}
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={styles.titleBlock}>
          <AppText variant="h2" color="textPrimary">
            {name}
          </AppText>
          <View style={styles.locationRow}>
            <AppIcon name="map-pin" size={15} color={colors.terracottaAccent} strokeWidth={2} />
            <AppText variant="bodySmall" color="textSecondary" style={styles.locationText}>
              {locationText}
            </AppText>
          </View>
        </View>

        <View style={styles.metaRow}>
          {farm.hasFarmStay ? (
            <View style={styles.metaChip}>
              <AppIcon name="home" size={13} color={colors.deepHarvestGreen} strokeWidth={2} />
              <AppText variant="caption" color="deepHarvestGreen">
                {t.web.farmStayBadge}
              </AppText>
            </View>
          ) : null}
          {farm.hasDining ? (
            <View style={styles.metaChip}>
              <AppIcon name="utensils" size={13} color={colors.deepHarvestGreen} strokeWidth={2} />
              <AppText variant="caption" color="deepHarvestGreen">
                {t.web.diningBadge}
              </AppText>
            </View>
          ) : null}
          {farm.groupVisitSuitable ? (
            <View style={styles.metaChip}>
              <AppIcon name="users" size={13} color={colors.deepHarvestGreen} strokeWidth={2} />
              <AppText variant="caption" color="deepHarvestGreen">
                {copy.groupSuitableLabel}
              </AppText>
            </View>
          ) : null}
        </View>

        <View style={styles.ctaBar}>
          <AppText variant="button" color="deepHarvestGreen">
            {copy.viewFarmCta}
          </AppText>
          <View style={styles.ctaArrowCircle}>
            <AppIcon name="arrow-right" size={16} color={colors.textOnPrimary} strokeWidth={2.2} />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  imageContainer: {
    position: 'relative',
    width: '100%',
    backgroundColor: colors.sandSurface,
  },
  verifiedBadge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(250, 249, 246, 0.94)',
    borderWidth: 1,
    borderColor: colors.border,
  },
  body: {
    padding: spacing.md,
    gap: spacing.sm,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  categoryPill: {
    backgroundColor: colors.softSage,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  partnerPill: {
    backgroundColor: colors.warmTerracottaTint,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: 'rgba(212, 101, 47, 0.25)',
  },
  titleBlock: {
    gap: spacing.xxs,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  locationText: {
    flexShrink: 1,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.xs,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.sandSurface,
  },
  ctaBar: {
    marginTop: spacing.xxs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
    minHeight: sizes.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ctaArrowCircle: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.deepHarvestGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.93,
  },
});
