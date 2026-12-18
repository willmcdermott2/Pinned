import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { bandColor, serif, serifMed, useColors } from '../lib/theme';
import { f1 } from '../lib/types';

// Drawn on a 44-pixel grid: 3-unit strokes centred on half pixels, so at size 44 (or 88, 132…)
// every straight edge lands exactly on a pixel boundary and stays crisp.
export const LOGO_PATHS = { lines: 'M4 12.5h22M4 24.5h34M4 36.5h16', stem: 'M31.5 18v6.5', cx: 31.5, cy: 12.5, r: 5.5, stroke: 3 };
export function Logo({ size = 44, color }: { size?: number; color?: string }) {
  const c = useColors();
  const L = LOGO_PATHS;
  return (
    <Svg width={size} height={size} viewBox="0 0 44 44" fill="none" stroke={color ?? c.ink} strokeWidth={L.stroke} strokeLinecap="butt" strokeLinejoin="miter">
      <Path d={L.lines} />
      <Circle cx={L.cx} cy={L.cy} r={L.r} />
      <Path d={L.stem} />
    </Svg>
  );
}

export function Title({ children, size = 34, style }: { children: ReactNode; size?: number; style?: TextStyle }) {
  const c = useColors();
  return <Text style={[{ fontFamily: serif, fontSize: size, lineHeight: size * 1.1, color: c.ink, letterSpacing: -0.3 }, style]}>{children}</Text>;
}
export function Serif({ children, size = 19, style, numberOfLines }: { children: ReactNode; size?: number; style?: TextStyle; numberOfLines?: number }) {
  const c = useColors();
  return <Text numberOfLines={numberOfLines} style={[{ fontFamily: serifMed, fontSize: size, color: c.ink }, style]}>{children}</Text>;
}
export function Body({ children, muted, size = 16, style, onPress, numberOfLines }: { children: ReactNode; muted?: boolean; size?: number; style?: TextStyle; onPress?: () => void; numberOfLines?: number }) {
  const c = useColors();
  return <Text numberOfLines={numberOfLines} onPress={onPress} suppressHighlighting style={[{ fontSize: size, lineHeight: size * 1.45, color: muted ? c.mut : c.ink }, style]}>{children}</Text>;
}

export function Button({ title, onPress, kind = 'primary', disabled, busy, style }: { title: string; onPress?: () => void; kind?: 'primary' | 'ghost'; disabled?: boolean; busy?: boolean; style?: ViewStyle }) {
  const c = useColors();
  const pri = kind === 'primary';
  return (
    <Pressable accessibilityRole="button" disabled={disabled || busy} onPress={onPress}
      style={({ pressed }) => [s.btn, { backgroundColor: pri ? c.accent : 'transparent', borderColor: pri ? c.accent : c.line, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }, style]}>
      {busy ? <ActivityIndicator color={pri ? c.onAccent : c.ink} /> : <Text style={{ color: pri ? c.onAccent : c.ink, fontWeight: '600', fontSize: 16 }}>{title}</Text>}
    </Pressable>
  );
}

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress}
      style={[s.chip, { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : 'transparent' }]}>
      <Text style={{ color: on ? c.onAccent : c.ink, fontSize: 15 }}>{label}</Text>
    </Pressable>
  );
}

export function Pill({ label }: { label: string }) {
  const c = useColors();
  return <View style={[s.pill, { backgroundColor: c.goldBg }]}><Text style={{ color: c.goldInk, fontSize: 12.5, fontWeight: '600' }}>{label}</Text></View>;
}

export function Score({ value, band }: { value: number; band: string }) {
  const c = useColors();
  const col = bandColor(c, band);
  return <View style={[s.score, { borderColor: col }]}><Text style={{ fontFamily: serif, fontSize: 18, color: col }}>{f1(value)}</Text></View>;
}

/** "See all ›" under a shortened list; "Show fewer" once open. */
export function SeeMore({ open, onPress, label }: { open: boolean; onPress: () => void; label: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ color: c.ink, fontSize: 16, fontWeight: '600' }}>{open ? 'Show fewer' : `${label} ›`}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const c = useColors();
  return <View style={[{ backgroundColor: c.card, borderRadius: 22, padding: 20 }, style]}>{children}</View>;
}

export function Field(props: TextInputProps & { label: string }) {
  const c = useColors();
  const { label, style, ...rest } = props;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: '600', fontSize: 15, color: c.ink }}>{label}</Text>
      <TextInput placeholderTextColor={c.mut} {...rest}
        style={[{ minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: c.ink, backgroundColor: c.bg }, style]} />
    </View>
  );
}

const s = StyleSheet.create({
  btn: { minHeight: 48, borderRadius: 999, borderWidth: 1, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center' },
  chip: { minHeight: 40, borderRadius: 999, borderWidth: 1, paddingHorizontal: 15, justifyContent: 'center' },
  pill: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2, alignSelf: 'flex-start' },
  score: { width: 50, height: 50, borderRadius: 25, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
});
