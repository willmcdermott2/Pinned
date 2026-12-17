import { router, useFocusEffect } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, Text, TextInput, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import { Header } from '../../components/screen';
import { Body, Button, Chip, Pill, Serif } from '../../components/ui';
import { useStore } from '../../lib/store';
import { FEATURED_RANK } from '../../lib/featured';
import { supabase } from '../../lib/supabase';
import { bandColor, serif, useColors, type Colors } from '../../lib/theme';
import { f1, plural, where, type Course, type PinScore } from '../../lib/types';
import { REGIONS } from '../../lib/regions';
import { COAST, MAP_H, MAP_W, project } from '../../lib/ukmap';
import { Modal, ScrollView } from 'react-native';

type Dot = { co: Course; x: number; y: number };
type Filter = 'all' | 'played' | 'bucket';
const MAX_ZOOM = 40;

// The dots, drawn once per zoom step so panning only moves the view box.
const Dots = memo(function Dots({ dots, r, c, mine, bucket, sel }: { dots: Dot[]; r: number; c: Colors; mine: Map<string, PinScore>; bucket: Set<string>; sel: string | null }) {
  const plain: Dot[] = [], marked: Dot[] = [];
  for (const d of dots) (mine.has(d.co.id) || bucket.has(d.co.id) ? marked : plain).push(d);
  return (
    <G>
      {plain.map(d => <Circle key={d.co.id} cx={d.x} cy={d.y} r={r * 1.5} fill={c.course} stroke={c.card} strokeWidth={r * 0.6} />)}
      {marked.map(d => {
        const p = mine.get(d.co.id);
        return <Circle key={d.co.id} cx={d.x} cy={d.y} r={r * 1.9} fill={p ? bandColor(c, p.band) : c.card} stroke={p ? c.card : c.gold} strokeWidth={r * 0.8} />;
      })}
      {sel ? (() => { const d = dots.find(x => x.co.id === sel); return d ? <Circle cx={d.x} cy={d.y} r={r * 3.4} fill="none" stroke={c.ink} strokeWidth={r * 0.7} /> : null; })() : null}
    </G>
  );
});

// County and region outlines, redrawn only when the zoom step changes.
const RegionLines = memo(function RegionLines({ w, c, sel }: { w: number; c: Colors; sel: string | null }) {
  return (
    <G>
      {REGIONS.map(r => <Path key={r.name} d={r.d} fill={r.name === sel ? c.ink : 'none'} fillOpacity={r.name === sel ? 0.05 : 0} stroke={r.name === sel ? c.ink : c.mut} strokeOpacity={r.name === sel ? 0.9 : 0.28} strokeWidth={r.name === sel ? w * 2.2 : w} />)}
    </G>
  );
});

