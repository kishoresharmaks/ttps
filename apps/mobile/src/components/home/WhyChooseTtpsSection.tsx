import { SupportedLocale } from '@ttps/shared';
import { StyleSheet, View } from 'react-native';
import { colors, radius, sizes, spacing } from '../../theme';
import { AppIcon, AppText } from '../ui';
import { HOME_COPY } from './home-helpers';

export interface WhyChooseTtpsSectionProps {
  locale: SupportedLocale;
}

export function WhyChooseTtpsSection({ locale }: WhyChooseTtpsSectionProps) {
  const copy = HOME_COPY[locale];
  const firstRow = copy.pillars.slice(0, 2);
  const secondRow = copy.pillars.slice(2, 4);

  return (
    <View style={styles.container}>
      <View style={styles.headingBlock}>
        <AppText variant="h2" color="deepHarvestGreen">
          {copy.whyHeading}
        </AppText>
        <AppText variant="bodySmall" color="textSecondary">
          {copy.whySubtitle}
        </AppText>
      </View>

      {[firstRow, secondRow].map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((pillar) => (
            <View key={pillar.key} style={styles.pillarCard}>
              <View style={styles.iconCircle}>
                <AppIcon
                  name={pillar.icon}
                  size={20}
                  color={colors.deepHarvestGreen}
                  strokeWidth={2}
                />
              </View>
              <AppText variant="label" color="textPrimary">
                {pillar.title}
              </AppText>
              <AppText variant="caption" color="textSecondary">
                {pillar.description}
              </AppText>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.sm,
  },
  headingBlock: {
    gap: 2,
  },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  pillarCard: {
    flex: 1,
    minHeight: 136,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
  iconCircle: {
    width: sizes.minTouchTarget,
    height: sizes.minTouchTarget,
    borderRadius: radius.pill,
    backgroundColor: colors.softSage,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
