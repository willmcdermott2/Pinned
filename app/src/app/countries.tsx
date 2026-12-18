import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import { Body, Card, Serif, Title } from '../components/ui';
import { useStore } from '../lib/store';
import { serif, useColors } from '../lib/theme';
import { plural } from '../lib/types';
import { BORDERS, LAND, MAP_H, MAP_W, project } from '../lib/worldmap';

// Countries you've played golf in, ticked off on a world map, and the ones still to go.
export default function Countries() {
  const c = useColors();
  const { mine, course, courses } = useStore();
  const { width } = useWindowDimensions();
  const [showRest, setShowRest] = useState(false);
  const played = useMemo(() => {
    const m = new Map<string, { n: number; xs: number[]; ys: number[]; best: string }>();
    for (const r of mine) {
      const co = course(r.course_id);
      if (!co.country) continue;
      const e = m.get(co.country) ?? { n: 0, xs: [], ys: [], best: co.id };
      e.n++;
      if (co.lat != null && co.lon != null) { const p = project(co.lon, co.lat); e.xs.push(p.x); e.ys.push(p.y); }
      m.set(co.country, e);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
  }, [mine, course]);
  const all = useMemo(() => {
    const n = new Map<string, number>();
    for (const co of courses.values()) if (co.country) n.set(co.country, (n.get(co.country) ?? 0) + 1);
    return n;
  }, [courses]);
  const rest = [...all.keys()].filter(k => !played.some(([p]) => p === k)).sort();
  const mid = (a: number[]) => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  // Crop the map to where golf is: drop the far south and far north.
  const vb = { x: 0, y: MAP_H * 0.08, w: MAP_W, h: MAP_H * 0.66 };
  const w = Math.min(width - 40, 1060), h = (w * vb.h) / vb.w, k = vb.w / w;

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 14, width: '100%', maxWidth: 1100, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: 'Countries', headerBackTitle: 'Back' }} />
      <Title>{plural(played.length, 'country')}</Title>
      <Body muted>{played.length} of the {all.size} countries with courses on pinned. Tick them all off.</Body>
      <Card style={{ padding: 8, overflow: 'hidden' }}>
        <Svg width={w - 16} height={h} viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}>
          <Path d={LAND} fill={c.soft} stroke={c.line} strokeWidth={k * 0.8} />
          <Path d={BORDERS} fill="none" stroke={c.mut} strokeOpacity={0.3} strokeWidth={k * 0.6} />
          {played.map(([name, e]) => {
            const x = mid(e.xs), y = mid(e.ys);
            if (x == null || y == null) return null;
            const r = k * 9;
            return (
              <G key={name}>
                <Circle cx={x} cy={y} r={r} fill={c.played} />
                <Path d={`M${x - r * 0.45},${y + r * 0.02} L${x - r * 0.1},${y + r * 0.38} L${x + r * 0.5},${y - r * 0.35}`} stroke="#fff" strokeWidth={r * 0.22} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                {played.length <= 25 ? <SvgText x={x + r * 1.3} y={y + r * 0.4} fontSize={k * 11} fill={c.ink}>{name}</SvgText> : null}
              </G>
            );
          })}
        </Svg>
      </Card>
      <Card style={{ gap: 4 }}>
        <Serif size={21}>Played</Serif>
        {played.map(([name, e]) => (
          <Pressable key={name} onPress={() => router.push({ pathname: '/map', params: { country: name } })} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: c.played, alignItems: 'center', justifyContent: 'center' }}><Body size={13} style={{ color: '#fff', fontWeight: '700' }}>✓</Body></View>
            <Body style={{ flex: 1, fontFamily: serif, fontSize: 18 }}>{name}</Body>
            <Body muted size={14}>{plural(e.n, 'course')}</Body>
          </Pressable>
        ))}
        {!played.length ? <Body muted>Pin a course and its country is ticked off here.</Body> : null}
      </Card>
      {rest.length ? <Card style={{ gap: 4 }}>
        <Pressable onPress={() => setShowRest(!showRest)} accessibilityRole="button" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Serif size={21}>Still to play</Serif><Body muted size={14}>{rest.length} · {showRest ? 'hide' : 'show'}</Body>
        </Pressable>
        {showRest ? rest.map(name => (
          <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line }}>
            <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: c.line }} />
            <Body style={{ flex: 1 }}>{name}</Body>
            <Body muted size={13}>{plural(all.get(name) ?? 0, 'course')}</Body>
          </View>
        )) : null}
      </Card> : null}
    </ScrollView>
  );
}
