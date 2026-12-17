import { useColorScheme } from 'react-native';

const light = { bg: '#f4f1ea', card: '#fdfcf8', ink: '#1d1d1a', mut: '#66645d', line: '#e3dfd4', accent: '#2b2a26', onAccent: '#f4f1ea', gold: '#b8862e', goldBg: '#f1e6d0', goldInk: '#7a5615', fine: '#b8862e', meh: '#9b5d4b', soft: '#ebe6da', course: '#5b7a52' };
const dark: typeof light = { bg: '#121412', card: '#1c1f1c', ink: '#ecebe5', mut: '#a5a69e', line: '#2c302c', accent: '#e6e3da', onAccent: '#1a1a17', gold: '#d9b26a', goldBg: '#3a3222', goldInk: '#e6c88d', fine: '#d9b26a', meh: '#d79a86', soft: '#181b18', course: '#7fa274' };
export type Colors = typeof light;
export const useColors = () => (useColorScheme() === 'dark' ? dark : light);

export const serif = 'Newsreader_400Regular';
export const serifMed = 'Newsreader_500Medium';
export const serifItalic = 'Newsreader_400Regular_Italic';
export const bandColor = (c: Colors, band: string) => (band === 'loved' ? c.accent : band === 'fine' ? c.fine : c.meh);
