/**
 * Liquid Glass design tokens.
 *
 * Every surface is built from four layers:
 *   1. background  — deep/soft gradient base
 *   2. glass       — translucent blurred panel
 *   3. sheen       — a very subtle top-white gradient for the "liquid" highlight
 *   4. hairline    — 1px light border, brighter at the top edge
 *
 * The two themes are designed independently: light uses warm off-whites and
 * dark borders, dark uses charcoal glass with luminous edges. Both share the
 * exact same layout metrics so functionality is identical.
 */

export type ThemeMode = 'system' | 'light' | 'dark';
export type ColorScheme = 'light' | 'dark';

export interface ThemeColors {
  background: string;
  backgroundSecondary: string;
  gradient: [string, string, string];
  glowPrimary: string;
  glowSecondary: string;

  glass: string;
  glassStrong: string;
  glassSubtle: string;
  glassTint: 'light' | 'dark' | 'default';
  sheen: [string, string];
  border: string;
  borderStrong: string;

  text: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;

  accent: string;
  accentSoft: string;
  accentText: string;
  success: string;
  warning: string;
  danger: string;
  dangerSoft: string;
  online: string;

  bubbleMine: string;
  bubbleMineText: string;
  bubbleTheirs: string;
  bubbleTheirsText: string;
  overlay: string;
  inputBackground: string;
  tabBar: string;
  skeleton: string;
}

export interface Theme {
  scheme: ColorScheme;
  colors: ThemeColors;
  radii: { xs: number; sm: number; md: number; lg: number; xl: number; pill: number };
  spacing: (n: number) => number;
  typography: {
    display: { fontSize: number; fontWeight: '700'; letterSpacing: number };
    title: { fontSize: number; fontWeight: '700'; letterSpacing: number };
    heading: { fontSize: number; fontWeight: '600'; letterSpacing: number };
    body: { fontSize: number; fontWeight: '400' };
    label: { fontSize: number; fontWeight: '600'; letterSpacing: number };
    caption: { fontSize: number; fontWeight: '500' };
    mono: { fontSize: number; fontVariant: 'tabular-nums'[] };
  };
  blurIntensity: number;
  shadow: {
    color: string;
    opacity: number;
    radius: number;
    offsetY: number;
    elevation: number;
  };
}

const radii = { xs: 8, sm: 12, md: 16, lg: 22, xl: 28, pill: 999 };
const spacing = (n: number) => n * 4;

const sharedTypography: Theme['typography'] = {
  display: { fontSize: 32, fontWeight: '700', letterSpacing: -0.8 },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  heading: { fontSize: 18, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 15, fontWeight: '400' },
  label: { fontSize: 13, fontWeight: '600', letterSpacing: 0.2 },
  caption: { fontSize: 12, fontWeight: '500' },
  mono: { fontSize: 13, fontVariant: ['tabular-nums'] },
};

export const lightTheme: Theme = {
  scheme: 'light',
  colors: {
    background: '#F2F3F6',
    backgroundSecondary: '#E9EBF0',
    gradient: ['#FBFBFD', '#F0F2F7', '#E7EAF1'],
    glowPrimary: 'rgba(120, 140, 255, 0.20)',
    glowSecondary: 'rgba(255, 190, 220, 0.20)',

    glass: 'rgba(255,255,255,0.58)',
    glassStrong: 'rgba(255,255,255,0.80)',
    glassSubtle: 'rgba(255,255,255,0.36)',
    glassTint: 'light',
    sheen: ['rgba(255,255,255,0.75)', 'rgba(255,255,255,0)'],
    border: 'rgba(17,19,26,0.08)',
    borderStrong: 'rgba(255,255,255,0.85)',

    text: '#0B0C10',
    textSecondary: '#3C4048',
    textMuted: '#7A7F8A',
    textInverse: '#FFFFFF',

    accent: '#2F6BFF',
    accentSoft: 'rgba(47,107,255,0.12)',
    accentText: '#FFFFFF',
    success: '#18A06A',
    warning: '#D08A00',
    danger: '#D93A45',
    dangerSoft: 'rgba(217,58,69,0.10)',
    online: '#22C55E',

    bubbleMine: 'rgba(35,42,58,0.92)',
    bubbleMineText: '#FFFFFF',
    bubbleTheirs: 'rgba(255,255,255,0.75)',
    bubbleTheirsText: '#101216',
    overlay: 'rgba(10,12,18,0.35)',
    inputBackground: 'rgba(255,255,255,0.65)',
    tabBar: 'rgba(255,255,255,0.72)',
    skeleton: 'rgba(17,20,28,0.07)',
  },
  radii,
  spacing,
  typography: sharedTypography,
  blurIntensity: 34,
  shadow: { color: '#1B2030', opacity: 0.10, radius: 18, offsetY: 8, elevation: 6 },
};

export const darkTheme: Theme = {
  scheme: 'dark',
  colors: {
    background: '#050506',
    backgroundSecondary: '#0C0D11',
    gradient: ['#08090C', '#0C0E13', '#050506'],
    glowPrimary: 'rgba(84, 120, 255, 0.28)',
    glowSecondary: 'rgba(180, 80, 255, 0.18)',

    glass: 'rgba(24,26,33,0.55)',
    glassStrong: 'rgba(30,33,41,0.78)',
    glassSubtle: 'rgba(255,255,255,0.04)',
    glassTint: 'dark',
    sheen: ['rgba(255,255,255,0.12)', 'rgba(255,255,255,0)'],
    border: 'rgba(255,255,255,0.10)',
    borderStrong: 'rgba(255,255,255,0.22)',

    text: '#F5F6F8',
    textSecondary: '#C3C7D0',
    textMuted: '#8A8F9B',
    textInverse: '#0B0C10',

    accent: '#6E9BFF',
    accentSoft: 'rgba(110,155,255,0.16)',
    accentText: '#08101F',
    success: '#3DDC97',
    warning: '#F5C451',
    danger: '#FF6B76',
    dangerSoft: 'rgba(255,107,118,0.14)',
    online: '#3DDC97',

    bubbleMine: 'rgba(110,155,255,0.92)',
    bubbleMineText: '#07101F',
    bubbleTheirs: 'rgba(255,255,255,0.07)',
    bubbleTheirsText: '#EDEFF4',
    overlay: 'rgba(0,0,0,0.55)',
    inputBackground: 'rgba(255,255,255,0.06)',
    tabBar: 'rgba(16,18,23,0.72)',
    skeleton: 'rgba(255,255,255,0.07)',
  },
  radii,
  spacing,
  typography: sharedTypography,
  blurIntensity: 40,
  shadow: { color: '#000000', opacity: 0.45, radius: 24, offsetY: 12, elevation: 10 },
};

export function themeForScheme(scheme: ColorScheme): Theme {
  return scheme === 'dark' ? darkTheme : lightTheme;
}

/** Shared motion constants so every micro-interaction feels related. */
export const motion = {
  fast: 160,
  base: 240,
  slow: 380,
  spring: { damping: 18, stiffness: 180, mass: 0.9 },
  springSoft: { damping: 22, stiffness: 140, mass: 0.8 },
};
