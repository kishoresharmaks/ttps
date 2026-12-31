import { StyleSheet } from 'react-native';
import { spacing } from '../../theme';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';

export interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, description, actionLabel, onAction }: EmptyStateProps) {
  return (
    <AppCard tone="sand" elevated={false} style={styles.card}>
      <AppText variant="h3" color="deepHarvestGreen">
        {title}
      </AppText>
      {description ? (
        <AppText variant="bodySmall" color="textSecondary">
          {description}
        </AppText>
      ) : null}
      {actionLabel && onAction ? (
        <AppButton label={actionLabel} onPress={onAction} variant="outline" style={styles.action} />
      ) : null}
    </AppCard>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'flex-start',
    gap: spacing.xs,
  },
  action: {
    marginTop: spacing.xxs,
  },
});
