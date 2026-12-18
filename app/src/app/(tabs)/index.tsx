import { router } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { FriendsFeed } from '../../components/feed';
import { TravelStats } from '../../components/travel';
import { Recommendations, TagPrompts, WrappedPrompt } from '../../components/homecards';
import { BucketShare, CardFrame, CardRows, ShareSheet } from '../../components/sharecard';
import { Screen } from '../../components/screen';
import { SkeletonRows } from '../../components/skeleton';
import { Body, Button, Card, Chip, Pill, Score, Serif, Title } from '../../components/ui';
import { useStore } from '../../lib/store';
import { useWrappedOpen } from '../../lib/wrappedwindow';
import { serif, useColors } from '../../lib/theme';
import { f1, TYPES, where } from '../../lib/types';

export default function MyCourses() {
  const c = useColors();
  const { session, mine, course, reload, bucket, ready, profile } = useStore();
  const [share, setShare] = useState(false);
  const [bucketShare, setBucketShare] = useState(false);
  // What the shared top 10 is of: everything, one country, or one type of course.
  const [shareBy, setShareBy] = useState<{ by: 'all' | 'country' | 'type'; v?: string }>({ by: 'all' });
  const wrapped = useWrappedOpen();
  const [type, setType] = useState('All');
  const [refreshing, setRefreshing] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const coursesY = useRef(0);
  const typesY = useRef(0);
  const refresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };

  if (!session) return (
    <Screen><Card style={{ alignItems: 'center', gap: 12, paddingVertical: 36 }}>
      <Title size={30}>Your board starts here</Title>
      <Body muted style={{ textAlign: 'center', maxWidth: 440 }}>Create a free account to pin the courses you've played. Each one finds its exact place on your list through a few head-to-heads.</Body>
      <Button title="Create an account" onPress={() => router.push('/auth?mode=signup')} />
    </Card></Screen>
  );
  if (!ready) return <Screen><Card><SkeletonRows n={6} /></Card></Screen>;
  if (!mine.length) return (
    <Screen refreshing={refreshing} onRefresh={refresh} scrollRef={scroll}><TagPrompts /><Card style={{ alignItems: 'center', gap: 12, paddingVertical: 36 }}>
      <Title size={30}>Your board is empty</Title>
      <Body muted style={{ textAlign: 'center', maxWidth: 440 }}>Tick the courses you've played, then settle a few quick head-to-heads for each to pin it to its exact place on your list.</Body>
      <Button title="Add the courses you've played" onPress={() => router.push('/onboard')} />
      <Button kind="ghost" title="Pin just one" onPress={() => router.push('/pin')} />
    </Card><FriendsFeed /></Screen>
  );

  const byType = [...TYPES, 'Other'].map(t => {
    const r = mine.filter(x => course(x.course_id).type === t);
    return { t, n: r.length, avg: r.length ? r.reduce((s, x) => s + Number(x.score), 0) / r.length : 0 };
  }).filter(x => x.n);
  const max = Math.max(...byType.map(x => x.n));
  const best = [...byType].sort((a, b) => b.avg - a.avg)[0];
  const rows = type === 'All' ? mine : mine.filter(x => course(x.course_id).type === type);
  const countries = new Set(mine.map(x => course(x.course_id).country).filter(Boolean)).size;
  const byCountry = [...mine.reduce((m, x) => { const k = course(x.course_id).country; if (k) m.set(k, (m.get(k) ?? 0) + 1); return m; }, new Map<string, number>())].sort((a, b) => b[1] - a[1]);
  const maxCountry = byCountry[0]?.[1] ?? 1;
  const jump = (y: number) => scroll.current?.scrollTo({ y: Math.max(0, y - 12), animated: true });

  return (
    <Screen refreshing={refreshing} onRefresh={refresh} scrollRef={scroll}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {([[mine.length, 'courses pinned', () => { if (type !== 'All') setType('All'); jump(coursesY.current); }], [countries, 'countries', () => router.push('/countries')], [byType.length, 'course types', () => jump(typesY.current)]] as [number, string, () => void][]).map(([n, l, go]) => (
          <Pressable key={l} accessibilityRole="button" accessibilityLabel={`${n} ${l}`} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })} onPress={go}>
            <Card style={{ flex: 1, padding: 14 }}><Title size={30}>{n}</Title><Body muted size={13}>{l} ›</Body></Card>
          </Pressable>
        ))}
      </View>
      <WrappedPrompt />
      <TagPrompts />
      <TravelStats pins={mine} course={course} />
      <FriendsFeed />
      <Recommendations />
      <ShareSheet open={share} onClose={() => setShare(false)} name="pinned-top-10" text="My top 10 golf courses on pinned" header={<>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Chip label="Overall" on={shareBy.by === 'all'} onPress={() => setShareBy({ by: 'all' })} />
          {byCountry.length > 1 ? <Chip label="By country" on={shareBy.by === 'country'} onPress={() => setShareBy({ by: 'country', v: byCountry[0][0] })} /> : null}
          {byType.length > 1 ? <Chip label="By course type" on={shareBy.by === 'type'} onPress={() => setShareBy({ by: 'type', v: [...byType].sort((a, b) => b.n - a.n)[0].t })} /> : null}
          {wrapped.open ? <Chip label={`Wrapped ${new Date().getFullYear()}`} onPress={() => { setShare(false); router.push({ pathname: '/wrapped', params: { share: '1' } }); }} /> : null}
        </View>
        {shareBy.by !== 'all' ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {(shareBy.by === 'country' ? byCountry.map(([k]) => k) : byType.map(x => x.t)).map(v => <Chip key={v} label={v} on={shareBy.v === v} onPress={() => setShareBy({ ...shareBy, v })} />)}
        </ScrollView> : null}
      </>}>
        {ref => {
          const pool = shareBy.by === 'country' ? mine.filter(x => course(x.course_id).country === shareBy.v) : shareBy.by === 'type' ? mine.filter(x => course(x.course_id).type === shareBy.v) : mine;
          const top = [...pool].sort((a, b) => b.score - a.score).slice(0, 10);
          const what = shareBy.by === 'country' ? ` in ${shareBy.v}` : shareBy.by === 'type' ? ` ${String(shareBy.v).toLowerCase()} courses` : '';
          return (
            <CardFrame ref={ref} kicker={`${profile?.display_name || '@' + (profile?.username ?? '')} · ${pool.length} pinned`} title={`My top ${top.length < 10 ? top.length : 10}${what}`}>
              <CardRows rows={top.map(x => ({ name: course(x.course_id).name, sub: shareBy.by === 'all' ? undefined : course(x.course_id).place || undefined, score: f1(x.score) }))} />
            </CardFrame>
          );
        }}
      </ShareSheet>
      <View onLayout={e => { coursesY.current = e.nativeEvent.layout.y; }}><Card style={{ gap: 4 }}>
        <Title size={30}>{type === 'All' ? 'My courses' : `${type} courses`}</Title>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <Body muted>{rows.length} pinned</Body>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6 }}>
            <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => router.push({ pathname: '/photos', params: { who: 'mine' } })}>My gallery</Body>
            <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/pin')}>Pin a course</Body>
            <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => setShare(true)}>Share my top 10</Body>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 }}>
          {['All', ...byType.map(x => x.t)].map(t => <Chip key={t} label={t} on={t === type} onPress={() => setType(t)} />)}
        </View>
        {rows.slice(0, 10).map((r, i) => {
          const co = course(r.course_id);
          return (
            <Pressable key={r.course_id} onPress={() => router.push(`/course/${r.course_id}`)} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
              <Body style={{ fontFamily: serif, fontSize: 24, width: 32, textAlign: 'center', color: c.mut }}>{i + 1}</Body>
              <View style={{ flex: 1, gap: 3 }}>
                <Serif numberOfLines={2}>{co.name}</Serif>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Pill label={co.type} /><Body muted size={14}>{where(co)}{type !== 'All' ? ` · #${r.rank} overall` : ''}</Body>
                </View>
              </View>
              <Score value={r.score} band={r.band} />
            </Pressable>
          );
        })}
        {rows.length > 10 ? <Pressable onPress={() => router.push('/my-courses')} accessibilityRole="button" style={({ pressed }) => ({ paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line, alignItems: 'center', opacity: pressed ? 0.7 : 1 })}>
          <Body style={{ fontWeight: '600' }}>See all {rows.length} ›</Body>
        </Pressable> : null}
      </Card></View>
      <View onLayout={e => { typesY.current = e.nativeEvent.layout.y; }}><Card style={{ gap: 10 }}>
        <Serif size={21}>By course type</Serif>
        {byType.map(x => (
          <Pressable key={x.t} onPress={() => setType(type === x.t ? 'All' : x.t)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Body style={{ width: 96, fontWeight: type === x.t ? '700' : '400' }}>{x.t}</Body>
            <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.soft }}><View style={{ width: `${(x.n / max) * 100}%`, height: 8, borderRadius: 4, backgroundColor: c.accent }} /></View>
            <Body style={{ width: 24, textAlign: 'right' }}>{x.n}</Body>
          </Pressable>
        ))}
        <Body muted size={14}>Your {best.t.toLowerCase()} courses score highest on average ({f1(best.avg)}).</Body>
      </Card></View>
      {byCountry.length ? <Card style={{ gap: 10 }}>
        <Serif size={21}>By country</Serif>
        {byCountry.slice(0, 6).map(([k, n]) => (
          <Pressable key={k} onPress={() => router.push({ pathname: '/map', params: { country: k } })} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Body style={{ width: 96 }} numberOfLines={1}>{k}</Body>
            <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.soft }}><View style={{ width: `${(n / maxCountry) * 100}%`, height: 8, borderRadius: 4, backgroundColor: c.played }} /></View>
            <Body style={{ width: 24, textAlign: 'right' }}>{n}</Body>
          </Pressable>
        ))}
        <Body size={14} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/countries')}>{byCountry.length > 6 ? `All ${byCountry.length} countries on a map` : 'See them on a map'} ›</Body>
      </Card> : null}
      {bucket.length ? <Card style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
          <Serif size={19}>Bucket list</Serif>
          <Body muted size={13}>{bucket.length} to play</Body>
        </View>
        {bucket.slice(0, 5).map(id => { const co = course(id); return (
          <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line }}>
            <Pressable onPress={() => router.push({ pathname: '/pin', params: { course: id } })} accessibilityRole="button" accessibilityLabel={`Tick off ${co.name} and pin it`} hitSlop={8}
              style={({ pressed }) => ({ width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: c.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.ink : 'transparent' })}>
              {({ pressed }) => <Body size={12} style={{ color: pressed ? c.bg : c.ink, fontWeight: '700' }}>✓</Body>}
            </Pressable>
            <Pressable onPress={() => router.push(`/course/${id}`)} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'baseline', gap: 10, opacity: pressed ? 0.7 : 1 })}>
              <Body size={15} numberOfLines={1} style={{ flex: 1, fontFamily: serif }}>{co.name}</Body>
              <Body muted size={12} numberOfLines={1} style={{ maxWidth: '45%' }}>{where(co)}</Body>
            </Pressable>
          </View>); })}
        <View style={{ flexDirection: 'row', gap: 14, paddingTop: 4, flexWrap: 'wrap' }}>
          <Body muted size={13} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/bucket')}>{bucket.length > 5 ? `See all ${bucket.length}` : 'Open bucket list'} · tick one off to pin it</Body>
          <Body muted size={13} style={{ textDecorationLine: 'underline' }} onPress={() => setBucketShare(true)}>Share</Body>
        </View>
        <BucketShare open={bucketShare} onClose={() => setBucketShare(false)} />
      </Card> : null}
    </Screen>
  );
}
