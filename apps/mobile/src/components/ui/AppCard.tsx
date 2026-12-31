import { StyleProp, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';
import { colors, radius, shadows, spacing } from '../../theme';

export interface AppCardProps extends ViewProps {
  tone?: 'surface' | 'sand' | 'tint';
  elevated?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function AppCard({
  tone = 'surface',
  elevated = true,
  style,
  children,
  ...rest
}: AppCardProps) {
  const backgroundColor =
    tone === 'sand'
      ? colors.sandSurface
      : tone === 'tint'
        ? colors.surfaceTint
        : colors.surface;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor },
        elevated ? shadows.card : shadows.none,
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.xs,
  },
});
