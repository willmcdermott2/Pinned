import { Stars } from './stars';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { tap } from '../lib/feel';
import { supabase } from '../lib/supabase';
import { serif, serifItalic, useColors } from '../lib/theme';
import { Body, Button, Chip } from './ui';
import { Avatar } from './avatar';

type Review = { user_id: string; body: string; is_public: boolean; updated_at: string; likes: number; comments: number; liked: boolean; featured: string | null };
type Comment = { id: string; parent_id: string | null; user_id: string | null; body: string | null; alias?: string | null; hidden: boolean; created_at: string; likes: number; liked: boolean; mine: boolean };
type Who = Record<string, { name: string; username: string; avatar_path: string | null; display_name: string | null }>;

export const ago = (iso: string) => {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};
// Most engaged first: replies count double a like, and newer wins a tie.
const engagement = (likes: number, replies: number) => likes + 2 * replies;

async function names(ids: string[], into: Who): Promise<Who> {
  const need = [...new Set(ids)].filter(i => !into[i]);
  if (!need.length) return into;
  const { data } = await supabase.from('profiles').select('id,username,display_name,avatar_path').in('id', need);
  const out = { ...into };
  for (const p of data ?? []) out[p.id] = { name: p.display_name || `@${p.username}`, username: p.username, avatar_path: p.avatar_path ?? null, display_name: p.display_name };
  return out;
}

/** A course's reviews: featured first, then Top (most engaged) or Newest, each with likes and a comment thread. */
export function CourseReviews({ courseId, uid, open: openParam, refreshKey }: { courseId: string; uid?: string; open?: string; refreshKey?: unknown }) {
  const c = useColors();
  const [list, setList] = useState<Review[]>([]);
  const [who, setWho] = useState<Who>({});
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const [anon, setAnon] = useState(false);
  const [open, setOpen] = useState<string | null>(openParam ?? null);
  const load = useCallback(async () => {
    let rows: Review[];
    const r = await supabase.rpc('course_reviews', { p_course: courseId });
    if (!r.error) rows = (r.data ?? []) as Review[];
    else {  // before the comments step has been run
      const { data } = await supabase.from('reviews').select('user_id,body,is_public,updated_at').eq('course_id', courseId).order('updated_at', { ascending: false }).limit(50);
      rows = ((data ?? []) as any[]).map(x => ({ ...x, likes: 0, comments: 0, liked: false, featured: null }));
    }
    setList(rows);
    setWho(w => { names(rows.map(x => x.user_id), w).then(setWho); return w; });
  }, [courseId]);
  useEffect(() => { load(); }, [load, refreshKey]);

  const sorted = useMemo(() => [...list].sort((a, b) =>
    (b.featured ? 1 : 0) - (a.featured ? 1 : 0)
    || (sort === 'top' ? engagement(b.likes, b.comments) - engagement(a.likes, a.comments) : 0)
    || b.updated_at.localeCompare(a.updated_at)), [list, sort]);

  const like = async (r: Review) => {
    if (!uid) return router.push('/auth');
    tap();
    setList(l => l.map(x => x.user_id === r.user_id ? { ...x, liked: !x.liked, likes: x.likes + (x.liked ? -1 : 1) } : x));
    const q = r.liked
      ? supabase.from('review_likes').delete().eq('review_user', r.user_id).eq('course_id', courseId).eq('user_id', uid)
      : supabase.from('review_likes').insert({ review_user: r.user_id, course_id: courseId });
    const { error } = await q;
    if (error) load();
  };

  if (!list.length) return <Body muted>No reviews yet.</Body>;
  return (
    <View>
      {list.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
          <Chip label="Top" on={sort === 'top'} onPress={() => setSort('top')} />
          <Chip label="Newest" on={sort === 'new'} onPress={() => setSort('new')} />
        </View>
      ) : null}
      {sorted.map(r => (
        <View key={r.user_id} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingVertical: 12, gap: 6 }}>
          {r.featured ? <Body size={12} style={{ alignSelf: 'flex-start', letterSpacing: 0.6, textTransform: 'uppercase', color: c.mut, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>{r.featured}</Body> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Avatar who={who[r.user_id]} size={28} />
            <Body style={{ fontWeight: '700', flex: 1 }} onPress={who[r.user_id] && r.user_id !== uid ? () => router.push(`/golfer/${who[r.user_id].username}`) : undefined}>
              {r.user_id === uid ? 'You' : who[r.user_id]?.name ?? 'A golfer'}<Stars userId={r.user_id} />{r.is_public ? '' : ' · only you'}
            </Body>
          </View>
          <Body style={{ fontFamily: serif, fontSize: 17 }}>{r.body}</Body>
          <View style={{ flexDirection: 'row', gap: 18, alignItems: 'center' }}>
            <Action label={`${r.liked ? '♥' : '♡'} ${r.likes || ''}`.trim()} on={r.liked} onPress={() => like(r)} a11y={r.liked ? 'Unlike review' : 'Like review'} />
            {r.is_public ? <Action label={open === r.user_id ? 'Hide comments' : r.comments ? `${r.comments} comment${r.comments === 1 ? '' : 's'}` : 'Comment'} onPress={() => setOpen(o => o === r.user_id ? null : r.user_id)} /> : null}
          </View>
          {open === r.user_id ? <Thread courseId={courseId} reviewUser={r.user_id} uid={uid} onChange={load} /> : null}
        </View>
      ))}
    </View>
  );
}

