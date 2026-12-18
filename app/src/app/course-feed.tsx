import { router, Stack } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Image, Linking, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Body, Card, Pill, Serif, Title } from '../components/ui';
import { longDate } from '../lib/dates';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { serif, useColors } from '../lib/theme';

type Post = { id: string; kind: 'mover' | 'club' | 'news'; course_id: string | null; title: string; body: string | null; image_url: string | null; link_url: string | null; sponsor: string | null; rank_from: number | null; rank_to: number | null; period_days: number | null; starts_at: string };
type Move = { course_id: string; from: number; to: number };

// Course news: the biggest movers in the Top 100 (from the weekly snapshots), and posts from clubs
// and from us. Posts are added in the database (feed_posts); nothing here is written from the app.
export default function CourseFeed() {
  const c = useColors();
  const { course } = useStore();
  const [posts, setPosts] = useState<Post[]>([]);
  const [moves, setMoves] = useState<{ since: string; list: Move[] } | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: ps }, { data: days }] = await Promise.all([
      supabase.from('feed_posts').select('*').order('starts_at', { ascending: false }).limit(50),
      supabase.from('ranking_snapshots').select('taken_on').order('taken_on', { ascending: false }).limit(400),
    ]);
    setPosts((ps ?? []) as Post[]);
    // Movers: the latest snapshot against the newest one at least four weeks older.
    const dates = [...new Set(((days ?? []) as { taken_on: string }[]).map(d => d.taken_on))];
    const latest = dates[0];
    const before = latest ? dates.find(d => Date.parse(latest) - Date.parse(d) >= 28 * 864e5) : undefined;
    if (latest && before) {
      const [{ data: a }, { data: b }] = await Promise.all([
        supabase.from('ranking_snapshots').select('course_id,rank').eq('taken_on', latest).lte('rank', 100),
        supabase.from('ranking_snapshots').select('course_id,rank').eq('taken_on', before),
      ]);
      const old = new Map(((b ?? []) as { course_id: string; rank: number }[]).map(r => [r.course_id, r.rank]));
      const list = ((a ?? []) as { course_id: string; rank: number }[]).filter(r => old.has(r.course_id))
        .map(r => ({ course_id: r.course_id, from: old.get(r.course_id)!, to: r.rank }))
        .filter(m => Math.abs(m.from - m.to) >= 3).sort((x, y) => Math.abs(y.from - y.to) - Math.abs(x.from - x.to)).slice(0, 10);
      setMoves({ since: before, list });
    } else setMoves(null);
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 14, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <Stack.Screen options={{ title: 'Course feed', headerBackTitle: 'Back' }} />
      <Title>Course feed</Title>
      <Body muted>The biggest movers in the Top 100, and news from the clubs.</Body>
      {moves && moves.list.length ? <Card style={{ gap: 4 }}>
        <Serif size={21}>Biggest movers</Serif>
        <Body muted size={13}>Since {longDate(moves.since)}</Body>
        {moves.list.map(m => {
          const up = m.to < m.from;
          return (
            <Pressable key={m.course_id} onPress={() => router.push(`/course/${m.course_id}`)} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
              <Body style={{ fontFamily: serif, fontSize: 20, width: 40, textAlign: 'center' }}>#{m.to}</Body>
              <Body style={{ flex: 1, fontFamily: serif, fontSize: 17 }} numberOfLines={1}>{course(m.course_id).name}</Body>
              <Body size={14} style={{ color: up ? c.goodInk : c.diffInk, fontWeight: '600' }}>{up ? '▲' : '▼'} {Math.abs(m.from - m.to)}</Body>
            </Pressable>
          );
        })}
      </Card> : null}
      {posts.map(p => (
        <Card key={p.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <Pill label={p.kind === 'club' ? (p.sponsor ? `Sponsored · ${p.sponsor}` : 'From the club') : p.kind === 'mover' ? 'Mover' : 'News'} />
            <Body muted size={13}>{longDate(p.starts_at)}</Body>
          </View>
          {p.image_url ? <Image source={{ uri: p.image_url }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: c.soft }} resizeMode="cover" /> : null}
          <Serif size={20}>{p.title}</Serif>
          {p.kind === 'mover' && p.rank_from && p.rank_to ? <Body muted size={14}>#{p.rank_from} → #{p.rank_to}{p.period_days ? ` in ${p.period_days} days` : ''}</Body> : null}
          {p.body ? <Body>{p.body}</Body> : null}
          <View style={{ flexDirection: 'row', gap: 16 }}>
            {p.course_id ? <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => router.push(`/course/${p.course_id}`)}>{course(p.course_id).name}</Body> : null}
            {p.link_url && /^https:\/\//.test(p.link_url) ? <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL(p.link_url!)}>Read more</Body> : null}
          </View>
        </Card>
      ))}
      {!loading && !posts.length && !(moves && moves.list.length) ? (
        <Card style={{ alignItems: 'center', paddingVertical: 32, gap: 6 }}>
          <Body muted style={{ textAlign: 'center' }}>Nothing here yet. Once the Top 100 has a few weeks of history, the biggest movers show up here, along with news from clubs.</Body>
        </Card>
      ) : null}
    </ScrollView>
  );
}
