// Sleuth "classified dossier" design tokens. Every screen takes its colours,
// type and spacing from here so the look stays consistent.

export const colors = {
  bg: '#111214',          // screen background
  surface: '#1A1B1E',     // cards
  surfaceSunk: '#111214', // panels inside cards
  raised: '#232428',      // pressed / inputs
  border: '#2C2D31',
  borderStrong: '#4A4B50',
  divider: '#23242A',
  text: '#ECEAE4',
  textDim: '#B9B6AE',
  muted: '#8D8A82',
  accent: '#F2B544',      // amber: primary actions, live things
  accentText: '#111214',  // text on amber
  danger: '#F0686C',      // red for text, borders, icons and stamps (5.7:1 on cards)
  dangerFill: '#D1353B',  // solid red behind white text (4.9:1)
  success: '#3FB27F',
  overlay: 'rgba(0,0,0,0.7)',
};

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
  heavy: 'Inter_800ExtraBold',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
  monoSemibold: 'IBMPlexMono_600SemiBold',
};

export const type = {
  title: { fontFamily: fonts.heavy, fontSize: 30, letterSpacing: -0.5, color: colors.text },
  heading: { fontFamily: fonts.bold, fontSize: 20, color: colors.text },
  subheading: { fontFamily: fonts.bold, fontSize: 17, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 22, color: colors.text },
  small: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 19, color: colors.muted },
  caption: { fontFamily: fonts.regular, fontSize: 12, color: colors.muted },
  label: { fontFamily: fonts.mono, fontSize: 12, letterSpacing: 2, color: colors.muted },
  stat: { fontFamily: fonts.monoSemibold, fontSize: 22, color: colors.text },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 22, xxl: 32 };
export const radius = { sm: 4, md: 12, lg: 14, xl: 18 };

export const theme = { colors, fonts, type, space, radius };
export default theme;