function Action({ label, onPress, on, a11y }: { label: string; onPress: () => void; on?: boolean; a11y?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y ?? label} hitSlop={8}>
      <Body size={14} style={{ color: on ? c.ink : c.mut, fontWeight: on ? '700' : '400' }}>{label}</Body>
    </Pressable>
  );
}

/** Comments under one review: top-level ones by engagement, replies in order beneath. */
export function Thread({ courseId, reviewUser, uid, onChange }: { courseId: string; reviewUser: string; uid?: string; onChange?: () => void }) {
  const c = useColors();
  const [rows, setRows] = useState<Comment[] | null>(null);
  const [who, setWho] = useState<Who>({});
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);  // "report:id" / "delete:id", tapped once
  const [sort, setSort] = useState<'top' | 'new'>('top');
  const [anon, setAnon] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('review_thread', { p_review_user: reviewUser, p_course: courseId });
    if (error) { setRows([]); setErr("Comments aren't switched on yet."); return; }
    const list = (data ?? []) as Comment[];
    setRows(list);
    setWho(w => { names(list.map(x => x.user_id).filter((x): x is string => !!x), w).then(setWho); return w; });
  }, [courseId, reviewUser]);
  useEffect(() => { load(); }, [load]);

  const tops = useMemo(() => {
    const all = rows ?? [];
    const kids = (id: string) => all.filter(x => x.parent_id === id);
    return all.filter(x => !x.parent_id)
      .filter(x => x.body !== null || kids(x.id).length)  // removed with no replies: leave out
      .map(x => ({ x, replies: kids(x.id) }))
      .sort((a, b) => (sort === 'top' ? engagement(b.x.likes, b.replies.length) - engagement(a.x.likes, a.replies.length) : 0) || b.x.created_at.localeCompare(a.x.created_at));
  }, [rows, sort]);

  const post = async () => {
    if (!uid) return router.push('/auth');
    const body = text.trim();
    if (!body) return;
    setBusy(true); setErr('');
    const { error } = await supabase.rpc('add_comment', { p_review_user: reviewUser, p_course: courseId, p_body: body, p_parent: replyTo?.id ?? null, ...(anon ? { p_anonymous: true } : {}) });
    setBusy(false);
    if (error) return setErr(error.message.includes('slow down') ? 'Too many comments in the last hour. Try again later.' : "Couldn't post that.");
    tap(); setText(''); setReplyTo(null); load(); onChange?.();
  };
  const like = async (m: Comment) => {
    if (!uid) return router.push('/auth');
    tap();
    setRows(l => (l ?? []).map(x => x.id === m.id ? { ...x, liked: !x.liked, likes: x.likes + (x.liked ? -1 : 1) } : x));
    const { error } = m.liked
      ? await supabase.from('comment_likes').delete().eq('comment_id', m.id).eq('user_id', uid)
      : await supabase.from('comment_likes').insert({ comment_id: m.id });
    if (error) load();
  };
  const twice = (key: string, act: () => PromiseLike<unknown>) => async () => {
    if (confirm !== key) return setConfirm(key);
    setConfirm(null); await act(); load(); onChange?.();
  };

  const one = (m: Comment, reply: boolean) => {
    const name = m.alias ? (m.mine ? `${m.alias} (you)` : m.alias) : m.mine ? 'You' : (m.user_id && who[m.user_id]?.name) || 'A golfer';
    return (
      <View key={m.id} style={{ marginLeft: reply ? 18 : 0, paddingLeft: reply ? 10 : 0, borderLeftWidth: reply ? 2 : 0, borderLeftColor: c.line, paddingVertical: 6, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Avatar who={m.alias ? { display_name: m.alias, username: m.alias } : m.user_id ? who[m.user_id] : undefined} size={22} />
          <Body size={14} style={{ flex: 1 }}><Body size={14} style={{ fontWeight: '700' }}>{name}</Body>{!m.alias ? <Stars userId={m.user_id} size={12} /> : null}<Body size={13} muted>  {ago(m.created_at)}{m.hidden && m.body ? ' · hidden' : ''}</Body></Body>
        </View>
        {m.body === null
          ? <Body muted size={15} style={{ fontFamily: serifItalic }}>Comment removed</Body>
          : <Body size={15}>{m.body}</Body>}
        {m.body !== null ? (
          <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
            <Action label={`${m.liked ? '♥' : '♡'} ${m.likes || ''}`.trim()} on={m.liked} onPress={() => like(m)} a11y={m.liked ? 'Unlike comment' : 'Like comment'} />
            {uid ? <Action label="Reply" onPress={() => { setReplyTo(m); setText(''); }} /> : null}
            {m.mine ? <Action label={confirm === 'delete:' + m.id ? 'Tap to delete' : 'Delete'} onPress={twice('delete:' + m.id, () => supabase.from('review_comments').delete().eq('id', m.id))} />
              : uid === reviewUser ? <Action label={m.hidden ? 'Unhide' : confirm === 'hide:' + m.id ? 'Tap to hide' : 'Hide'} onPress={m.hidden ? () => { supabase.rpc('hide_comment', { p_comment: m.id, p_hidden: false }).then(load); } : twice('hide:' + m.id, () => supabase.rpc('hide_comment', { p_comment: m.id }))} />
              : uid ? <Action label={confirm === 'report:' + m.id ? 'Tap to report' : 'Report'} onPress={twice('report:' + m.id, () => supabase.rpc('report_comment', { p_comment: m.id }))} /> : null}
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <View style={{ gap: 4, marginTop: 4 }}>
      {rows === null ? <Body muted size={14}>Loading comments…</Body> : null}
      {tops.length > 1 ? (
        <View style={{ flexDirection: 'row', gap: 14 }}>
          <Action label="Top" on={sort === 'top'} onPress={() => setSort('top')} />
          <Action label="Newest" on={sort === 'new'} onPress={() => setSort('new')} />
        </View>
      ) : null}
      {tops.map(({ x, replies }) => <View key={x.id}>{one(x, false)}{replies.map(r => one(r, true))}</View>)}
      {uid ? (
        <View style={{ gap: 6, marginTop: 4 }}>
          {replyTo ? <Body size={13} muted>Replying to {replyTo.mine ? 'yourself' : replyTo.alias ?? ((replyTo.user_id && who[replyTo.user_id]?.name) || 'a golfer')} · <Body size={13} style={{ textDecorationLine: 'underline' }} onPress={() => setReplyTo(null)}>cancel</Body></Body> : null}
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <TextInput value={text} onChangeText={setText} placeholder={replyTo ? 'Write a reply' : 'Add a comment'} placeholderTextColor={c.mut} multiline maxLength={1000}
              submitBehavior="blurAndSubmit" returnKeyType="send" onSubmitEditing={post}
              style={{ flex: 1, borderWidth: 1, borderColor: c.line, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, fontSize: 15, color: c.ink, backgroundColor: c.card, maxHeight: 120 }} />
            <Button title="Post" onPress={post} busy={busy} disabled={!text.trim()} style={{ paddingVertical: 10, minHeight: 0 }} />
          </View>
          <Pressable onPress={() => setAnon(!anon)} accessibilityRole="switch" accessibilityState={{ checked: anon }} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' }}>
            <View style={{ width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: anon ? c.ink : c.mut, backgroundColor: anon ? c.ink : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {anon ? <Body size={12} style={{ color: c.bg, lineHeight: 14 }}>✓</Body> : null}
            </View>
            <Body size={14} muted={!anon}>Post anonymously, under a golf name like "Fairway Heron"</Body>
          </Pressable>
        </View>
      ) : <Body muted size={14} onPress={() => router.push('/auth')}>Sign in to comment.</Body>}
      {err ? <Body muted size={14}>{err}</Body> : null}
    </View>
  );
}
