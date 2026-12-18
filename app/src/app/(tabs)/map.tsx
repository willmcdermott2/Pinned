import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, Pressable, Text, TextInput, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, G, Path, Text as SvgText } from 'react-native-svg';
import { Header, SwipeMenu } from '../../components/screen';
import { Body, Button, Chip, Pill, Serif } from '../../components/ui';
import { useStore } from '../../lib/store';
import { searchCourses } from '../../lib/search';
import { FEATURED_RANK } from '../../lib/featured';
import { supabase } from '../../lib/supabase';
import { bandColor, serif, useColors, type Colors } from '../../lib/theme';
import { f1, plural, where, type Course, type PinScore } from '../../lib/types';
import { REGIONS } from '../../lib/regions';
import { BORDERS, COAST, LAND, MAP_H, MAP_W, project, UKIE_BOX } from '../../lib/worldmap';
import { WORLD_FEATURED } from '../../lib/worldfeatured';
import { Modal, ScrollView } from 'react-native';

type Dot = { co: Course; x: number; y: number };
type Filter = 'all' | 'played' | 'bucket' | 'top' | 'mytop';
const MAX_ZOOM = 1500;
// The map is drawn this much beyond each edge of the screen, so a drag shows map rather than blank space.
const MARGIN = 0.35;
const HOME_NATIONS = ['Scotland', 'England', 'Wales', 'Northern Ireland', 'Ireland'];
const WORLD_RANK = new Map(WORLD_FEATURED.map((id, i) => [id, i]));
type Place = { country: string; region: string | null };
type Box = [number, number, number, number];
// The middle 96% of a set of points, so one stray course doesn't stretch the box.
function boxOf(pts: { x: number; y: number }[]): Box {
  const xs = pts.map(p => p.x).sort((a, b) => a - b), ys = pts.map(p => p.y).sort((a, b) => a - b);
  const q = (a: number[], f: number) => a[Math.min(a.length - 1, Math.max(0, Math.round((a.length - 1) * f)))];
  return pts.length > 20 ? [q(xs, 0.02), q(ys, 0.02), q(xs, 0.98), q(ys, 0.98)] : [xs[0], ys[0], xs[xs.length - 1], ys[ys.length - 1]];
}

// Numbers beside dots, without overlaps: the best-ranked course keeps its number and any number
// that would sit on top of one already placed is left off until you zoom in.
function spaced(ds: Dot[], rank: Map<string, number>, r: number) {
  const gap = r * 9, kept: Dot[] = [];
  for (const d of [...ds].sort((a, b) => (rank.get(a.co.id) ?? 999) - (rank.get(b.co.id) ?? 999)))
    if (kept.every(k => Math.abs(k.x - d.x) > gap || Math.abs(k.y - d.y) > gap * 0.6)) kept.push(d);
  return kept;
}

// The dots, drawn once per zoom step so panning only moves the view box.
// Rings, all on a light centre: blue for courses you've played, gold for your bucket list,
// black for the Top 100 (with its number when you're close), plum for your own top 10, green for everything else.
// One number per dot: your own top 10 numbers show only under "Your top 10"; everywhere else the Top 100's.
const Dots = memo(function Dots({ dots, r, c, mine, bucket, top, myTop, labels, sel, showMine }: { dots: Dot[]; r: number; c: Colors; mine: Map<string, PinScore>; bucket: Set<string>; top: Map<string, number>; myTop: Map<string, number>; labels: boolean; sel: string | null; showMine: boolean }) {
  const plain: Dot[] = [], ranked: Dot[] = [], marked: Dot[] = [];
  for (const d of dots) (mine.has(d.co.id) || bucket.has(d.co.id) ? marked : top.has(d.co.id) ? ranked : plain).push(d);
  return (
    <G>
      {plain.map(d => <Circle key={d.co.id} cx={d.x} cy={d.y} r={r * 1.5} fill={c.card} stroke={c.course} strokeWidth={r * 0.8} />)}
      {ranked.map(d => <Circle key={d.co.id} cx={d.x} cy={d.y} r={r * 1.8} fill={c.card} stroke={c.ink} strokeWidth={r * 0.9} />)}
      {marked.map(d => <Circle key={d.co.id} cx={d.x} cy={d.y} r={r * 1.9} fill={c.card} stroke={myTop.has(d.co.id) ? c.top10 : mine.has(d.co.id) ? c.played : c.gold} strokeWidth={r * (myTop.has(d.co.id) ? 1.1 : 0.9)} />)}
      {labels && myTop.size && showMine ? spaced(dots.filter(d => myTop.has(d.co.id)), myTop, r).map(d => (
        <SvgText key={'m' + d.co.id} x={d.x + r * 2.6} y={d.y + r * 4.4} fontSize={r * 4.2} fontWeight="700" fill={c.top10}>{myTop.get(d.co.id)}</SvgText>
      )) : null}
      {labels && !showMine ? spaced(dots.filter(d => top.has(d.co.id)), top, r).map(d => (
        <SvgText key={'n' + d.co.id} x={d.x + r * 2.6} y={d.y - r * 1.6} fontSize={r * 4.4} fontWeight="700" fill={c.ink}>{top.get(d.co.id)}</SvgText>
      )) : null}
      {sel ? (() => { const d = dots.find(x => x.co.id === sel); return d ? <Circle cx={d.x} cy={d.y} r={r * 3.4} fill="none" stroke={c.ink} strokeWidth={r * 0.7} /> : null; })() : null}
    </G>
  );
});

