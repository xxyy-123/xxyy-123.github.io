export type ThemeMode = 'light' | 'dark';
export interface ThemeTokens {
  paper: string; surface: string; surfaceRaised: string; ink: string; inkMuted: string;
  brand: string; brandInk: string; accent: string; accentInk: string;
  gold: string; goldText: string; border: string;
}
export interface ContrastPair { readonly bg: keyof ThemeTokens; readonly fg: keyof ThemeTokens; readonly min: number; }
export const THEME_TOKENS: Record<ThemeMode, ThemeTokens> = {
  light: {
    paper: '#F5F2EA', surface: '#FAF8F2', surfaceRaised: '#FFFFFF', ink: '#18251E', inkMuted: '#4B5A52',
    brand: '#1A3C2E', brandInk: '#F7F5EF', accent: '#A63822', accentInk: '#FFFFFF',
    gold: '#B8863B', goldText: '#755012', border: '#D8D3C5',
  },
  dark: {
    paper: '#0E1411', surface: '#141D18', surfaceRaised: '#1B2620', ink: '#ECE9E0', inkMuted: '#A3B1A8',
    brand: '#86C7A8', brandInk: '#0B1510', accent: '#F08A72', accentInk: '#140B09',
    gold: '#DDB870', goldText: '#E5C582', border: '#26352D',
  },
};
export const CONTRAST_PAIRS: readonly ContrastPair[] = (
  [
    ['paper', 'ink'], ['paper', 'inkMuted'], ['paper', 'brand'], ['paper', 'accent'], ['paper', 'goldText'],
    ['surface', 'ink'], ['surface', 'inkMuted'], ['surface', 'accent'], ['surface', 'goldText'],
    ['surfaceRaised', 'ink'], ['surfaceRaised', 'inkMuted'], ['surfaceRaised', 'goldText'],
    ['brand', 'brandInk'], ['accent', 'accentInk'],
  ] as const
).map(([bg, fg]) => ({ bg, fg, min: 4.5 }));
