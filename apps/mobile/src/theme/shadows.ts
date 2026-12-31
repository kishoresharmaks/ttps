import { Platform, ViewStyle } from 'react-native';

export const shadows = {
  none: {} satisfies ViewStyle,
  card: Platform.select<ViewStyle>({
    android: {
      elevation: 2,
    },
    default: {
      shadowColor: '#133822',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
    },
  })!,
  raised: Platform.select<ViewStyle>({
    android: {
      elevation: 4,
    },
    default: {
      shadowColor: '#133822',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.1,
      shadowRadius: 12,
    },
  })!,
} as const;
