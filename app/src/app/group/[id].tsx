import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Share, View } from 'react-native';
import { NotPlayed, TripsAndPolls } from '../../components/grouptrips';
import { CourseRow } from '../../components/rows';
import { SkeletonRows } from '../../components/skeleton';
import { Body, Button, Card, Chip, Serif, Title } from '../../components/ui';
import { joinPublic, showCode, type Group, type GroupRow } from '../../lib/groups';
import { useStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { bandColor, serif, useColors } from '../../lib/theme';
import { f1, nameOf, plural, TYPES, type PinScore, type Profile } from '../../lib/types';
import { Avatar } from '../../components/avatar';
import { Leaderboards } from '../../components/leaderboards';

const SITE = 'https://pinned-opal-three.vercel.app';

export default function GroupPage() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, course } = useStore();
  const uid = session?.user.id;
  const [g, setG] = useState<Group | null | undefined>(undefined);
  const [members, setMembers] = useState<(Profile & { role: string })[]>([]);
  const [rows, setRows] = useState<GroupRow[] | null>(null);
  const [pins, setPins] = useState<PinScore[]>([]);
  const [code, setCode] = useState<string | null>(null);
  const [view, setView] = useState<'ranking' | 'unplayed' | 'trips' | 'members' | 'boards'>('ranking');
  const [type, setType] = useState('All');
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.from('groups').select('id,name,description,is_private,created_by,created_at').eq('id', id).maybeSingle();
    setG((data as Group) ?? null);
    if (!data) return;
    const { data: mem } = await supabase.from('group_members').select('user_id,role').eq('group_id', id);
    const ids = (mem ?? []).map(m => m.user_id as string);
    const [{ data: ps }, { data: r }, { data: sc }, cd] = await Promise.all([
      ids.length ? supabase.from('profiles').select('id,username,display_name,avatar_path').in('id', ids) : Promise.resolve({ data: [] }),
      supabase.rpc('group_ranking', { p_group: id }),
      ids.length ? supabase.from('pin_scores').select('*').in('user_id', ids) : Promise.resolve({ data: [] }),
      uid ? supabase.rpc('group_code', { p_group: id }) : Promise.resolve({ data: null }),
    ]);
    const role = new Map((mem ?? []).map(m => [m.user_id, m.role]));
    setMembers(((ps ?? []) as Profile[]).map(p => ({ ...p, role: role.get(p.id) ?? 'member' })).sort((a, b) => (a.role === 'owner' ? -1 : b.role === 'owner' ? 1 : nameOf(a).localeCompare(nameOf(b)))));
    setRows(((r ?? []) as GroupRow[]).sort((a, b) => a.group_rank - b.group_rank));
    setPins((sc ?? []) as PinScore[]);
    setCode((cd as { data: string | null }).data ?? null);
  }, [id, uid]);
  useEffect(() => { load(); }, [load]);

  const isMember = !!uid && members.some(m => m.id === uid);
  const isOwner = !!uid && g?.created_by === uid;
  const byCourse = useMemo(() => {
    const m = new Map<string, PinScore[]>();
    pins.forEach(p => { if (!m.has(p.course_id)) m.set(p.course_id, []); m.get(p.course_id)!.push(p); });
    return m;
  }, [pins]);
  const countBy = useMemo(() => { const m = new Map<string, number>(); pins.forEach(p => m.set(p.user_id, (m.get(p.user_id) ?? 0) + 1)); return m; }, [pins]);

  if (g === undefined) return <View style={{ padding: 24 }}><SkeletonRows n={5} /></View>;
  if (!g) return <View style={{ padding: 24 }}><Body muted>This group is private or no longer exists. Ask a member for its code.</Body></View>;

  const invite = async () => {
    const link = `${Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : SITE}/join/${code}`;
    const message = `Join ${g.name} on pinned and see our society's own course ranking. Code ${showCode(code)}: ${link}`;
    try {
      if (Platform.OS === 'web') {
        const nav: any = navigator;
        if (nav?.share) await nav.share({ title: g.name, text: message, url: link });
        else { await nav?.clipboard?.writeText(message); setMsg('Invite copied. Paste it into your society chat.'); }
      } else await Share.share({ message });
    } catch { /* closed */ }
  };
  // Only the organiser (who started the group) can delete it, and is asked to confirm first.
  const leave = async () => {
    if (isOwner) {
      const del = async () => {
        const { error } = await supabase.from('groups').delete().eq('id', id).eq('created_by', uid!);
        if (error) return setMsg("Couldn't delete the group. Try again.");
        router.back();
      };
      const warn = `This removes ${g.name}, its ranking, trips and polls for every member. It can't be undone.`;
      if (Platform.OS === 'web') { if (window.confirm(`Delete this group?\n\n${warn}`)) del(); return; }
      return Alert.alert('Delete this group?', warn, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete group', style: 'destructive', onPress: del }]);
    }
    await supabase.from('group_members').delete().eq('group_id', id).eq('user_id', uid!);
    load();
  };
  const types = [...TYPES, 'Other'].filter(t => (rows ?? []).some(r => course(r.course_id).type === t));
  const shown = (rows ?? []).filter(r => type === 'All' || course(r.course_id).type === type);
  const who = new Map(members.map(m => [m.id, m]));

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: '' }} />
      <View style={{ gap: 4 }}>
        <Title size={36}>{g.name}</Title>
        <Body muted>{plural(members.length, 'member')} · {g.is_private ? 'private' : 'public'}</Body>
        {g.description ? <Body style={{ marginTop: 4 }}>{g.description}</Body> : null}
      </View>
      {isMember ? (
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          {code ? <Button title={`Invite · code ${showCode(code)}`} onPress={invite} /> : null}
          <Button kind="ghost" title={isOwner ? 'Delete group' : 'Leave group'} onPress={leave} />
        </View>
      ) : uid && !g.is_private ? <Button title="Join this group" onPress={async () => { await joinPublic(g.id); load(); }} />
        : !uid ? <Button title="Sign in to join" onPress={() => router.push('/auth')} /> : null}
      {msg ? <Body muted size={14}>{msg}</Body> : null}

      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label="Group ranking" on={view === 'ranking'} onPress={() => setView('ranking')} />
        <Chip label="Not played yet" on={view === 'unplayed'} onPress={() => setView('unplayed')} />
        <Chip label="Trips & polls" on={view === 'trips'} onPress={() => setView('trips')} />
        <Chip label="Leaderboards" on={view === 'boards'} onPress={() => setView('boards')} />
        <Chip label={`Members · ${members.length}`} on={view === 'members'} onPress={() => setView('members')} />
      </View>

      {view === 'ranking' ? (
        <Card style={{ gap: 4 }}>
          <Serif size={22}>{type === 'All' ? `${g.name}'s ranking` : `${type} courses`}</Serif>
          <Body muted size={14}>Every member's pins combined, weighted so one rave can't top the list.</Body>
          {types.length > 1 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 10 }}>
            {['All', ...types].map(t => <Chip key={t} label={t} on={t === type} onPress={() => setType(t)} />)}
          </View> : null}
          {rows === null ? <SkeletonRows n={5} /> : shown.length ? shown.map((r, i) => {
            const played = byCourse.get(r.course_id) ?? [];
            return (
              <View key={r.course_id}>
                <CourseRow pos={i + 1} co={course(r.course_id)} note={`${r.golfers} of ${r.members} played`}
                  right={<Pressable onPress={() => setOpen(open === r.course_id ? null : r.course_id)} accessibilityRole="button" accessibilityLabel="Who played it" hitSlop={8} style={{ alignItems: 'flex-end' }}>
                    <Body style={{ fontFamily: serif, fontSize: 24 }}>{f1(r.score)}</Body>
                    <Body muted size={12}>{open === r.course_id ? 'hide' : 'who?'}</Body>
                  </Pressable>} />
                {open === r.course_id ? played.sort((a, b) => b.score - a.score).map(p => (
                  <Pressable key={p.user_id} onPress={() => router.push(`/golfer/${who.get(p.user_id)?.username}`)} style={{ flexDirection: 'row', gap: 10, paddingVertical: 6, paddingLeft: 46, alignItems: 'center' }}>
                    <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: bandColor(c, p.band) }} />
                    <Body size={15} style={{ flex: 1 }}>{nameOf(who.get(p.user_id))}</Body>
                    <Body muted size={14}>their #{p.rank} · {f1(p.score)}</Body>
                  </Pressable>
                )) : null}
              </View>
            );
          }) : <Body muted style={{ paddingVertical: 12 }}>No courses yet. As members pin the courses they've played, the group's ranking builds here.</Body>}
        </Card>
      ) : view === 'unplayed' ? <NotPlayed pins={pins} members={members.length} />
        : view === 'boards' ? (isMember ? <Leaderboards groupId={id} /> : <Body muted>Join the group to see its leaderboards.</Body>)
        : view === 'trips' ? <TripsAndPolls groupId={id} pins={pins} members={members.length} uid={uid} isMember={isMember} /> : (
        <Card style={{ gap: 2 }}>
          {members.map(m => (
            <Pressable key={m.id} onPress={() => router.push(`/golfer/${m.username}`)} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
              <Avatar who={m} size={38} />
              <View style={{ flex: 1 }}>
                <Serif size={18}>{nameOf(m)}{m.id === uid ? ' (you)' : ''}</Serif>
                <Body muted size={13}>@{m.username}{m.role === 'owner' ? ' · organiser' : ''}</Body>
              </View>
              <Body muted size={14}>{plural(countBy.get(m.id) ?? 0, 'course')} ›</Body>
            </Pressable>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}
