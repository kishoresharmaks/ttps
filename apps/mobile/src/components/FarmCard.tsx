import { SupportedLocale, getTranslations, pickBilingualText } from '@ttps/shared';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { MobileFarmCardItem } from '../mobile-api';
import { colors, radius, shadows, spacing } from '../theme';
import { FarmImage } from './FarmImage';
import { AppText } from './ui';

export interface FarmCardProps {
  farm: MobileFarmCardItem;
  locale: SupportedLocale;
  onPress: (slug: string) => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function FarmCard({ farm, locale, onPress, compact = false, style }: FarmCardProps) {
  const t = getTranslations(locale);
  const name = pickBilingualText({ en: farm.name, ta: farm.nameTa }, locale);
  const district = pickBilingualText(
    { en: farm.district.nameEn, ta: farm.district.nameTa },
    locale,
  );
  const categoryLabel = farm.category
    ? pickBilingualText({ en: farm.category.labelEn, ta: farm.category.labelTa }, locale)
    : null;

  const partnerLabel =
    farm.partnerType === 'INDEPENDENT' && farm.partnerBrandName
      ? farm.partnerBrandName
      : farm.partnerType === 'FRANCHISE'
        ? farm.partnerBrandName || 'TTPS Franchise'
        : null;

  return (
    <Pressable
      onPress={() => onPress(farm.slug)}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${district}`}
      android_ripple={{ color: colors.surfaceTint }}
      style={({ pressed }) => [
        styles.card,
        compact ? styles.cardCompact : undefined,
        shadows.card,
        pressed ? styles.pressed : undefined,
        style,
      ]}
    >
      <FarmImage
        url={farm.media[0]?.url}
        fallbackTitle={name}
        height={compact ? 132 : 168}
      />

      <View style={styles.body}>
        <View style={styles.badgeRow}>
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

        <AppText variant="h3" color="textPrimary" numberOfLines={2}>
          {name}
        </AppText>
        <AppText variant="bodySmall" color="textSecondary" numberOfLines={1}>
          {farm.city ? `${farm.city}, ` : ''}
          {district}
        </AppText>

        <View style={styles.metaRow}>
          {farm.hasDining ? (
            <AppText variant="caption" color="deepHarvestGreen">
              • {t.web.diningBadge}
            </AppText>
          ) : null}
          {farm.hasFarmStay ? (
            <AppText variant="caption" color="deepHarvestGreen">
              • {t.web.farmStayBadge}
            </AppText>
          ) : null}
          {farm.approvedCapacity !== null ? (
            <AppText variant="caption" color="textMuted">
              • Max {farm.approvedCapacity}
            </AppText>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  cardCompact: {
    width: 264,
  },
  pressed: {
    opacity: 0.92,
  },
  body: {
    padding: spacing.sm,
    gap: spacing.xxs,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xxs,
  },
  categoryPill: {
    backgroundColor: colors.surfaceTint,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  partnerPill: {
    backgroundColor: colors.surfaceAccentTint,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 2,
  },
});
