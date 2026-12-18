import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Body, Card, Serif, Title } from '../../components/ui';
import { useStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { serif, useColors } from '../../lib/theme';
import { f1, nameOf, type PinScore, type Profile } from '../../lib/types';

// Your top 10 next to a friend's: green where you agree, clay where you clearly don't.
export default function Compare() {
  const c = useColors();
  const { username } = useLocalSearchParams<{ username: string }>();
  const { mine, course, profile } = useStore();
  const { width } = useWindowDimensions();
  const [p, setP] = useState<Profile | null | undefined>(undefined);
  const [pins, setPins] = useState<PinScore[]>([]);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('profiles').select('*').eq('username', String(username).toLowerCase()).maybeSingle();
      setP((data as Profile) ?? null);
      if (data) { const { data: ps } = await supabase.from('pin_scores').select('*').eq('user_id', data.id); setPins((ps ?? []) as PinScore[]); }
    })();
  }, [username]);

  const top = (l: PinScore[]) => [...l].sort((a, b) => b.score - a.score).slice(0, 10);
  const myTop = useMemo(() => top(mine), [mine]);
  const theirTop = useMemo(() => top(pins), [pins]);
  const mineBy = useMemo(() => new Map([...mine].sort((a, b) => b.score - a.score).map((r, i) => [r.course_id, { ...r, pos: i + 1 }])), [mine]);
  const theirsBy = useMemo(() => new Map([...pins].sort((a, b) => b.score - a.score).map((r, i) => [r.course_id, { ...r, pos: i + 1 }])), [pins]);

  if (p === undefined) return <View style={{ padding: 24 }}><Body muted>Loading…</Body></View>;
  if (!p) return <View style={{ padding: 24 }}><Body muted>There's no golfer called @{username}.</Body></View>;
  const them = nameOf(p);
  const shared = myTop.filter(r => theirTop.some(t => t.course_id === r.course_id)).length;
  // A clear difference: you both played it but one of you has it in the top 10 and the other scores it 1.5+ lower.
  const verdict = (id: string, other: Map<string, PinScore & { pos: number }>, self: Map<string, PinScore & { pos: number }>) => {
    const o = other.get(id), s = self.get(id)!;
    if (!o) return { kind: 'none' as const, note: 'not played' };
    if (o.pos <= 10) return { kind: 'good' as const, note: `#${o.pos}` };
    if (s.score - o.score >= 1.5) return { kind: 'diff' as const, note: `#${o.pos} · ${f1(o.score)}` };
    return { kind: 'none' as const, note: `#${o.pos} · ${f1(o.score)}` };
  };
  const wide = width >= 720;
  const Column = ({ title, rows, self, other, who }: { title: string; rows: PinScore[]; self: typeof mineBy; other: typeof mineBy; who: string }) => (
    <Card style={{ flex: 1, gap: 0, padding: 14 }}>
      <Serif size={20} style={{ marginBottom: 6 }}>{title}</Serif>
      {rows.map((r, i) => {
        const v = verdict(r.course_id, other, self);
        return (
          <Pressable key={r.course_id} onPress={() => router.push(`/course/${r.course_id}`)} accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 9, paddingHorizontal: 8, marginTop: 4, borderRadius: 10, backgroundColor: v.kind === 'good' ? c.good : v.kind === 'diff' ? c.diff : 'transparent' }}>
            <Body style={{ fontFamily: serif, fontSize: 18, width: 24, textAlign: 'center', color: c.mut }}>{i + 1}</Body>
            <View style={{ flex: 1 }}>
              <Body size={15} numberOfLines={1} style={{ fontFamily: serif }}>{course(r.course_id).name}</Body>
              <Body size={12} style={{ color: v.kind === 'good' ? c.goodInk : v.kind === 'diff' ? c.diffInk : c.mut }}>{who}: {v.note}</Body>
            </View>
            <Body size={14} style={{ fontFamily: serif }}>{f1(r.score)}</Body>
          </Pressable>
        );
      })}
      {!rows.length ? <Body muted size={14}>Nothing pinned yet.</Body> : null}
    </Card>
  );
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 14, width: '100%', maxWidth: 1000, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: 'Compare', headerBackTitle: 'Back' }} />
      <Title>You and {them}</Title>
      <Body muted>{shared ? `${shared} course${shared === 1 ? '' : 's'} in both top 10s.` : 'No courses in both top 10s yet.'}</Body>
      <View style={{ flexDirection: 'row', gap: 14, flexWrap: 'wrap' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: c.good }} /><Body size={13} muted>in both top 10s</Body></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 14, height: 14, borderRadius: 4, backgroundColor: c.diff }} /><Body size={13} muted>played by both, scored 1.5+ apart</Body></View>
      </View>
      <View style={{ flexDirection: wide ? 'row' : 'column', gap: 14 }}>
        <Column title={profile ? 'Your top 10' : 'You'} rows={myTop} self={mineBy} other={theirsBy} who={them} />
        <Column title={`${them}'s top 10`} rows={theirTop} self={theirsBy} other={mineBy} who="You" />
      </View>
    </ScrollView>
  );
}
