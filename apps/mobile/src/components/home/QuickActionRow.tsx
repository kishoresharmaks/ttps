import { SupportedLocale } from '@ttps/shared';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, shadows, sizes, spacing } from '../../theme';
import { AppIcon, AppText } from '../ui';
import { HOME_COPY } from './home-helpers';

export interface QuickActionRowProps {
  locale: SupportedLocale;
  onOpenGroupVisit: () => void;
  onOpenVisitPoints: () => void;
}

export function QuickActionRow({
  locale,
  onOpenGroupVisit,
  onOpenVisitPoints,
}: QuickActionRowProps) {
  const copy = HOME_COPY[locale];

  return (
    <View style={styles.row}>
      <Pressable
        onPress={onOpenGroupVisit}
        accessibilityRole="button"
        accessibilityLabel={`${copy.groupVisitTitle}. ${copy.groupVisitDesc}`}
        android_ripple={{ color: 'rgba(250, 249, 246, 0.2)' }}
        style={({ pressed }) => [
          styles.card,
          styles.groupCard,
          shadows.card,
          pressed ? styles.pressed : undefined,
        ]}
      >
        <View style={styles.iconRow}>
          <View style={styles.groupIconBadge}>
            <AppIcon name="users" size={20} color={colors.warmAlabaster} strokeWidth={2} />
          </View>
          <AppIcon name="arrow-right" size={18} color={colors.softSage} strokeWidth={2} />
        </View>

        <View style={styles.textBlock}>
          <AppText variant="h3" color="textOnPrimary">
            {copy.groupVisitTitle}
          </AppText>
          <AppText variant="caption" color="softSage">
            {copy.groupVisitDesc}
          </AppText>
        </View>
      </Pressable>

      <Pressable
        onPress={onOpenVisitPoints}
        accessibilityRole="button"
        accessibilityLabel={`${copy.visitPointsTitle}. ${copy.visitPointsDesc}`}
        android_ripple={{ color: colors.surfaceTint }}
        style={({ pressed }) => [
          styles.card,
          styles.pointsCard,
          shadows.card,
          pressed ? styles.pressed : undefined,
        ]}
      >
        <View style={styles.iconRow}>
          <View style={styles.pointsIconBadge}>
            <AppIcon name="award" size={20} color={colors.terracottaAccent} strokeWidth={2} />
          </View>
          <AppIcon name="chevron-right" size={18} color={colors.deepHarvestGreen} strokeWidth={2} />
        </View>

        <View style={styles.textBlock}>
          <AppText variant="h3" color="deepHarvestGreen">
            {copy.visitPointsTitle}
          </AppText>
          <AppText variant="caption" color="textSecondary">
            {copy.visitPointsDesc}
          </AppText>
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  card: {
    flex: 1,
    minHeight: 120,
    borderRadius: 20,
    padding: spacing.md,
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  groupCard: {
    backgroundColor: colors.deepHarvestGreen,
  },
  pointsCard: {
    backgroundColor: colors.softSage,
    borderWidth: 1,
    borderColor: colors.border,
  },
  iconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupIconBadge: {
    width: sizes.minTouchTarget,
    height: sizes.minTouchTarget,
    borderRadius: radius.md,
    backgroundColor: 'rgba(250, 249, 246, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pointsIconBadge: {
    width: sizes.minTouchTarget,
    height: sizes.minTouchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textBlock: {
    gap: 2,
  },
  pressed: {
    opacity: 0.9,
  },
});
