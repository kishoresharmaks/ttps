import { Platform, TextStyle } from 'react-native';

const fontSans = Platform.select({
  android: 'sans-serif',
  default: 'System',
});

const fontSansMedium = Platform.select({
  android: 'sans-serif-medium',
  default: 'System',
});

export const typography = {
  display: {
    fontFamily: fontSansMedium,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    letterSpacing: -0.4,
  } satisfies TextStyle,
  h1: {
    fontFamily: fontSansMedium,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.2,
  } satisfies TextStyle,
  h2: {
    fontFamily: fontSansMedium,
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
  } satisfies TextStyle,
  h3: {
    fontFamily: fontSansMedium,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  } satisfies TextStyle,
  body: {
    fontFamily: fontSans,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
  } satisfies TextStyle,
  bodySmall: {
    fontFamily: fontSans,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400',
  } satisfies TextStyle,
  label: {
    fontFamily: fontSansMedium,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
  } satisfies TextStyle,
  caption: {
    fontFamily: fontSans,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: 0.2,
  } satisfies TextStyle,
  button: {
    fontFamily: fontSansMedium,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  } satisfies TextStyle,
} as const;

export type TypographyVariant = keyof typeof typography;
