import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { useColorScheme } from 'react-native';

// Appearance: follow the phone's setting, or always light, or always dark. Remembered on the device.
export type ThemePref = 'system' | 'light' | 'dark';
// Cream (light) by default; golfers can switch to Auto or Dark in the menu.
let pref: ThemePref = 'light';
const subs = new Set<() => void>();
AsyncStorage.getItem('pinned.theme').then(v => { if (v === 'system' || v === 'dark') { pref = v; subs.forEach(f => f()); } }).catch(() => {});
export const setThemePref = (p: ThemePref) => { pref = p; subs.forEach(f => f()); AsyncStorage.setItem('pinned.theme', p).catch(() => {}); };
export const useThemePref = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => pref, () => pref);
export const useScheme = () => { const sys = useColorScheme(); const p = useThemePref(); return p === 'system' ? (sys === 'dark' ? 'dark' : 'light') : p; };


const light = { bg: '#f4f1ea', card: '#fdfcf8', ink: '#141412', mut: '#4f4d47', line: '#e3dfd4', accent: '#1c1b18', onAccent: '#f4f1ea', gold: '#b8862e', goldBg: '#f1e6d0', goldInk: '#7a5615', fine: '#b8862e', meh: '#9b5d4b', soft: '#ebe6da', course: '#5b7a52', played: '#3e6ea8', top10: '#7b3f8c', good: '#e3eedb', goodInk: '#3f6b35', diff: '#f4e1d8', diffInk: '#8a4a36' };
const dark: typeof light = { bg: '#121412', card: '#1c1f1c', ink: '#ecebe5', mut: '#b9bab2', line: '#2c302c', accent: '#e6e3da', onAccent: '#1a1a17', gold: '#d9b26a', goldBg: '#3a3222', goldInk: '#e6c88d', fine: '#d9b26a', meh: '#d79a86', soft: '#181b18', course: '#7fa274', played: '#7ea6d8', top10: '#c491d4', good: '#26331f', goodInk: '#a9cc98', diff: '#3a2a24', diffInk: '#e0a991' };
export type Colors = typeof light;
export const useColors = () => (useScheme() === 'dark' ? dark : light);

export const serif = 'Newsreader_400Regular';
export const serifMed = 'Newsreader_500Medium';
export const serifItalic = 'Newsreader_400Regular_Italic';
export const bandColor = (c: Colors, band: string) => (band === 'loved' ? c.accent : band === 'fine' ? c.fine : c.meh);
