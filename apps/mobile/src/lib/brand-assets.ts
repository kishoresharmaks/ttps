import type { ImageSourcePropType } from 'react-native';

/**
 * Single centralized brand icon reference for the entire mobile app.
 * Replace this one asset/require to update the icon across Visit Passes,
 * headers, onboarding, and other branded surfaces.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const APP_ICON_SOURCE: ImageSourcePropType = require('../../assets/icon.png');
