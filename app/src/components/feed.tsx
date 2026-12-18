import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { longDate } from '../lib/dates';
import { listPhotos, type Photo } from '../lib/photos';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { bandColor, serif, serifItalic, useColors } from '../lib/theme';
import { f1, nameOf, type Profile } from '../lib/types';
import { Avatar } from './avatar';
import { Body, Card, Serif } from './ui';

// A round a friend played (with how they rated the course and their review), or a photo they added.
// Ordered by the day of the round, not the day it was posted.
type Item =
  | { key: string; day: string; at: string; kind: 'round'; who: Profile; courseId: string; band?: string; score?: number; review?: string; again: boolean; precision?: string }
  | { key: string; day: string; at: string; kind: 'photo'; who: Profile; courseId: string; photo: Photo };

async function loadFeed(friendIds: string[], who: (id: string) => Profile | undefined, limit: number): Promise<Item[]> {
  const [rounds, photos] = await Promise.all([
    supabase.from('rounds').select('*').in('user_id', friendIds).order('played_on', { ascending: false }).limit(limit),
    listPhotos({ userIds: friendIds, limit: Math.min(20, limit) }).catch(() => [] as Photo[]),
  ]);
  type R = { id: string; user_id: string; course_id: string; played_on: string; created_at: string; played_precision?: string };
  let rs = (rounds.error ? [] : rounds.data ?? []) as R[];
  // Before rounds were switched on: fall back to dated pins.
  if (rounds.error) {
    const { data } = await supabase.from('pins').select('user_id,course_id,played_on,created_at').in('user_id', friendIds).not('played_on', 'is', null).order('played_on', { ascending: false }).limit(limit);
    rs = ((data ?? []) as any[]).map(p => ({ id: `${p.user_id}:${p.course_id}`, ...p }));
  }
  const cos = [...new Set(rs.map(r => r.course_id))];
  const [scores, reviews] = cos.length ? await Promise.all([
    supabase.from('pin_scores').select('user_id,course_id,band,score').in('user_id', friendIds).in('course_id', cos),
    supabase.from('reviews').select('user_id,course_id,body').in('user_id', friendIds).in('course_id', cos).eq('is_public', true),
  ]) : [{ data: [] }, { data: [] }];
  const sc = new Map(((scores.data ?? []) as any[]).map(s => [`${s.user_id}:${s.course_id}`, s]));
  const rv = new Map(((reviews.data ?? []) as any[]).map(s => [`${s.user_id}:${s.course_id}`, s.body as string]));
  // Which round of that course it was for them, so a second visit can say so.
  const firstDay = new Map<string, string>();
  for (const r of rs) { const k = `${r.user_id}:${r.course_id}`; if (!firstDay.has(k) || r.played_on < firstDay.get(k)!) firstDay.set(k, r.played_on); }
  const items: Item[] = [
    ...rs.map(r => {
      const k = `${r.user_id}:${r.course_id}`, s = sc.get(k);
      return { key: `r:${r.id}`, day: r.played_on, at: r.created_at, kind: 'round' as const, who: who(r.user_id)!, courseId: r.course_id, band: s?.band, score: s ? Number(s.score) : undefined, review: rv.get(k), again: firstDay.get(k)! < r.played_on, precision: r.played_precision };
    }),
    ...photos.map(p => ({ key: `ph:${p.id}`, day: p.created_at.slice(0, 10), at: p.created_at, kind: 'photo' as const, who: who(p.user_id)!, courseId: p.course_id, photo: p })),
  ];
  return items.filter(i => i.who).sort((a, b) => b.day.localeCompare(a.day) || b.at.localeCompare(a.at));
}

/** Your friends' rounds and photos, most recent round first. `full` is the Friends feed page. */
export function FriendsFeed({ full }: { full?: boolean } = {}) {
  const c = useColors();
  const { social, course } = useStore();
  const [items, setItems] = useState<Item[] | null>(null);
  const key = social.friends.map(f => f.id).join(',');

  useFocusEffect(useCallback(() => {
    if (!key) return setItems([]);
    loadFeed(key.split(','), id => social.friends.find(f => f.id === id), full ? 80 : 20).then(setItems, () => setItems([]));
  }, [key, social.friends, full]));

  if (!key) return (
    <Card style={{ gap: 6 }}>
      <Serif size={21}>Friends</Serif>
      <Body muted size={15}>Add the people you play with to see their rounds, photos and reviews here.</Body>
      <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/friends')}>Find friends</Body>
    </Card>
  );
  if (!items?.length) return full ? <Card><Body muted>No rounds from your friends yet.</Body></Card> : null;
  const shown = items.slice(0, full ? 80 : 4);

  return (
    <Card style={{ gap: 2 }}>
      {full ? null : <Serif size={21} style={{ marginBottom: 6 }}>From your friends</Serif>}
      {shown.map(i => {
        const co = course(i.courseId);
        const name = nameOf(i.who);
        return (
          <Pressable key={i.key} onPress={() => router.push(i.kind === 'round' && i.review ? `/course/${i.courseId}?review=${i.who.id}` : `/course/${i.courseId}`)} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'flex-start', paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
            {i.kind === 'photo' && i.photo.url
              ? <Image source={{ uri: i.photo.url }} style={{ width: 54, height: 54, borderRadius: 12, backgroundColor: c.soft }} />
              : <View style={{ width: 54, alignItems: 'center' }}><Avatar who={i.who} size={42} />
                  {i.kind === 'round' && i.band ? <View style={{ position: 'absolute', right: 3, top: 30, width: 13, height: 13, borderRadius: 7, borderWidth: 2, borderColor: c.card, backgroundColor: bandColor(c, i.band as any) }} /> : null}
                </View>}
            <View style={{ flex: 1, gap: 2 }}>
              <Body size={15}>
                <Body size={15} style={{ fontWeight: '600' }}>{name}</Body>
                {i.kind === 'round' ? ` ${i.again ? 'went back to' : 'played'} ${co.name}` : ` added a photo of ${co.name}`}
              </Body>
              <Body muted size={13} style={{ fontFamily: serifItalic }}>{longDate(i.day, i.kind === 'round' ? i.precision : null)}{i.kind === 'round' && i.score != null ? `  ·  scored it ${f1(i.score)}` : ''}</Body>
              {i.kind === 'round' && i.review ? <Body muted size={14} style={{ fontFamily: serif }}>“{i.review.length > 140 ? i.review.slice(0, 137) + '…' : i.review}”</Body> : null}
              {i.kind === 'photo' && i.photo.caption ? <Body muted size={14}>{i.photo.caption}</Body> : null}
            </View>
          </Pressable>
        );
      })}
      {!full && items.length > 4 ? <Body size={15} style={{ textDecorationLine: 'underline', paddingTop: 8 }} onPress={() => router.push('/feed')}>See the full feed</Body> : null}
    </Card>
  );
}
