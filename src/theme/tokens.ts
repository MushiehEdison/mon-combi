export const lightColors = {
  background: '#FAF7F2', surface: '#FFFFFF', surfaceMuted: '#F2F0EB', border: '#E8E4DC',
  text: '#111827', textMuted: '#6B7280', blue: '#1D4ED8', navy: '#0F2F6B', orange: '#FF7A00',
  orangeText: '#C2410C', orangePressed: '#E56A00', blueTint: '#EAF0FF', orangeTint: '#FFF1E3', success: '#166534',
  warning: '#92400E', error: '#B91C1C', white: '#FFFFFF',
} as const;

export const darkColors = {
  ...lightColors, background: '#0E1117', surface: '#171B24', surfaceMuted: '#202634', border: '#2A3140',
  text: '#F3F4F6', textMuted: '#9CA3AF', blue: '#5B8CFF', orange: '#FF8F2B', orangeText: '#FDBA74', orangePressed: '#E97819',
  blueTint: '#1C2A46', orangeTint: '#392819', success: '#4ADE80', warning: '#FCD34D', error: '#FCA5A5', white: '#FFFFFF',
} as const;

export type ThemeColors = { [Key in keyof typeof lightColors]: string };
export type ThemeMode = 'clair' | 'sombre' | 'système';
export const spacing = { x1: 4, x2: 8, x3: 12, x4: 16, x5: 20, x6: 24, x8: 32 } as const;
export const radius = { input: 14, button: 14, card: 16, sheet: 24, chip: 999 } as const;
export const typography = { display: 28, title: 22, section: 18, body: 16, label: 14, caption: 12 } as const;