export default function MapScreen() {
  const c = useColors();
  const { courses, mine, bucket, course, session, toggleBucket, world, launched, social } = useStore();
  const [gems, setGems] = useState<Map<string, number>>(new Map());
  useFocusEffect(useCallback(() => {
    supabase.from('hidden_gems').select('course_id,score').limit(2000)
      .then(({ data }) => setGems(new Map(((data ?? []) as { course_id: string; score: number }[]).map(g => [g.course_id, Number(g.score)]))), () => {});
  }, []));
  const [filter, setFilter] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setView] = useState({ cx: MAP_W / 2, cy: MAP_H / 2, z: 1 });
  const [dotZoom, setDotZoom] = useState(1);
  const [sel, setSel] = useState<string | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [regionsOpen, setRegionsOpen] = useState(false);
  const box = useRef<any>(null);

  const mineMap = useMemo(() => new Map(mine.map(r => [r.course_id, r])), [mine]);
  const bucketSet = useMemo(() => new Set(bucket), [bucket]);
  const all = useMemo(() => [...courses.values()].filter(x => x.lat != null && x.lon != null).map(co => ({ co, ...project(co.lon!, co.lat!) })), [courses]);
  const filtered = useMemo(() => {
    const base = region ? all.filter(d => d.co.region === region) : all;
    return filter === 'played' ? base.filter(d => mineMap.has(d.co.id)) : filter === 'bucket' ? base.filter(d => bucketSet.has(d.co.id)) : base;
  }, [all, filter, mineMap, bucketSet, region]);

  // How notable each course is, so a zoomed-out map shows only the best. Community rankings win once they exist;
  // until then a hand-picked list of the best-known GB&I courses leads (lib/featured.ts). Your own pins and bucket list always show.
  const worldTop = useMemo(() => new Map((launched ? world.slice(0, 100) : []).map((w, i) => [w.course_id, 100 - i])), [world, launched]);
  const always = useMemo(() => new Set([...mineMap.keys(), ...bucketSet]), [mineMap, bucketSet]);
  const priority = useCallback((co: Course) =>
    (always.has(co.id) ? 10000 : 0) + (worldTop.get(co.id) ?? 0) * 10 + (gems.get(co.id) ?? 0) * 40 + (FEATURED_RANK.has(co.id) ? 300 + FEATURED_RANK.get(co.id)! : 0) + (co.holes && co.holes >= 18 ? 1 : 0),
  [always, worldTop, gems]);


  // map units per screen pixel at zoom 1: the whole map fits the box
  const fit = size.w && size.h ? Math.max(MAP_W / size.w, MAP_H / size.h) : 1;
  const upp = fit / view.z;
  const vw = size.w * upp, vh = size.h * upp;
  const vb = `${view.cx - vw / 2} ${view.cy - vh / 2} ${vw} ${vh}`;
  const viewRef = useRef(view); viewRef.current = view;
  const uppRef = useRef(upp); uppRef.current = upp;
  const dotsRef = useRef<Dot[]>([]);

  const zoomTo = (z: number, cx?: number, cy?: number) => {
    const nz = Math.min(MAX_ZOOM, Math.max(1, z));
    setView(v => ({ cx: cx ?? v.cx, cy: cy ?? v.cy, z: nz }));
    setDotZoom(nz);
  };
  const pick = (px: number, py: number) => {
    const v = viewRef.current, u = uppRef.current;
    const mx = v.cx + (px - size.w / 2) * u, my = v.cy + (py - size.h / 2) * u;
    let best: Dot | null = null, bd = (18 * u) ** 2;
    for (const d of dotsRef.current) { const dd = (d.x - mx) ** 2 + (d.y - my) ** 2; if (dd < bd) { bd = dd; best = d; } }
    setSel(best ? best.co.id : null);
  };

  const g = useRef({ x: 0, y: 0, dist: 0, z: 1, cx: 0, cy: 0, moved: false, pinch: false });
  const sizeRef = useRef(size); sizeRef.current = size;
  const dist = (e: GestureResponderEvent) => { const t = e.nativeEvent.touches; return t.length >= 2 ? Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) : 0; };
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: e => { const v = viewRef.current; g.current = { x: 0, y: 0, dist: dist(e), z: v.z, cx: v.cx, cy: v.cy, moved: false, pinch: false }; },
    onPanResponderMove: (e, s) => {
      const st = g.current, u = uppRef.current;
      const d = dist(e);
      if (d && !st.dist) { st.dist = d; st.z = viewRef.current.z; }
      if (d && st.dist) { st.pinch = true; st.moved = true; const nz = Math.min(MAX_ZOOM, Math.max(1, st.z * d / st.dist)); setView(v => ({ ...v, z: nz })); return; }
      if (Math.abs(s.dx) + Math.abs(s.dy) > 6) st.moved = true;
      const uu = st.pinch ? u : (sizeRef.current.w ? Math.max(MAP_W / sizeRef.current.w, MAP_H / sizeRef.current.h) / st.z : u);
      setView(v => ({ ...v, cx: Math.min(MAP_W, Math.max(0, st.cx - s.dx * uu)), cy: Math.min(MAP_H, Math.max(0, st.cy - s.dy * uu)) }));
    },
    onPanResponderRelease: e => {
      if (!g.current.moved) pick(e.nativeEvent.locationX, e.nativeEvent.locationY);
      setDotZoom(viewRef.current.z);
    },
  }), [size.w, size.h]);

  // mouse wheel zoom on the web
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = box.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoomTo(viewRef.current.z * (e.deltaY < 0 ? 1.25 : 0.8)); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [size.w]);

  const matches = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return ql.length < 2 ? [] : all.filter(d => `${d.co.name} ${where(d.co)}`.toLowerCase().includes(ql)).slice(0, 6);
  }, [q, all]);
  const goTo = (d: Dot) => { setQ(''); setSel(d.co.id); zoomTo(12, d.x, d.y); };

  // Level of detail: zoomed out, the top courses plus the best course in each patch of map; zoom in for more,
  // and from about 6x every course. Patches are fixed squares on the map so panning doesn't reshuffle them.
  const level = Math.max(0, Math.floor(Math.log2(dotZoom)));
  const dots = useMemo(() => {
    if (filter !== 'all' || level >= 3 || region) return filtered;
    const cell = level === 0 ? 70 : level === 1 ? 30 : 14; // map units: roughly 0.7, 0.35 and 0.2 degrees of latitude
    const best = new Map<string, Dot>();
    const keep: Dot[] = [];
    for (const d of filtered) {
      const p = priority(d.co);
      if (p >= 300) { keep.push(d); continue; }
      const k = `${Math.floor(d.x / cell)}:${Math.floor(d.y / cell)}`;
      const b = best.get(k);
      if (!b || p > priority(b.co) || (p === priority(b.co) && d.co.id < b.co.id)) best.set(k, d);
    }
    if (level === 0) return [...keep, ...[...best.values()].filter(d => priority(d.co) > 1)]; // only courses golfers rate
    return [...keep, ...best.values()];
  }, [filtered, level, filter, priority]);
  dotsRef.current = dots;
  const hiddenCount = filtered.length - dots.length;

  const s = sel ? course(sel) : null;
  const sp = s ? mineMap.get(s.id) : undefined;
  const r = 2.6 * fit / dotZoom * Math.min(1, 0.65 + 0.12 * dotZoom); // a little smaller when the whole country is in view

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingHorizontal: 20, paddingTop: 20, gap: 12, width: '100%', maxWidth: 1100, alignSelf: 'center', zIndex: 10 }}>
        <Header compact />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip label={`All ${all.length.toLocaleString()}`} on={filter === 'all'} onPress={() => setFilter('all')} />
          <Chip label={`Played ${mine.filter(m => course(m.course_id).lat != null).length}`} on={filter === 'played'} onPress={() => setFilter('played')} />
          <Chip label={`Bucket list ${bucket.length}`} on={filter === 'bucket'} onPress={() => setFilter('bucket')} />
          <Chip label={region ? `${region} ×` : 'Regions'} on={!!region} onPress={() => (region ? setRegion(null) : setRegionsOpen(true))} />
        </View>
        <View style={{ zIndex: 5 }}>
          <TextInput value={q} onChangeText={setQ} placeholder="Find a course on the map" placeholderTextColor={c.mut} accessibilityLabel="Find a course on the map"
            style={{ minHeight: 46, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 16, color: c.ink, backgroundColor: c.card }} />
          {matches.length ? <View style={{ position: 'absolute', top: 50, left: 0, right: 0, backgroundColor: c.card, borderRadius: 16, borderWidth: 1, borderColor: c.line, overflow: 'hidden' }}>
            {matches.map(d => (
              <Pressable key={d.co.id} onPress={() => goTo(d)} accessibilityRole="button" style={({ pressed }) => ({ padding: 12, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
                <Serif size={17}>{d.co.name}</Serif><Body muted size={13}>{where(d.co)}</Body>
              </Pressable>
            ))}
          </View> : null}
        </View>
      </View>
      <View style={{ flex: 1, margin: 12, marginTop: 12, borderRadius: 22, overflow: 'hidden', backgroundColor: c.card, width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
        <View ref={box} style={{ flex: 1 }} onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} {...pan.panHandlers}
          accessibilityLabel={`Map of ${plural(dots.length, 'golf course')} in the UK and Ireland`}>
          {size.w > 0 && (
            <Svg width={size.w} height={size.h} viewBox={vb} pointerEvents="none">
              <Path d={COAST} fill={c.soft} stroke={c.line} strokeWidth={1.2 * upp} />
              <RegionLines w={0.9 * fit / dotZoom} c={c} sel={region} />
              {view.z >= 2 ? REGIONS.filter(r => (r.box[2] - r.box[0]) / upp > 90 && r.label[0] > view.cx - vw / 2 && r.label[0] < view.cx + vw / 2 && r.label[1] > view.cy - vh / 2 && r.label[1] < view.cy + vh / 2).map(r => (
                <SvgText key={r.name} x={r.label[0]} y={r.label[1]} fontSize={11 * upp} fill={c.mut} textAnchor="middle" fontStyle="italic" opacity={0.85}>{r.name.replace(/^County /, 'Co. ')}</SvgText>
              )) : null}
              <Dots dots={dots} r={r} c={c} mine={mineMap} bucket={bucketSet} sel={sel} />
            </Svg>
          )}
        </View>
        <View style={{ position: 'absolute', right: 12, top: 12, gap: 8 }}>
          {[['+', 1.6], ['−', 1 / 1.6]].map(([l, f]) => (
            <Pressable key={String(l)} onPress={() => zoomTo(view.z * Number(f))} accessibilityRole="button" accessibilityLabel={l === '+' ? 'Zoom in' : 'Zoom out'}
              style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: c.bg, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
              <Text style={{ fontSize: 22, color: c.ink, lineHeight: 24 }}>{l}</Text>
            </Pressable>
          ))}
        </View>
        <Text pointerEvents="none" style={{ position: 'absolute', left: 12, top: 10, fontSize: 11, color: c.mut }}>Courses © OpenStreetMap contributors</Text>
        {region && !s ? (() => {
          const r = REGIONS.find(x => x.name === region);
          return <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: c.bg, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: c.line, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}><Serif size={19}>{region}</Serif><Body muted size={13}>{r?.country} · {plural(filtered.length, 'course')}{filter !== 'all' ? ` ${filter === 'played' ? 'played' : 'on your bucket list'}` : ''}</Body></View>
            <Button kind="ghost" title="Clear" onPress={() => { setRegion(null); zoomTo(1, MAP_W / 2, MAP_H / 2); }} style={{ paddingVertical: 8, minHeight: 0 }} />
          </View>;
        })() : null}
        {hiddenCount > 0 && !s && !region ? <Text pointerEvents="none" style={{ position: 'absolute', left: 12, bottom: 12, fontSize: 13, color: c.mut, backgroundColor: c.bg, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, overflow: 'hidden' }}>Showing {dots.length.toLocaleString()} of {filtered.length.toLocaleString()} · zoom in for more</Text> : null}
        {s ? (
          <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: c.bg, borderRadius: 18, padding: 16, gap: 8, borderWidth: 1, borderColor: c.line }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ flex: 1, gap: 4 }}>
                <Serif size={20} numberOfLines={2}>{s.name}</Serif>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {s.type !== 'Other' && <Pill label={s.type} />}
                  <Body muted size={14}>{[where(s), s.holes ? `${s.holes} holes` : null].filter(Boolean).join(' · ')}</Body>
                </View>
              </View>
              {sp ? <View style={{ alignItems: 'flex-end' }}><Body style={{ fontFamily: serif, fontSize: 24 }}>{f1(sp.score)}</Body><Body muted size={12}>your #{sp.rank}</Body></View> : null}
              <Pressable onPress={() => setSel(null)} accessibilityLabel="Close" hitSlop={10}><Text style={{ fontSize: 20, color: c.mut }}>×</Text></Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button title="View course" onPress={() => router.push(`/course/${s.id}`)} style={{ paddingVertical: 10, minHeight: 0 }} />
              {session && !sp ? <Button kind="ghost" title={bucketSet.has(s.id) ? 'On bucket list ✓' : 'Add to bucket list'} onPress={() => toggleBucket(s.id).catch(() => {})} style={{ paddingVertical: 10, minHeight: 0 }} /> : null}
            </View>
          </View>
        ) : null}
      </View>
      <Modal visible={regionsOpen} animationType="slide" transparent onRequestClose={() => setRegionsOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(20,20,18,0.25)' }} onPress={() => setRegionsOpen(false)} />
        <View style={{ maxHeight: '75%', backgroundColor: c.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 16 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 20, marginBottom: 6 }}>
            <Serif size={22} style={{ flex: 1 }}>Browse by region</Serif>
            <Pressable onPress={() => setRegionsOpen(false)} accessibilityLabel="Close" hitSlop={10}><Text style={{ fontSize: 24, color: c.mut }}>×</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
            {['Scotland', 'England', 'Wales', 'Northern Ireland', 'Ireland'].map(country => (
              <View key={country} style={{ marginTop: 14 }}>
                <Body muted size={13} style={{ fontFamily: serif, fontSize: 15, marginBottom: 4 }}>{country}</Body>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {REGIONS.filter(r => r.country === country && r.courses > 0).map(r => (
                    <Chip key={r.name} label={`${r.name.replace(/^County /, 'Co. ')} · ${r.courses}`} on={region === r.name} onPress={() => {
                      setRegionsOpen(false); setRegion(r.name); setSel(null);
                      const [x0, y0, x1, y1] = r.box, bw = Math.max(8, x1 - x0), bh = Math.max(8, y1 - y0);
                      zoomTo(Math.min(size.w * fit / (bw * 1.25), size.h * fit / (bh * 1.25)), (x0 + x1) / 2, (y0 + y1) / 2);
                    }} />
                  ))}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
