import { StyleProp, Text, TextProps, TextStyle } from 'react-native';
import { colors, ColorToken, typography, TypographyVariant } from '../../theme';

export interface AppTextProps extends TextProps {
  variant?: TypographyVariant;
  color?: ColorToken;
  style?: StyleProp<TextStyle>;
}

export function AppText({
  variant = 'body',
  color = 'textPrimary',
  style,
  children,
  ...rest
}: AppTextProps) {
  return (
    <Text
      style={[typography[variant], { color: colors[color] }, style]}
      allowFontScaling
      {...rest}
    >
      {children}
    </Text>
  );
}
