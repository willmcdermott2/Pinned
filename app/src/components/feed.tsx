import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { listPhotos, type Photo } from '../lib/photos';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { bandColor, serif, useColors } from '../lib/theme';
import { nameOf, type Profile } from '../lib/types';
import { Body, Card, Serif } from './ui';
import { Avatar } from './avatar';

type Item =
  | { key: string; at: string; kind: 'pin'; who: Profile; courseId: string; band: string }
  | { key: string; at: string; kind: 'photo'; who: Profile; courseId: string; photo: Photo }
  | { key: string; at: string; kind: 'review'; who: Profile; courseId: string; body: string };

const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

/** What your friends have been up to: pins, photos and reviews, newest first. */
export function FriendsFeed() {
  const c = useColors();
  const { social, course } = useStore();
  const [extra, setExtra] = useState<Item[]>([]);
  const [more, setMore] = useState(false);
  const ids = social.friends.map(f => f.id);
  const key = ids.join(',');

  useFocusEffect(useCallback(() => {
    if (!key) return setExtra([]);
    const friendIds = key.split(',');
    const who = (id: string) => social.friends.find(f => f.id === id)!;
    Promise.all([
      listPhotos({ userIds: friendIds, limit: 12 }).catch(() => [] as Photo[]),
      supabase.from('reviews').select('user_id,course_id,body,updated_at').in('user_id', friendIds).eq('is_public', true).order('updated_at', { ascending: false }).limit(12),
    ]).then(([photos, reviews]) => setExtra([
      ...photos.map(p => ({ key: `ph:${p.id}`, at: p.created_at, kind: 'photo' as const, who: who(p.user_id), courseId: p.course_id, photo: p })),
      ...((reviews.data ?? []) as { user_id: string; course_id: string; body: string; updated_at: string }[])
        .map(r => ({ key: `rv:${r.user_id}:${r.course_id}`, at: r.updated_at, kind: 'review' as const, who: who(r.user_id), courseId: r.course_id, body: r.body })),
    ]));
  }, [key, social.friends]));

  if (!ids.length) return (
    <Card style={{ gap: 6 }}>
      <Serif size={21}>Friends</Serif>
      <Body muted size={15}>Add the people you play with to see the courses they pin, their photos and reviews here.</Body>
      <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/friends')}>Find friends</Body>
    </Card>
  );

  const pins: Item[] = social.notices.filter(n => n.kind === 'pinned').map(n => ({ key: n.key, at: n.at, kind: 'pin' as const, who: n.who, courseId: n.courseId!, band: n.band! }));
  const items = [...pins, ...extra].filter(i => i.who).sort((a, b) => b.at.localeCompare(a.at));
  if (!items.length) return null;
  const shown = items.slice(0, more ? 20 : 5);

  return (
    <Card style={{ gap: 2 }}>
      <Serif size={21} style={{ marginBottom: 6 }}>From your friends</Serif>
      {shown.map(i => {
        const co = course(i.courseId);
        const name = nameOf(i.who);
        return (
          <Pressable key={i.key} onPress={() => router.push(i.kind === 'review' ? `/course/${i.courseId}?review=${i.who.id}` : `/course/${i.courseId}`)} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
            {i.kind === 'photo' && i.photo.url
              ? <Image source={{ uri: i.photo.url }} style={{ width: 54, height: 54, borderRadius: 12, backgroundColor: c.soft }} />
              : <View style={{ width: 54, alignItems: 'center' }}><Avatar who={i.who} size={40} /><View style={{ position: 'absolute', right: 4, bottom: -2, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: c.card, backgroundColor: i.kind === 'pin' ? bandColor(c, i.band) : c.gold }} /></View>}
            <View style={{ flex: 1, gap: 2 }}>
              <Body size={15}>
                <Body size={15} style={{ fontWeight: '600' }}>{name}</Body>
                {i.kind === 'pin' ? ` pinned ${co.name}` : i.kind === 'photo' ? ` added a photo of ${co.name}` : ` reviewed ${co.name}`}
              </Body>
              {i.kind === 'review' ? <Body muted size={14} style={{ fontFamily: serif }}>“{i.body.length > 120 ? i.body.slice(0, 117) + '…' : i.body}”</Body> : null}
              {i.kind === 'photo' && i.photo.caption ? <Body muted size={14}>{i.photo.caption}</Body> : null}
            </View>
            <Body muted size={12}>{ago(i.at)}</Body>
          </Pressable>
        );
      })}
      {items.length > 5 ? <Body size={15} style={{ textDecorationLine: 'underline', paddingTop: 8 }} onPress={() => setMore(!more)}>{more ? 'Show less' : 'Show more'}</Body> : null}
    </Card>
  );
}
