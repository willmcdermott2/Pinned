import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { FadeIn } from '../components/fade';
import { CardFrame, CardRows, ShareSheet } from '../components/sharecard';
import { Body, Button, Card, Chip, Serif, Title } from '../components/ui';
import { longDate } from '../lib/dates';
import { supabase } from '../lib/supabase';
import { listPhotos } from '../lib/photos';
import { useStore } from '../lib/store';
import { serif, serifItalic, useColors } from '../lib/theme';
import { f1, plural, type PinScore } from '../lib/types';
import { useWrappedOpen } from '../lib/wrappedwindow';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const yearOf = (p: PinScore) => Number((p.played_on ?? (p as any).updated_at ?? '').slice(0, 4));

// Your year in golf: the courses you played, your favourites, where you went.
export default function Wrapped() {
  const c = useColors();
  const params = useLocalSearchParams<{ year?: string; share?: string }>();
  const { mine, course, session, profile } = useStore();
  // Wrapped is about new courses: a course counts in the year you first played it, and going back
  // to it in a later year doesn't bring it back.
  const [rounds, setRounds] = useState<{ course_id: string; played_on: string; played_precision?: string }[]>([]);
  useEffect(() => {
    if (!session) return;
    supabase.from('rounds').select('*').eq('user_id', session.user.id).then(({ data, error }) => setRounds(error ? [] : (data ?? []) as any[]), () => {});
  }, [session, mine]);
  // When each course was first played (the earliest round, or the date on the pin), and how exactly.
  const first = useMemo(() => {
    const m = new Map<string, { on: string; precision?: string }>();
    const see = (id: string, on: string | null | undefined, precision?: string) => { if (on && (!m.has(id) || on < m.get(id)!.on)) m.set(id, { on: on.slice(0, 10), precision }); };
    rounds.forEach(r => see(r.course_id, r.played_on, r.played_precision));
    mine.forEach(p => see(p.course_id, p.played_on, p.played_precision));
    return m;
  }, [rounds, mine]);
  const firstYear = (p: PinScore) => (first.has(p.course_id) ? Number(first.get(p.course_id)!.on.slice(0, 4)) : yearOf(p));
  const years = useMemo(() => [...new Set(mine.map(firstYear).filter(Boolean))].sort((a, b) => b - a), [mine, first]);
  const [year, setYear] = useState<number>(Number(params.year) || years[0] || new Date().getFullYear());
  const [photos, setPhotos] = useState(0);
  const wopen = useWrappedOpen();
  const [golfers, setGolfers] = useState<Map<string, number> | null>(null);
  const [share, setShare] = useState(false);
  useEffect(() => { if (!years.includes(year) && years.length) setYear(years[0]); }, [years]);
  // Opened from "Share my top 10" on Home: straight to the share card.
  useEffect(() => { if (params.share && mine.length) { setShare(true); router.setParams({ share: undefined }); } }, [params.share, mine.length]);
  useEffect(() => {
    if (!session) return;
    listPhotos({ userId: session.user.id, limit: 500 }).then(ps => setPhotos(ps.filter(p => p.created_at.startsWith(String(year))).length)).catch(() => {});
  }, [session, year]);

  const w = useMemo(() => {
    const ps = mine.filter(p => firstYear(p) === year).sort((a, b) => b.score - a.score);
    const dated = ps.map(p => first.get(p.course_id)).filter((f): f is { on: string; precision?: string } => !!f && f.precision !== 'year');
    const cos = ps.map(p => ({ p, co: course(p.course_id) }));
    const count = (xs: string[]) => { const m = new Map<string, number>(); xs.forEach(x => m.set(x, (m.get(x) ?? 0) + 1)); return [...m.entries()].sort((a, b) => b[1] - a[1]); };
    const types = count(cos.map(x => x.co.type).filter(t => t !== 'Other'));
    const regions = count(cos.map(x => x.co.region || x.co.country || '').filter(Boolean));
    const months = count(dated.map(f => MONTHS[Number(f.on.slice(5, 7)) - 1]));
    const north = cos.filter(x => x.co.lat != null).sort((a, b) => b.co.lat! - a.co.lat!)[0];
    const opener = ps.filter(p => first.get(p.course_id)?.precision === 'day' || (first.has(p.course_id) && !first.get(p.course_id)!.precision)).sort((a, b) => first.get(a.course_id)!.on.localeCompare(first.get(b.course_id)!.on))[0];
    return { ps, cos, types, regions, months, north, first: opener, best: cos[0], avg: ps.length ? ps.reduce((s, p) => s + Number(p.score), 0) / ps.length : 0 };
  }, [mine, year, course, first]);

  // How many golfers on pinned have played each of this year's courses, for the "Uncovered gem".
  useEffect(() => {
    const ids = w.ps.map(p => p.course_id).slice(0, 200);
    if (!session || !ids.length) { setGolfers(null); return; }
    supabase.rpc('course_golfer_counts', { p_ids: ids }).then(({ data, error }) =>
      setGolfers(error ? null : new Map(((data ?? []) as { course_id: string; golfers: number }[]).map(r => [r.course_id, r.golfers]))), () => setGolfers(null));
  }, [session, w.ps]);
  // Your uncovered gem: a course you loved (6.8+) this year that the fewest golfers on pinned have played.
  const gem = useMemo(() => {
    if (!golfers || w.ps.length < 2) return null;
    const loved = w.cos.filter(x => Number(x.p.score) >= 6.8 && x.co.id !== w.best?.co.id)
      .map(x => ({ ...x, n: golfers.get(x.co.id) ?? 1 }))
      .sort((a, b) => a.n - b.n || Number(b.p.score) - Number(a.p.score));
    return loved[0] && loved[0].n <= 25 ? loved[0] : null;
  }, [golfers, w]);

  // Your best find: a course first played this year that went highest into your list (not the course of the year).
  const find = useMemo(() => {
    const before = new Set(rounds.filter(r => Number(r.played_on.slice(0, 4)) < year).map(r => r.course_id));
    const firsts = w.cos.filter(x => !before.has(x.co.id) && x.co.id !== w.best?.co.id && (!x.p.played_on || Number(x.p.played_on.slice(0, 4)) >= year));
    return w.ps.length > 2 ? firsts.sort((a, b) => a.p.rank - b.p.rank)[0] ?? null : null;
  }, [w, rounds, year]);

  if (!session) return <View style={{ padding: 24 }}><Body muted>Sign in to see your Wrapped.</Body></View>;
  if (!wopen.open) return <View style={{ padding: 24, gap: 8 }}><Title size={30}>Wrapped is resting</Title><Body muted>Your year in golf opens on {Number(wopen.from.slice(3))} {MONTHS[Number(wopen.from.slice(0, 2)) - 1]} and stays until New Year's Eve.</Body></View>;

  const Big = ({ n, label }: { n: string | number; label: string }) => (
    <View style={{ alignItems: 'center', gap: 2 }}><Text style={{ fontFamily: serif, fontSize: 64, lineHeight: 70, color: c.ink }}>{n}</Text><Body muted>{label}</Body></View>
  );
  const Slide = ({ i, kicker, children }: { i: number; kicker: string; children: React.ReactNode }) => (
    <FadeIn delay={i * 90}><Card style={{ gap: 12, alignItems: 'center', paddingVertical: 28 }}>
      <Body muted style={{ fontFamily: serifItalic, fontSize: 17 }}>{kicker}</Body>
      {children}
    </Card></FadeIn>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 14, width: '100%', maxWidth: 620, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: `Wrapped ${year}` }} />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Body muted style={{ fontFamily: serifItalic, fontSize: 18 }}>pinned wrapped</Body>
        <Title size={44} style={{ textAlign: 'center' }}>Your {year} in golf</Title>
        {years.length > 1 ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center', marginTop: 6 }}>
          {years.map(y => <Chip key={y} label={String(y)} on={y === year} onPress={() => setYear(y)} />)}
        </View> : null}
      </View>

      {!w.ps.length ? (
        <Card style={{ alignItems: 'center', gap: 10, paddingVertical: 30 }}>
          <Body muted style={{ textAlign: 'center', maxWidth: 420 }}>Nothing pinned for {year} yet. Add the day you played when you pin a course and your year builds itself here.</Body>
          <Button title="Pin a course" onPress={() => router.push('/pin')} />
        </Card>
      ) : <>
        <Slide i={0} kicker="This year you played"><Big n={w.ps.length} label={w.ps.length === 1 ? 'new course' : 'new courses'} />{w.first ? <Body muted size={14} style={{ textAlign: 'center' }}>Starting with {course(w.first.course_id).name} on {longDate(first.get(w.first.course_id)!.on)}</Body> : null}</Slide>
        {w.best ? <Slide i={1} kicker="Your course of the year">
          <Text style={{ fontFamily: serif, fontSize: 34, lineHeight: 38, color: c.ink, textAlign: 'center' }}>{w.best.co.name}</Text>
          <Body muted>{f1(w.best.p.score)} out of 10 · #{w.best.p.rank} of all time</Body>
        </Slide> : null}
        {w.ps.length > 1 ? <Slide i={2} kicker={`Your top ${Math.min(5, w.ps.length)} of ${year}`}>
          <View style={{ alignSelf: 'stretch', gap: 8 }}>
            {w.cos.slice(0, 5).map((x, i) => (
              <View key={x.co.id} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                <Text style={{ fontFamily: serif, fontSize: 22, color: c.mut, width: 26, textAlign: 'right' }}>{i + 1}</Text>
                <Serif size={18} style={{ flex: 1 }} numberOfLines={1}>{x.co.name}</Serif>
                <Text style={{ fontFamily: serif, fontSize: 18, color: c.ink }}>{f1(x.p.score)}</Text>
              </View>
            ))}
          </View>
        </Slide> : null}
        {find ? <Slide i={2} kicker="Your best find">
          <Text style={{ fontFamily: serif, fontSize: 30, lineHeight: 34, color: c.ink, textAlign: 'center' }}>{find.co.name}</Text>
          <Body muted style={{ textAlign: 'center' }}>New to you this year, and straight in at #{find.p.rank} of {mine.length} on your list.</Body>
        </Slide> : null}
        {gem && gem.co.id !== find?.co.id ? <Slide i={2} kicker="Your uncovered gem">
          <Text style={{ fontFamily: serif, fontSize: 30, lineHeight: 34, color: c.ink, textAlign: 'center' }}>{gem.co.name}</Text>
          <Body muted style={{ textAlign: 'center' }}>{f1(gem.p.score)} out of 10 from you. {gem.n <= 1 ? "You're the only golfer on pinned to have played it." : `Only ${gem.n} golfers on pinned have played it.`}</Body>
        </Slide> : null}
        {w.types.length ? <Slide i={3} kicker="You were drawn to"><Big n={w.types[0][0]} label={`${plural(w.types[0][1], 'course')} this year`} /></Slide> : null}
        {w.regions.length ? <Slide i={4} kicker="You played golf in">
          <Big n={w.regions.length} label={w.regions.length === 1 ? 'region' : 'regions'} />
          <Body muted style={{ textAlign: 'center' }}>{w.regions.slice(0, 6).map(r => r[0]).join(' · ')}</Body>
        </Slide> : null}
        {w.months.length ? <Slide i={5} kicker="Your busiest month"><Big n={w.months[0][0]} label={plural(w.months[0][1], 'round')} /></Slide> : null}
        {w.north ? <Slide i={6} kicker="Furthest north"><Text style={{ fontFamily: serif, fontSize: 28, color: c.ink, textAlign: 'center' }}>{w.north.co.name}</Text></Slide> : null}
        <Slide i={7} kicker="Along the way">
          <View style={{ flexDirection: 'row', gap: 30 }}>
            <Big n={f1(w.avg)} label="average score" />
            <Big n={photos} label={photos === 1 ? 'photo' : 'photos'} />
          </View>
        </Slide>
        <Button title="Share my Wrapped" onPress={() => setShare(true)} />
        <ShareSheet open={share} onClose={() => setShare(false)} name={`pinned-wrapped-${year}`} text={`My ${year} in golf on pinned`}>
          {ref => (
            <CardFrame ref={ref} kicker={`${profile?.display_name || '@' + (profile?.username ?? '')} · pinned wrapped`} title={`My ${year} in golf`}>
              <View style={{ gap: 14 }}>
                <View style={{ flexDirection: 'row', gap: 22 }}>
                  <View><Text style={{ fontFamily: serif, fontSize: 44, color: '#1d1d1a' }}>{w.ps.length}</Text><Text style={{ fontSize: 11, color: '#66645d' }}>new courses played</Text></View>
                  {w.regions.length ? <View><Text style={{ fontFamily: serif, fontSize: 44, color: '#1d1d1a' }}>{w.regions.length}</Text><Text style={{ fontSize: 11, color: '#66645d' }}>regions</Text></View> : null}
                  {w.types.length ? <View style={{ flex: 1 }}><Text style={{ fontFamily: serif, fontSize: 26, marginTop: 12, color: '#1d1d1a' }} numberOfLines={1}>{w.types[0][0]}</Text><Text style={{ fontSize: 11, color: '#66645d' }}>favourite type</Text></View> : null}
                </View>
                <CardRows rows={w.cos.slice(0, 5).map(x => ({ name: x.co.name, sub: x.co.region || x.co.country || undefined, score: f1(x.p.score) }))} />
              </View>
            </CardFrame>
          )}
        </ShareSheet>
      </>}
    </ScrollView>
  );
}
