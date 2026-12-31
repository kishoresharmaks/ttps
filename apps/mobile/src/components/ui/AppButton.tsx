import { ActivityIndicator, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { colors, radius, sizes, spacing } from '../../theme';
import { AppText } from './AppText';

export type AppButtonVariant = 'primary' | 'secondary' | 'outline';

export interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
}

export function AppButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  accessibilityLabel,
  accessibilityHint,
  style,
}: AppButtonProps) {
  const isDisabled = disabled || loading;

  const containerStyle = isDisabled
    ? styles.disabled
    : variant === 'primary'
      ? styles.primary
      : variant === 'secondary'
        ? styles.secondary
        : styles.outline;

  const textColor = isDisabled
    ? 'disabledText'
    : variant === 'primary' || variant === 'secondary'
      ? 'textOnPrimary'
      : 'deepHarvestGreen';

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      android_ripple={
        isDisabled
          ? undefined
          : { color: variant === 'outline' ? colors.surfaceTint : colors.overlay }
      }
      style={({ pressed }) => [
        styles.base,
        containerStyle,
        pressed && !isDisabled ? styles.pressed : undefined,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={variant === 'outline' ? colors.deepHarvestGreen : colors.textOnPrimary}
        />
      ) : (
        <AppText variant="button" color={textColor} numberOfLines={1}>
          {label}
        </AppText>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: sizes.buttonHeight,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: spacing.xs,
  },
  primary: {
    backgroundColor: colors.deepHarvestGreen,
  },
  secondary: {
    backgroundColor: colors.terracottaAccent,
  },
  outline: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.deepHarvestGreen,
  },
  disabled: {
    backgroundColor: colors.disabledBg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: {
    opacity: 0.88,
  },
});
