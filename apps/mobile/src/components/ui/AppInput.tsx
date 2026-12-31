import { StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { colors, radius, sizes, spacing, typography } from '../../theme';
import { AppText } from './AppText';

export interface AppInputProps extends TextInputProps {
  label?: string;
  helperText?: string;
  error?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
}

export function AppInput({
  label,
  helperText,
  error,
  editable = true,
  containerStyle,
  style,
  accessibilityLabel,
  ...rest
}: AppInputProps) {
  const hasError = Boolean(error);

  return (
    <View style={[styles.container, containerStyle]}>
      {label ? (
        <AppText variant="label" color="textPrimary">
          {label}
        </AppText>
      ) : null}
      <TextInput
        editable={editable}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={accessibilityLabel ?? label}
        style={[
          styles.input,
          !editable ? styles.inputDisabled : undefined,
          hasError ? styles.inputError : undefined,
          style,
        ]}
        {...rest}
      />
      {hasError ? (
        <AppText variant="caption" color="error" accessibilityRole="alert">
          {error}
        </AppText>
      ) : helperText ? (
        <AppText variant="caption" color="textMuted">
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.xxs,
  },
  input: {
    ...typography.body,
    minHeight: sizes.inputHeight,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
  },
  inputDisabled: {
    backgroundColor: colors.disabledBg,
    color: colors.disabledText,
  },
  inputError: {
    borderColor: colors.error,
    backgroundColor: colors.errorSurface,
  },
});