// County and region outlines, redrawn only when the zoom step changes.
const World = memo(function World({ w, c }: { w: number; c: Colors }) {
  return (
    <G>
      <Path d={LAND} fill={c.soft} stroke={c.line} strokeWidth={w} />
      <Path d={COAST} fill={c.soft} stroke={c.line} strokeWidth={w} />
      <Path d={BORDERS} fill="none" stroke={c.mut} strokeOpacity={0.3} strokeWidth={w * 0.8} />
    </G>
  );
});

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
  const [place, setPlace] = useState<Place | null>(null);
  const region = place?.region ?? null;
  const [openCountry, setOpenCountry] = useState<string | null>(null);
  const [area, setArea] = useState<Box | null>(null);
  const [regionsOpen, setRegionsOpen] = useState(false);
  const box = useRef<any>(null);

  // The Top 100 (signed-in golfers only), by position.
  // Before launch, a provisional list: the same weighting, but any course with a golfer counts.
  const [provisional, setProvisional] = useState<string[]>([]);
  useEffect(() => {
    if (!session || launched) { setProvisional([]); return; }
    supabase.rpc('provisional_rankings').then(({ data, error }) => setProvisional(error ? [] : ((data ?? []) as { course_id: string }[]).map(r => r.course_id)), () => setProvisional([]));
  }, [session, launched, mine]);
  const topRank = useMemo(() => new Map(!session ? [] : (launched ? world.slice(0, 100).map(w => w.course_id) : provisional).map((id, i) => [id, i + 1] as [string, number])), [world, session, launched, provisional]);
  const mineMap = useMemo(() => new Map(mine.map(r => [r.course_id, r])), [mine]);
  const bucketSet = useMemo(() => new Set(bucket), [bucket]);
  // Your own top 10, by score.
  const myTop = useMemo(() => new Map([...mine].sort((a, b) => b.score - a.score).slice(0, 10).map((r, i) => [r.course_id, i + 1] as [string, number])), [mine]);
  const all = useMemo(() => [...courses.values()].filter(x => x.lat != null && x.lon != null).map(co => ({ co, ...project(co.lon!, co.lat!) })), [courses]);
  const filtered = useMemo(() => {
    const base = place ? all.filter(d => d.co.country === place.country && (!place.region || d.co.region === place.region)) : all;
    return filter === 'played' ? base.filter(d => mineMap.has(d.co.id)) : filter === 'bucket' ? base.filter(d => bucketSet.has(d.co.id))
      : filter === 'top' ? base.filter(d => topRank.has(d.co.id)) : filter === 'mytop' ? base.filter(d => myTop.has(d.co.id)) : base;
  }, [all, filter, mineMap, bucketSet, place, topRank, myTop]);

  // Countries and their regions, from the courses themselves, busiest first (GB & Ireland lead).
  const places = useMemo(() => {
    const m = new Map<string, { n: number; pts: Dot[]; regions: Map<string, Dot[]> }>();
    for (const d of all) {
      const k = d.co.country || 'Elsewhere';
      let e = m.get(k); if (!e) m.set(k, e = { n: 0, pts: [], regions: new Map() });
      e.n++; e.pts.push(d);
      if (d.co.region) { const r = e.regions.get(d.co.region); r ? r.push(d) : e.regions.set(d.co.region, [d]); }
    }
    return [...m.entries()].sort((a, b) => (HOME_NATIONS.indexOf(b[0]) >= 0 ? 1e6 - HOME_NATIONS.indexOf(b[0]) : b[1].n) - (HOME_NATIONS.indexOf(a[0]) >= 0 ? 1e6 - HOME_NATIONS.indexOf(a[0]) : a[1].n));
  }, [all]);

  // How notable each course is, so a zoomed-out map shows only the best. Community rankings win once they exist;
  // until then a hand-picked list of the best-known GB&I courses leads (lib/featured.ts). Your own pins and bucket list always show.
  const worldTop = useMemo(() => new Map((launched ? world.slice(0, 100) : []).map((w, i) => [w.course_id, 100 - i])), [world, launched]);
  const always = useMemo(() => new Set([...mineMap.keys(), ...bucketSet]), [mineMap, bucketSet]);
  const priority = useCallback((co: Course) =>
    (always.has(co.id) ? 10000 : 0) + (topRank.has(co.id) ? 400 : 0) + (worldTop.get(co.id) ?? 0) * 10 + (gems.get(co.id) ?? 0) * 40 + (FEATURED_RANK.has(co.id) ? 300 + FEATURED_RANK.get(co.id)! : 0) + (WORLD_RANK.has(co.id) ? 300 + WORLD_RANK.get(co.id)! : 0) + (co.holes && co.holes >= 18 ? 1 : 0),
  [always, worldTop, gems, topRank]);


  // map units per screen pixel at zoom 1: the whole map fits the box
  const fit = size.w && size.h ? Math.max(MAP_W / size.w, MAP_H / size.h) : 1;
  const upp = fit / view.z;
  const vw = size.w * upp, vh = size.h * upp;
  const vb = `${view.cx - vw * (0.5 + MARGIN)} ${view.cy - vh * (0.5 + MARGIN)} ${vw * (1 + 2 * MARGIN)} ${vh * (1 + 2 * MARGIN)}`;
  // Smooth gestures: while a finger is down the drawn map isn't redrawn. It is moved and scaled as a
  // picture (cheap), and redrawn once at the new view when the gesture ends.
  const gesturing = useRef(false);
  const viewRef = useRef(view); if (!gesturing.current) viewRef.current = view;
  const drawnRef = useRef(view); drawnRef.current = view;
  const tx = useRef(new Animated.Value(0)).current, ty = useRef(new Animated.Value(0)).current, sc = useRef(new Animated.Value(1)).current;
  useLayoutEffect(() => { tx.setValue(0); ty.setValue(0); sc.setValue(1); }, [view, tx, ty, sc]);
  const showLive = () => {
    const d = drawnRef.current, l = viewRef.current, sz = sizeRef.current;
    const ft = sz.w && sz.h ? Math.max(MAP_W / sz.w, MAP_H / sz.h) : 1, ul = ft / l.z;
    sc.setValue(l.z / d.z); tx.setValue((d.cx - l.cx) / ul); ty.setValue((d.cy - l.cy) / ul);
  };
  const commit = () => { gesturing.current = false; setView({ ...viewRef.current }); };
  const homed = useRef(false);
  const boxZoom = (b: Box, f = 0) => {
    const ft = size.w && size.h ? Math.max(MAP_W / size.w, MAP_H / size.h) : 1;
    const bw = Math.max(f || 8, b[2] - b[0]), bh = Math.max(f || 8, b[3] - b[1]);
    return Math.min(size.w * ft / (bw * 1.25), size.h * ft / (bh * 1.25));
  };
  const home = () => zoomTo(boxZoom(UKIE_BOX) * 1.15, (UKIE_BOX[0] + UKIE_BOX[2]) / 2, (UKIE_BOX[1] + UKIE_BOX[3]) / 2);
  useEffect(() => { if (size.w && !homed.current) { homed.current = true; home(); } }, [size.w]);
  // Opened from the Countries page: show the courses you've played in that country.
  const params = useLocalSearchParams<{ country?: string }>();
  useEffect(() => {
    const country = params.country ? String(params.country) : '';
    if (!country || !size.w) return;
    const pts = all.filter(d => d.co.country === country);
    if (!pts.length) return;
    homed.current = true;
    setPlace({ country, region: null }); setFilter('played'); setSel(null);
    const b = boxOf(pts);
    zoomTo(boxZoom(b), (b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
    router.setParams({ country: undefined });
  }, [params.country, size.w, all]);
  // What's on screen (with a margin), so only nearby courses are drawn when zoomed in.
  const settle = () => {
    const v = viewRef.current, ft = sizeRef.current.w ? Math.max(MAP_W / sizeRef.current.w, MAP_H / sizeRef.current.h) : 1, u = ft / v.z;
    const hw = sizeRef.current.w * u, hh = sizeRef.current.h * u;
    setArea([v.cx - hw, v.cy - hh, v.cx + hw, v.cy + hh]);
    setDotZoom(v.z);
  };
  const uppRef = useRef(upp); uppRef.current = upp;
  const dotsRef = useRef<Dot[]>([]);

  const zoomTo = (z: number, cx?: number, cy?: number) => {
    const nz = Math.min(MAX_ZOOM, Math.max(1, z));
    setView(v => ({ cx: cx ?? v.cx, cy: cy ?? v.cy, z: nz }));
    viewRef.current = { cx: cx ?? viewRef.current.cx, cy: cy ?? viewRef.current.cy, z: nz };
    settle();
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
    onPanResponderGrant: e => { gesturing.current = true; const v = viewRef.current; g.current = { x: 0, y: 0, dist: dist(e), z: v.z, cx: v.cx, cy: v.cy, moved: false, pinch: false }; },
    onPanResponderMove: (e, s) => {
      const st = g.current, u = uppRef.current;
      const d = dist(e);
      if (d && !st.dist) { st.dist = d; st.z = viewRef.current.z; }
      if (d && st.dist) { st.pinch = true; st.moved = true; const nz = Math.min(MAX_ZOOM, Math.max(1, st.z * d / st.dist)); viewRef.current = { ...viewRef.current, z: nz }; showLive(); return; }
      if (Math.abs(s.dx) + Math.abs(s.dy) > 6) st.moved = true;
      const uu = st.pinch ? u : (sizeRef.current.w ? Math.max(MAP_W / sizeRef.current.w, MAP_H / sizeRef.current.h) / st.z : u);
      viewRef.current = { ...viewRef.current, cx: Math.min(MAP_W, Math.max(0, st.cx - s.dx * uu)), cy: Math.min(MAP_H, Math.max(0, st.cy - s.dy * uu)) };
      showLive();
    },
    onPanResponderRelease: e => {
      if (!g.current.moved) pick(e.nativeEvent.locationX, e.nativeEvent.locationY);
      commit(); settle();
    },
    onPanResponderTerminate: () => { commit(); settle(); },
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
    if (ql.length < 2) return [];
    const byId = new Map(all.map(d => [d.co.id, d]));
    return searchCourses(all.map(d => d.co), q, { limit: 6 }).map(co => byId.get(co.id)!);
  }, [q, all]);
  const goTo = (d: Dot) => { setQ(''); setSel(d.co.id); zoomTo(Math.max(viewRef.current.z, 12 * boxZoom(UKIE_BOX)), d.x, d.y); };

  // Level of detail. Zoomed right out, the best-known courses, plus the best course in each patch of
  // screen; each zoom step halves the patch, and close in every course shows. Only what's on screen
  // (and a margin) is drawn. Patches are fixed squares on the map so panning doesn't reshuffle them.
  const uppD = fit / dotZoom;                     // map units per pixel at the settled zoom
  const step = fit / 2 ** Math.floor(Math.log2(dotZoom));
  const dots = useMemo(() => {
    const inView = area ? filtered.filter(d => d.x >= area[0] && d.x <= area[2] && d.y >= area[1] && d.y <= area[3]) : filtered;
    if (filter !== 'all' || region || uppD < 0.24) return inView;
    const far = uppD > 1.2;                        // a country or more in view
    const cell = step * (far ? 80 : 40);
    const best = new Map<string, Dot>();
    const keep: Dot[] = [];
    for (const d of inView) {
      const p = priority(d.co);
      if (p >= 300 || (far && p > 1)) { keep.push(d); continue; }
      const k = `${Math.floor(d.x / cell)}:${Math.floor(d.y / cell)}`;
      const b = best.get(k);
      if (!b || p > priority(b.co) || (p === priority(b.co) && d.co.id < b.co.id)) best.set(k, d);
    }
    return [...keep, ...best.values()];
  }, [filtered, area, step, uppD, filter, region, priority]);
  dotsRef.current = dots;
  const hiddenCount = useMemo(() => (area ? filtered.filter(d => d.x >= area[0] + (area[2] - area[0]) / 4 && d.x <= area[2] - (area[2] - area[0]) / 4 && d.y >= area[1] + (area[3] - area[1]) / 4 && d.y <= area[3] - (area[3] - area[1]) / 4).length : filtered.length) - dots.filter(d => !area || (d.x >= area[0] + (area[2] - area[0]) / 4 && d.x <= area[2] - (area[2] - area[0]) / 4 && d.y >= area[1] + (area[3] - area[1]) / 4 && d.y <= area[3] - (area[3] - area[1]) / 4)).length, [filtered, dots, area]);

  const s = sel ? course(sel) : null;
  const sp = s ? mineMap.get(s.id) : undefined;
  const r = uppD * (uppD > 1.2 ? 2.1 : 2.6); // a little smaller when a whole country is in view

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      <SwipeMenu style={{ zIndex: 10 }}>
      <View style={{ paddingHorizontal: 20, paddingTop: 20, gap: 12, width: '100%', maxWidth: 1100, alignSelf: 'center', zIndex: 10 }}>
        <Header compact />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {/* Each filter in the colour of its rings on the map. */}
          <ColorChip color={c.course} label={`All ${all.length.toLocaleString()}`} on={filter === 'all'} onPress={() => setFilter('all')} />
          <ColorChip color={c.played} label={`Played ${mine.filter(m => course(m.course_id).lat != null).length}`} on={filter === 'played'} onPress={() => setFilter('played')} />
          {myTop.size ? <ColorChip color={c.top10} label={`Your top ${myTop.size}`} on={filter === 'mytop'} onPress={() => setFilter('mytop')} /> : null}
          <ColorChip color={c.gold} label={`Bucket list ${bucket.length}`} on={filter === 'bucket'} onPress={() => setFilter('bucket')} />
          {topRank.size ? <ColorChip color={c.ink} label={launched ? 'Top 100' : 'Top 100 (provisional)'} on={filter === 'top'} onPress={() => setFilter('top')} /> : null}
          <Pressable onPress={() => (place ? setPlace(null) : setRegionsOpen(true))} accessibilityRole="button" accessibilityLabel={place ? `Filtered to ${place.region ?? place.country}. Clear the filter` : 'Filter by country or region'}
            style={{ minHeight: 40, borderRadius: 999, borderWidth: 1, borderStyle: place ? 'solid' : 'dashed', paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, borderColor: place ? c.accent : c.mut, backgroundColor: place ? c.accent : 'transparent' }}>
            <FunnelIcon color={place ? c.onAccent : c.ink} />
            <Text style={{ color: place ? c.onAccent : c.ink, fontSize: 15 }}>{place ? `${place.region ?? place.country}  ×` : 'Filter by country or region ▾'}</Text>
          </Pressable>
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
      </SwipeMenu>
      <View style={{ flex: 1, margin: 12, marginTop: 12, borderRadius: 22, overflow: 'hidden', backgroundColor: c.card, width: '100%', maxWidth: 1100, alignSelf: 'center' }}>
        <View ref={box} style={{ flex: 1 }} onLayout={e => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} {...pan.panHandlers}
          accessibilityLabel={`Map of ${plural(dots.length, 'golf course')} around the world`}>
          {size.w > 0 && (
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: -size.w * MARGIN, top: -size.h * MARGIN, width: size.w * (1 + 2 * MARGIN), height: size.h * (1 + 2 * MARGIN), transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }] }}>
            <Svg width={size.w * (1 + 2 * MARGIN)} height={size.h * (1 + 2 * MARGIN)} viewBox={vb} pointerEvents="none">
              <World w={1.2 * uppD} c={c} />
              {uppD < 2.5 ? <RegionLines w={0.9 * uppD} c={c} sel={region} /> : null}
              {upp < 1 ? REGIONS.filter(r => (r.box[2] - r.box[0]) / upp > 90 && r.label[0] > view.cx - vw / 2 && r.label[0] < view.cx + vw / 2 && r.label[1] > view.cy - vh / 2 && r.label[1] < view.cy + vh / 2).map(r => (
                <SvgText key={r.name} x={r.label[0]} y={r.label[1]} fontSize={11 * upp} fill={c.mut} textAnchor="middle" fontStyle="italic" opacity={0.85}>{r.name.replace(/^County /, 'Co. ')}</SvgText>
              )) : null}
              <Dots dots={dots} r={r} c={c} mine={mineMap} bucket={bucketSet} top={topRank} myTop={myTop} labels={uppD < 0.9 || filter === 'top' || filter === 'mytop'} sel={sel} showMine={filter === 'mytop'} />
            </Svg>
            </Animated.View>
          )}
        </View>
        <View style={{ position: 'absolute', right: 12, top: 12, gap: 8 }}>
          {[['+', 1.6], ['−', 1 / 1.6]].map(([l, f]) => (
            <Pressable key={String(l)} onPress={() => zoomTo(view.z * Number(f))} accessibilityRole="button" accessibilityLabel={l === '+' ? 'Zoom in' : 'Zoom out'}
              style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: c.bg, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
              <Text style={{ fontSize: 22, color: c.ink, lineHeight: 24 }}>{l}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => (view.z > 3 ? zoomTo(1, MAP_W / 2, MAP_H / 2) : home())} accessibilityRole="button" accessibilityLabel={view.z > 3 ? 'Show the whole world' : 'Back to Britain and Ireland'}
            style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, backgroundColor: c.bg, borderWidth: 1, borderColor: c.line, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <Text style={{ fontSize: 11, color: c.ink, fontWeight: '600' }}>{view.z > 3 ? 'World' : 'UK'}</Text>
          </Pressable>
        </View>
        <Text pointerEvents="none" style={{ position: 'absolute', left: 12, top: 10, fontSize: 11, color: c.mut }}>Courses © OpenStreetMap contributors</Text>
        {place && !s ? (
          <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: c.bg, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: c.line, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1 }}><Serif size={19}>{place.region ?? place.country}</Serif><Body muted size={13}>{place.region ? `${place.country} · ` : ''}{plural(filtered.length, 'course')}{filter !== 'all' ? ` ${filter === 'played' ? 'played' : filter === 'mytop' ? 'in your top 10' : filter === 'top' ? 'in the Top 100' : 'on your bucket list'}` : ''}</Body></View>
            <Button kind="ghost" title="Clear" onPress={() => { setPlace(null); home(); }} style={{ paddingVertical: 8, minHeight: 0 }} />
          </View>
        ) : null}
        {hiddenCount > 0 && !s && !place ? <Text pointerEvents="none" style={{ position: 'absolute', left: 12, bottom: 12, fontSize: 13, color: c.mut, backgroundColor: c.bg, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, overflow: 'hidden' }}>{hiddenCount.toLocaleString()} more courses here · zoom in to see them</Text> : null}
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
            <Serif size={22} style={{ flex: 1 }}>Countries and regions</Serif>
            <Pressable onPress={() => setRegionsOpen(false)} accessibilityLabel="Close" hitSlop={10}><Text style={{ fontSize: 24, color: c.mut }}>×</Text></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 40 }}>
            {places.map(([country, e]) => {
              const opened = openCountry === country;
              const regs = [...e.regions.entries()].sort((x, y) => y[1].length - x[1].length);
              const choose = (p: Place, pts: Dot[]) => {
                setRegionsOpen(false); setPlace(p); setSel(null);
                const ukr = p.region ? REGIONS.find(x => x.name === p.region && x.country === p.country) : null;
                const b = ukr ? ukr.box : boxOf(pts);
                zoomTo(boxZoom(b), (b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
              };
              return (
                <View key={country} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingVertical: 10 }}>
                  <Pressable onPress={() => setOpenCountry(opened ? null : country)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center' }}>
                    <Serif size={18} style={{ flex: 1 }}>{country}</Serif>
                    <Body muted size={14}>{e.n.toLocaleString()}  {opened ? '▾' : '▸'}</Body>
                  </Pressable>
                  {opened ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      <Chip label={`All of ${country}`} on={place?.country === country && !place.region} onPress={() => choose({ country, region: null }, e.pts)} />
                      {regs.map(([name, pts]) => (
                        <Chip key={name} label={`${name.replace(/^County /, 'Co. ')} · ${pts.length}`} on={place?.region === name && place.country === country} onPress={() => choose({ country, region: name }, pts)} />
                      ))}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function ColorChip({ color, label, on, onPress }: { color: string; label: string; on: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ minHeight: 40, borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 15, justifyContent: 'center', borderColor: color, backgroundColor: on ? color : 'transparent' }}>
      <Text style={{ color: on ? (color === c.ink ? c.bg : '#fff') : color, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}
const FunnelIcon = ({ color }: { color: string }) => (
  <Svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round"><Path d="M3 5h18l-7 8v6l-4 2v-8z" /></Svg>
);
