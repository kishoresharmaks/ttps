import { StyleSheet } from 'react-native';
import { colors, spacing } from '../../theme';
import { AppButton } from './AppButton';
import { AppCard } from './AppCard';
import { AppText } from './AppText';

export interface ErrorStateProps {
  title?: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  retryLabel = 'Try Again',
  onRetry,
}: ErrorStateProps) {
  return (
    <AppCard elevated={false} style={styles.card} accessibilityRole="alert">
      <AppText variant="h3" color="error">
        {title}
      </AppText>
      <AppText variant="bodySmall" color="textPrimary">
        {message}
      </AppText>
      {onRetry ? (
        <AppButton label={retryLabel} onPress={onRetry} variant="secondary" style={styles.action} />
      ) : null}
    </AppCard>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.errorSurface,
    borderColor: colors.error,
    gap: spacing.xs,
  },
  action: {
    marginTop: spacing.xxs,
    alignSelf: 'flex-start',
  },
});
