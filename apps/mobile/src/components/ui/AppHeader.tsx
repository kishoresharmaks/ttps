import { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, sizes, spacing } from '../../theme';
import { AppText } from './AppText';

export interface AppHeaderProps {
  title: string;
  subtitle?: string;
  badge?: string;
  onBack?: () => void;
  backLabel?: string;
  rightSlot?: ReactNode;
}

export function AppHeader({
  title,
  subtitle,
  badge,
  onBack,
  backLabel = 'Back',
  rightSlot,
}: AppHeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.topRow}>
        <View style={styles.titleBlock}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              style={styles.backButton}
            >
              <AppText variant="label" color="deepHarvestGreen">
                ← {backLabel}
              </AppText>
            </Pressable>
          ) : null}
          {badge ? (
            <AppText variant="caption" color="terracottaAccent" style={styles.badge}>
              {badge}
            </AppText>
          ) : null}
          <AppText variant="h1" color="deepHarvestGreen" numberOfLines={2}>
            {title}
          </AppText>
          {subtitle ? (
            <AppText variant="bodySmall" color="textSecondary" numberOfLines={2}>
              {subtitle}
            </AppText>
          ) : null}
        </View>
        {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: colors.warmAlabaster,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  titleBlock: {
    flex: 1,
    gap: spacing.xxs,
  },
  backButton: {
    minHeight: sizes.minTouchTarget,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    paddingRight: spacing.sm,
  },
  badge: {
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  rightSlot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    borderRadius: radius.sm,
  },
});
