import { SupportedLocale } from '@ttps/shared';
import { StyleSheet, View } from 'react-native';
import { colors, radius, sizes, spacing } from '../../theme';
import { AppButton, AppIcon, AppText } from '../ui';
import { HOME_COPY } from './home-helpers';

export interface GroupProgramsBannerProps {
  locale: SupportedLocale;
  onExploreGroupPrograms: () => void;
}

export function GroupProgramsBanner({
  locale,
  onExploreGroupPrograms,
}: GroupProgramsBannerProps) {
  const copy = HOME_COPY[locale];

  return (
    <View style={styles.banner}>
      <View style={styles.headerRow}>
        <View style={styles.iconBadge}>
          <AppIcon name="users" size={22} color={colors.terracottaAccent} strokeWidth={2} />
        </View>
        <View style={styles.eyebrowPill}>
          <AppText variant="caption" color="terracottaAccent">
            {copy.bannerEyebrow}
          </AppText>
        </View>
      </View>

      <View style={styles.copyBlock}>
        <AppText variant="h2" color="deepHarvestGreen">
          {copy.bannerTitle}
        </AppText>
        <AppText variant="bodySmall" color="textSecondary">
          {copy.bannerDesc}
        </AppText>
      </View>

      <AppButton
        label={copy.bannerCta}
        onPress={onExploreGroupPrograms}
        variant="secondary"
        style={styles.cta}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: 20,
    backgroundColor: colors.warmTerracottaTint,
    borderWidth: 1,
    borderColor: 'rgba(212, 101, 47, 0.28)',
    padding: spacing.lg,
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  iconBadge: {
    width: sizes.minTouchTarget,
    height: sizes.minTouchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(212, 101, 47, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrowPill: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  copyBlock: {
    gap: spacing.xxs,
  },
  cta: {
    alignSelf: 'flex-start',
  },
});
