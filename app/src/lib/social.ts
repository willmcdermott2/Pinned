import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';
import type { Band, Profile } from './types';

export type Friendship = { requester: string; addressee: string; status: 'pending' | 'accepted'; created_at: string; responded_at?: string | null };
export type Notice = { key: string; at: string; kind: 'request' | 'accepted' | 'pinned' | 'comment' | 'reply' | 'tag'; tagId?: string; playedOn?: string | null; who: Profile; courseId?: string; band?: Band; reviewUser?: string; text?: string };
export type Social = {
  friends: Profile[];
  incoming: Profile[];
  outgoing: Profile[];
  notices: Notice[];
  tags: { id: string; who: Profile; courseId: string; playedOn: string | null; at: string }[];  // rounds friends tagged you in, still to rank
  status: (id: string) => 'friend' | 'incoming' | 'outgoing' | null;
};
export const emptySocial: Social = { friends: [], incoming: [], outgoing: [], notices: [], tags: [], status: () => null };

const PROFILE_COLS = 'id,username,display_name,avatar_path,bio,home_course,handicap,created_at';

export async function loadSocial(uid: string): Promise<Social> {
  const { data, error } = await supabase.from('friendships').select('*').or(`requester.eq.${uid},addressee.eq.${uid}`);
  if (error) throw error;
  const rows = (data ?? []) as Friendship[];
  const other = (f: Friendship) => (f.requester === uid ? f.addressee : f.requester);
  // Comments on my reviews and replies to my comments (empty until the comments step is run).
  const cm = await supabase.rpc('my_comment_notices');
  const comments = (cm.error ? [] : cm.data ?? []) as { id: string; review_user: string; course_id: string; user_id: string | null; body: string; created_at: string; kind: 'comment' | 'reply'; alias?: string | null }[];
  const tg = await supabase.from('pin_tags').select('id,tagger,course_id,played_on,created_at').eq('tagged', uid).eq('status', 'open').order('created_at', { ascending: false }).limit(20);
  const tagRows = (tg.error ? [] : tg.data ?? []) as { id: string; tagger: string; course_id: string; played_on: string | null; created_at: string }[];
  const ids = [...new Set([...rows.map(other), ...comments.map(x => x.user_id).filter((x): x is string => !!x), ...tagRows.map(t => t.tagger)])];
  const { data: ps } = ids.length ? await supabase.from('profiles').select(PROFILE_COLS).in('id', ids) : { data: [] };
  const people = new Map(((ps ?? []) as Profile[]).map(p => [p.id, p]));
  const who = (id: string) => people.get(id) ?? { id, username: 'golfer', display_name: null };
  const friendRows = rows.filter(f => f.status === 'accepted');
  const incomingRows = rows.filter(f => f.status === 'pending' && f.addressee === uid);
  const outgoingRows = rows.filter(f => f.status === 'pending' && f.requester === uid);
  const friendIds = friendRows.map(other);

  const since = new Date(Date.now() - 21 * 864e5).toISOString();
  const { data: pins } = friendIds.length
    ? await supabase.from('pins').select('user_id,course_id,band,updated_at').in('user_id', friendIds).gte('updated_at', since).order('updated_at', { ascending: false }).limit(30)
    : { data: [] };

  const notices: Notice[] = [
    ...incomingRows.map(f => ({ key: `r:${f.requester}`, at: f.created_at, kind: 'request' as const, who: who(f.requester) })),
    ...friendRows.filter(f => f.requester === uid && f.responded_at).map(f => ({ key: `a:${f.addressee}`, at: f.responded_at!, kind: 'accepted' as const, who: who(f.addressee) })),
    ...((pins ?? []) as { user_id: string; course_id: string; band: Band; updated_at: string }[]).map(p => ({
      key: `p:${p.user_id}:${p.course_id}:${p.updated_at}`, at: p.updated_at, kind: 'pinned' as const, who: who(p.user_id), courseId: p.course_id, band: p.band,
    })),
    ...tagRows.map(t => ({ key: `t:${t.id}`, at: t.created_at, kind: 'tag' as const, who: who(t.tagger), courseId: t.course_id, tagId: t.id, playedOn: t.played_on })),
    ...comments.map(x => ({ key: `c:${x.id}`, at: x.created_at, kind: x.kind, who: x.alias || !x.user_id ? { id: `anon:${x.id}`, username: x.alias ?? 'golfer', display_name: x.alias ?? 'A golfer' } : who(x.user_id), courseId: x.course_id, reviewUser: x.review_user, text: x.body })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);

  const st = new Map<string, 'friend' | 'incoming' | 'outgoing'>([
    ...friendRows.map(f => [other(f), 'friend'] as const),
    ...incomingRows.map(f => [f.requester, 'incoming'] as const),
    ...outgoingRows.map(f => [f.addressee, 'outgoing'] as const),
  ]);
  const byName = (a: Profile, b: Profile) => (a.display_name || a.username).localeCompare(b.display_name || b.username);
  return {
    friends: friendIds.map(who).sort(byName),
    incoming: incomingRows.map(f => who(f.requester)),
    outgoing: outgoingRows.map(f => who(f.addressee)),
    notices,
    tags: tagRows.map(t => ({ id: t.id, who: who(t.tagger), courseId: t.course_id, playedOn: t.played_on, at: t.created_at })),
    status: id => st.get(id) ?? null,
  };
}

export async function addFriend(id: string) {
  const { data, error } = await supabase.rpc('add_friend', { p_user: id });
  if (error) throw error;
  return data as 'pending' | 'accepted';
}
export async function removeFriend(uid: string, id: string) {
  const { error } = await supabase.from('friendships').delete().or(`and(requester.eq.${uid},addressee.eq.${id}),and(requester.eq.${id},addressee.eq.${uid})`);
  if (error) throw error;
}
export async function searchGolfers(q: string, uid?: string) {
  const t = q.trim().replace(/[%,()*\\]/g, '');
  if (t.length < 2) return [] as Profile[];
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLS).or(`username.ilike.%${t}%,display_name.ilike.%${t}%`).limit(20);
  if (error) throw error;
  return ((data ?? []) as Profile[]).filter(p => p.id !== uid);
}

const SEEN = 'pinned.noticesSeen';
export const getSeen = async () => (await AsyncStorage.getItem(SEEN)) ?? '';
export const setSeen = (at: string) => AsyncStorage.setItem(SEEN, at);
