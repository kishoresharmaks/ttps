export const colors = {
  // Brand Palette — Vayal Organic Modernism
  warmAlabaster: '#FAF9F6',
  deepHarvestGreen: '#133822',
  terracottaAccent: '#D4652F',
  sandSurface: '#F2ECE1',

  // Surfaces & Backgrounds
  background: '#FAF9F6',
  surface: '#FFFFFF',
  surfaceMuted: '#F2ECE1',
  surfaceTint: '#E9EFEA',
  surfaceAccentTint: '#FBECE4',
  softSage: '#E7EFE9',
  warmTerracottaTint: '#FDF2EC',

  // Text
  textPrimary: '#18241C',
  textSecondary: '#49564D',
  textMuted: '#68736B',
  textOnPrimary: '#FAF9F6',
  textOnAccent: '#FFFFFF',

  // Borders & Dividers
  border: '#DFD8C8',
  borderStrong: '#C5BBA6',
  divider: '#EAE4D7',

  // Semantic States
  success: '#1D6B42',
  successSurface: '#E6F3EC',
  warning: '#9A5B13',
  warningSurface: '#FDF3E3',
  error: '#B42318',
  errorSurface: '#FDECEB',

  // Disabled & Interactive
  disabledBg: '#E6E1D6',
  disabledText: '#8C897F',
  overlay: 'rgba(19, 56, 34, 0.45)',
  heroOverlay: 'rgba(19, 56, 34, 0.72)',
} as const;

export type ColorToken = keyof typeof colors;
