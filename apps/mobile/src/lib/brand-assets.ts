import type { ImageSourcePropType } from 'react-native';

/**
 * Centralized brand assets for the entire mobile app.
 * - APP_ICON_SOURCE: full-bleed 1024x1024 square icon (no white corners) for OS-masked surfaces.
 * - APP_LOGO_SOURCE: crisp squircle 512x512 RGBA logo (transparent outside corners) for in-app branding & splash.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const APP_ICON_SOURCE: ImageSourcePropType = require('../../assets/icon.png');
// eslint-disable-next-line @typescript-eslint/no-require-imports
export const APP_LOGO_SOURCE: ImageSourcePropType = require('../../assets/logo.png');
