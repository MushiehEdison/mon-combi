/**
 * Mon Combi design tokens: soft grey canvas, white cards, grey inner panels,
 * ONE strong accent (orange) with a small touch of blue for routes and secondary details.
 * Light is the default. Dark is an opt-in choice from Settings.
 */
export const lightColors = {
  background: '#F2F3F7', surface: '#FFFFFF', surfaceMuted: '#F3F3F6', border: '#E8E9EE', chip: '#E3E4E9', ring: '#D9DAE0',
  text: '#0D0E1A', textMuted: '#6A6D7C',
  orange: '#EE5B00', orangeText: '#C2410C', orangePressed: '#D45200', orangeTint: '#FFEDE0', orangeSoft: '#FFD2B3',
  blue: '#2A31D8', navy: '#14177A', blueTint: '#E8E9FB', blueSoft: '#C9CBF5',
  onOrange: '#FFFFFF', onBlue: '#FFFFFF',
  tabBarCapsule: '#F1EFEA', tabBarCircle: '#FFFFFF', tabBarRing: '#E1E2E4', tabBarAccent: '#FF7A00',
  success: '#15803D', warning: '#B45309', error: '#DC2626', white: '#FFFFFF',
  shadow: '#1B1E3C', overlay: '#0D0E1A',
} as const;

export const darkColors = {
  ...lightColors, background: '#0C0D13', surface: '#171821', surfaceMuted: '#20212C', border: '#262733', chip: '#2B2C38', ring: '#2B2C38',
  text: '#F4F5FA', textMuted: '#9C9FB0',
  orange: '#FF7A1F', orangeText: '#FFB27A', orangePressed: '#E8680F', orangeTint: '#3A2411', orangeSoft: '#5A3A18',
  blue: '#8087FF', navy: '#14177A', blueTint: '#1E2047', blueSoft: '#2D3080',
  onOrange: '#1A0C00', onBlue: '#0B0C2A',
  tabBarCapsule: '#171B24', tabBarCircle: '#202634', tabBarRing: '#343B4B', tabBarAccent: '#FF8F2B',
  success: '#4ADE80', warning: '#FCD34D', error: '#FCA5A5', white: '#FFFFFF',
  shadow: '#000000', overlay: '#000000',
} as const;

export type ThemeColors = { [Key in keyof typeof lightColors]: string };
export type ThemeMode = 'clair' | 'sombre' | 'système';

export const spacing = { x1: 4, x2: 8, x3: 12, x4: 16, x5: 20, x6: 24, x8: 32, touchTarget: 48 } as const;
export const radius = { input: 16, button: 16, chip: 14, inner: 20, card: 28, sheet: 32, pill: 999 } as const;
export const typography = { display: 30, title: 22, section: 18, body: 16, label: 14, caption: 13 } as const;
export const lineHeight = { display: 36, title: 28, section: 24, body: 24, label: 20, caption: 18 } as const;
export const componentSizes = {
  settingsIcon: 40,
  settingsIconLarge: 52,
  settingsGlyph: 20,
  settingsGlyphLarge: 24,
  settingsGlyphSmall: 16,
  documentGlyph: 18,
  documentPreviewGlyph: 24,
  notificationRow: 88,
  languageRow: 76,
  settingsContentMaxWidth: 440,
  vehiclePhoto: 190,
  vehiclePhotoEmpty: 130,
  documentPreview: 132,
  documentIcon: 40,
  checkbox: 26,
  progressTrack: 8,
  vehicleToggleRow: 52,
  previewIllustration: 240,
  previewContentMaxWidth: 640,
  settingsAvatar: 56,
  settingsAvatarDot: 16,
  settingsSeparatorInset: 72,
  settingsRow: 64,
} as const;
export const lineWidth = { thin: 1, standard: 1.5, strong: 2, accent: 3 } as const;
export const mapTokens = {
  markerCollisionRadius: 48,
  markerSpreadRadius: 20,
  markerTapSize: 48,
  markerBadgeSize: 24,
  markerBadgeOffset: 8,
  markerBadgePadding: 2,
  markerBadgeRadius: 999,
  markerBadgeFontSize: 13,
  separatePinsBelowZoom: 11,
  cameraEdgePadding: 48,
  fitDurationMs: 650,
  zoomDurationMs: 250,
  recenterDurationMs: 500,
  routeCasingWidth: 9,
  routeLineWidth: 5,
  routeAlternativeWidth: 4,
  routeStopSize: 32,
  routeStopLabelMaxWidth: 140,
  routeFitMaxZoom: 16,
  navigationZoom: 15,
  navigationPitch: 42,
  offRouteThresholdMeters: 70,
  sheetHandleWidth: 42,
  sheetHandleHeight: 5,
  sheetHandleTouchTarget: 48,
  sheetCornerRadius: 24,
  sheetMaxHeightFraction: 0.9,
  sheetSnapPoints: ['22%', '50%', '90%'] as const,
  sheetSnapFractions: [0.22, 0.5, 0.9] as const,
} as const;

/** Very soft shadows, just enough to lift white cards off the grey canvas (colour from `colors.shadow`). */
export const elevation = {
  sm: { shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 10, elevation: 1 },
  md: { shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.09, shadowRadius: 20, elevation: 5 },
  lg: { shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.08, shadowRadius: 20, elevation: 12 },
} as const;
