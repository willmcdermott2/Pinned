import { Stars, starTitle, useStarLevel } from '../../components/stars';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { CourseRow } from '../../components/rows';
import { TravelStats } from '../../components/travel';
import { Body, Button, Card, Chip, Score, Serif, Title } from '../../components/ui';
import { addFriend, removeFriend } from '../../lib/social';
import { useStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { useColors } from '../../lib/theme';
import { f1, nameOf, plural, TYPES, type PinScore, type Profile } from '../../lib/types';
import { Avatar } from '../../components/avatar';

export default function Golfer() {
  const c = useColors();
  const { username } = useLocalSearchParams<{ username: string }>();
  const { session, course, mine, social, reloadSocial } = useStore();
  const uid = session?.user.id;
  const [p, setP] = useState<Profile | null | undefined>(undefined);
  const [pins, setPins] = useState<PinScore[]>([]);
  const [bucket, setBucket] = useState<string[]>([]);
  const [type, setType] = useState('All');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const stars = useStarLevel(p?.id);

  const load = useCallback(async () => {
    const { data } = await supabase.from('profiles').select('*').eq('username', String(username).toLowerCase()).maybeSingle();
    setP((data as Profile) ?? null);
    if (!data) return;
    const [ps, bl] = await Promise.all([
      supabase.from('pin_scores').select('*').eq('user_id', data.id).order('rank'),
      uid ? supabase.from('bucket_list').select('course_id').eq('user_id', data.id).order('added_at', { ascending: false }) : Promise.resolve({ data: [] as { course_id: string }[] }),
    ]);
    setPins((ps.data ?? []) as PinScore[]);
    setBucket(((bl.data ?? []) as { course_id: string }[]).map(r => r.course_id));
  }, [username, uid]);
  useEffect(() => { load(); }, [load]);

  if (p === undefined) return <View style={{ padding: 24 }}><Body muted>Loading…</Body></View>;
  if (!p) return <View style={{ padding: 24 }}><Body muted>There's no golfer called @{username}.</Body></View>;

  const me = p.id === uid;
  const starLevel = stars;
  const st = social.status(p.id);
  const myScore = new Map(mine.map(r => [r.course_id, r]));
  const common = pins.filter(r => myScore.has(r.course_id));
  const types = [...TYPES, 'Other'].filter(t => pins.some(r => course(r.course_id).type === t));
  const rows = type === 'All' ? pins : pins.filter(r => course(r.course_id).type === type);
  const home = p.home_course ? course(p.home_course) : null;

  const friendAction = async () => {
    if (!uid) return router.push('/auth');
    setBusy(true); setMsg('');
    try {
      if (st === 'friend' || st === 'outgoing') await removeFriend(uid, p.id);
      else { const r = await addFriend(p.id); setMsg(r === 'accepted' ? `You and ${nameOf(p)} are now friends.` : 'Friend request sent.'); }
      await reloadSocial(); await load();
    } catch (e: any) { setMsg(e?.message ?? 'Something went wrong.'); }
    finally { setBusy(false); }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ gap: 4 }}>
        <Avatar who={p} size={76} />
        <Title size={38}>{nameOf(p)}<Stars userId={p.id} size={24} /></Title>
        {starLevel ? <Body muted size={14}>{starTitle(starLevel)}</Body> : null}
        <Body muted>{[p.display_name ? `@${p.username}` : null, home ? `Home club ${home.name}` : null].filter(Boolean).join(' · ')}</Body>
        {p.bio ? <Body style={{ marginTop: 6 }}>{p.bio}</Body> : null}
      </View>
      {me ? <Button kind="ghost" title="Edit my profile" onPress={() => router.push('/profile')} /> : (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <Button busy={busy} kind={st === 'friend' || st === 'outgoing' ? 'ghost' : 'primary'} onPress={friendAction}
            title={st === 'friend' ? 'Remove friend' : st === 'outgoing' ? 'Cancel request' : st === 'incoming' ? 'Accept friend request' : 'Add friend'} />
          {msg ? <Body muted size={14}>{msg}</Body> : null}
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1, padding: 14 }}><Title size={30}>{pins.length}</Title><Body muted size={13}>courses pinned</Body></Card>
        {!me && uid ? <Card style={{ flex: 1, padding: 14 }}><Title size={30}>{common.length}</Title><Body muted size={13}>played by you both</Body></Card> : null}
        <Card style={{ flex: 1, padding: 14 }}><Title size={30}>{types.length}</Title><Body muted size={13}>course types</Body></Card>
      </View>
      {!me && uid && pins.length ? <Button kind="ghost" title={`Compare top 10s with ${nameOf(p)}`} onPress={() => router.push(`/compare/${p.username}`)} /> : null}
      <TravelStats pins={pins} course={course} who={me ? 'You' : (p.display_name || '@' + p.username)} />
      <Card style={{ gap: 4 }}>
        <Serif size={24}>{type === 'All' ? `${me ? 'My' : `${nameOf(p)}'s`} ranking` : `${type} courses`}</Serif>
        {types.length > 1 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>
          {['All', ...types].map(t => <Chip key={t} label={t} on={t === type} onPress={() => setType(t)} />)}
        </View>}
        {rows.length ? rows.map((r, i) => {
          const m = myScore.get(r.course_id);
          return <CourseRow key={r.course_id} pos={i + 1} co={course(r.course_id)} note={!me && m ? `you: #${m.rank}, ${f1(m.score)}` : undefined} right={<Score value={r.score} band={r.band} />} />;
        }) : <Body muted style={{ paddingVertical: 12 }}>No courses pinned yet.</Body>}
      </Card>
      {bucket.length ? <Card style={{ gap: 4 }}>
        <Serif size={24}>Bucket list</Serif>
        <Body muted size={14}>{plural(bucket.length, 'course')} {me ? 'you want' : `${nameOf(p)} wants`} to play</Body>
        {bucket.map(id => <CourseRow key={id} co={course(id)} />)}
      </Card> : null}
    </ScrollView>
  );
}
