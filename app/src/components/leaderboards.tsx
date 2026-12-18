import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { serif, useColors } from '../lib/theme';
import { nameOf, plural } from '../lib/types';
import { Avatar } from './avatar';
import { Body, Button, Card, Chip, Serif } from './ui';

type Kind = 'top' | 'region' | 'countries';
type Row = { user_id: string; username: string; display_name: string | null; avatar_path: string | null; played: number; total: number | null; place: number };

/**
 * Leaderboards: who has played the most of a country's top 100 courses, of a county's top courses,
 * and the most countries. Everyone (golfers who chose to appear), your friends, or one group.
 */
export function Leaderboards({ groupId, start = 'friends' }: { groupId?: string; start?: 'all' | 'friends' }) {
  const c = useColors();
  const { courses, mine, course, session, profile, reload } = useStore();
  const uid = session?.user.id;
  const [scope, setScope] = useState<'all' | 'friends'>(start);
  const [kind, setKind] = useState<Kind>('top');
  // Countries with courses, the ones you've played first (most played first), then the busiest.
  const countries = useMemo(() => {
    const n = new Map<string, number>(), mineN = new Map<string, number>();
    for (const co of courses.values()) if (co.country) n.set(co.country, (n.get(co.country) ?? 0) + 1);
    for (const r of mine) { const k = course(r.course_id).country; if (k) mineN.set(k, (mineN.get(k) ?? 0) + 1); }
    return [...n.keys()].sort((a, b) => (mineN.get(b) ?? 0) - (mineN.get(a) ?? 0) || (n.get(b) ?? 0) - (n.get(a) ?? 0));
  }, [courses, mine, course]);
  const [country, setCountry] = useState<string | null>(null);
  const ctry = country ?? countries[0] ?? 'Scotland';
  const regions = useMemo(() => {
    const n = new Map<string, number>(), mineN = new Map<string, number>();
    for (const co of courses.values()) if (co.country === ctry && co.region) n.set(co.region, (n.get(co.region) ?? 0) + 1);
    for (const r of mine) { const co = course(r.course_id); if (co.country === ctry && co.region) mineN.set(co.region, (mineN.get(co.region) ?? 0) + 1); }
    return [...n.keys()].sort((a, b) => (mineN.get(b) ?? 0) - (mineN.get(a) ?? 0) || a.localeCompare(b));
  }, [courses, mine, course, ctry]);
  const [region, setRegion] = useState<string | null>(null);
  const reg = region && regions.includes(region) ? region : regions[0] ?? null;
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!uid) return;
    if (kind === 'region' && !reg) { setRows([]); return; }
    setRows(null); setErr('');
    supabase.rpc('leaderboard', {
      p_kind: kind === 'countries' ? 'countries' : 'top',
      p_country: kind === 'countries' ? null : ctry,
      p_region: kind === 'region' ? reg : null,
      p_group: groupId ?? null,
      p_friends: !groupId && scope === 'friends',
    }).then(({ data, error }) => {
      if (error) { setErr(error.code === 'PGRST202' ? 'Leaderboards switch on with the next update.' : "Couldn't load the leaderboard."); setRows([]); }
      else setRows((data ?? []) as Row[]);
    }, () => { setErr("Couldn't load the leaderboard."); setRows([]); });
  }, [uid, kind, ctry, reg, scope, groupId]);

  if (!uid) return null;
  const join = async () => {
    const { error } = await supabase.from('profiles').update({ on_leaderboards: true }).eq('id', uid);
    if (error) setErr("Couldn't add you. Try again."); else { await reload(); setScope('all'); }
  };
  const what = kind === 'countries' ? 'Most countries played' : kind === 'region' ? `Most of ${reg ?? 'a county'}'s top courses` : `Most of ${ctry}'s top 100`;
  const top = (rows ?? []).filter(r => r.place <= 10), me = (rows ?? []).find(r => r.user_id === uid && r.place > 10);

  return (
    <View style={{ gap: 12 }}>
      {!groupId ? <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Friends" on={scope === 'friends'} onPress={() => setScope('friends')} />
        <Chip label="Everyone" on={scope === 'all'} onPress={() => setScope('all')} />
      </View> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label="Country top 100" on={kind === 'top'} onPress={() => setKind('top')} />
        <Chip label="By county" on={kind === 'region'} onPress={() => setKind('region')} />
        <Chip label="Most countries" on={kind === 'countries'} onPress={() => setKind('countries')} />
      </View>
      {kind !== 'countries' ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {countries.slice(0, 40).map(k => <Chip key={k} label={k} on={k === ctry} onPress={() => { setCountry(k); setRegion(null); }} />)}
      </ScrollView> : null}
      {kind === 'region' ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {regions.map(k => <Chip key={k} label={k.replace(/^County /, 'Co. ')} on={k === reg} onPress={() => setRegion(k)} />)}
      </ScrollView> : null}
      {scope === 'all' && !groupId && !profile?.on_leaderboards ? <Card style={{ gap: 8, padding: 16 }}>
        <Body size={15}>You're not on the public leaderboards. Only golfers who choose to appear are listed here.</Body>
        <Button title="Put me on the leaderboards" onPress={join} style={{ alignSelf: 'flex-start' }} />
      </Card> : null}
      <Card style={{ gap: 2 }}>
        <Serif size={21}>{what}</Serif>
        <Body muted size={13} style={{ marginBottom: 6 }}>
          {groupId ? 'Members of this group' : scope === 'friends' ? 'You and your friends' : 'Golfers on the public leaderboards'}
          {kind !== 'countries' && rows?.[0]?.total ? ` · out of ${rows[0].total} ranked course${rows[0].total === 1 ? '' : 's'}` : ''}
        </Body>
        {rows === null ? <Body muted>Loading…</Body> : !top.length ? <Body muted style={{ paddingVertical: 8 }}>{err || (kind === 'countries' ? 'Nobody here has pinned a course yet.' : `Nobody here has played a ranked course in ${kind === 'region' ? reg : ctry} yet.`)}</Body> : null}
        {[...top, ...(me ? [me] : [])].map(r => (
          <Pressable key={r.user_id} onPress={() => router.push(`/golfer/${r.username}`)} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1, backgroundColor: r.user_id === uid ? c.good : 'transparent', borderRadius: r.user_id === uid ? 10 : 0, paddingHorizontal: r.user_id === uid ? 6 : 0 })}>
            <Body style={{ fontFamily: serif, fontSize: 22, width: 30, textAlign: 'center', color: c.mut }}>{r.place}</Body>
            <Avatar who={r} size={34} />
            <Body style={{ flex: 1, fontFamily: serif, fontSize: 17 }} numberOfLines={1}>{nameOf(r)}{r.user_id === uid ? ' (you)' : ''}</Body>
            <Body size={15} style={{ fontWeight: '600' }}>{kind === 'countries' ? plural(r.played, 'country') : r.total ? `${r.played} of ${r.total}` : r.played}</Body>
          </Pressable>
        ))}
      </Card>
    </View>
  );
}
