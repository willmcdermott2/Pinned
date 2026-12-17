import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { PhotoGrid } from '../../components/photos';
import { Body, Button, Card, Pill, Serif, Title } from '../../components/ui';
import { deletePhoto, listPhotos, type Photo } from '../../lib/photos';
import { useStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { serif, useColors } from '../../lib/theme';
import { f1, plural, where } from '../../lib/types';

type Review = { user_id: string; body: string; is_public: boolean; updated_at: string };

export default function CourseScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { course, courses, ready, mine, world, session, reload, launched, bucket, toggleBucket, social } = useStore();
  const co = course(id);
  const uid = session?.user.id;
  const mr = mine.find(x => x.course_id === id);
  const wi = world.findIndex(x => x.course_id === id);
  const wr = wi >= 0 ? world[wi] : null;
  const [reviews, setReviews] = useState<Review[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [friendPins, setFriendPins] = useState<{ user_id: string; score: number; band: string; rank: number }[]>([]);
  const [bucketErr, setBucketErr] = useState('');
  const friendIds = social.friends.map(f => f.id).join(',');
  useEffect(() => {
    if (!friendIds) return setFriendPins([]);
    supabase.from('pin_scores').select('user_id,score,band,rank').eq('course_id', id).in('user_id', friendIds.split(','))
      .then(({ data }) => setFriendPins(((data ?? []) as any[]).sort((a, b) => b.score - a.score)));
  }, [id, friendIds]);
  const onBucket = bucket.includes(id);
  const loadPhotos = useCallback(() => { listPhotos({ courseId: id, limit: 40 }).then(setPhotos).catch(() => setPhotos([])); }, [id]);
  useFocusEffect(useCallback(() => { loadPhotos(); }, [loadPhotos]));

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('reviews').select('user_id,body,is_public,updated_at').eq('course_id', id).order('updated_at', { ascending: false }).limit(50);
      const list = (data ?? []) as Review[];
      setReviews(list);
      const ids = [...new Set(list.map(r => r.user_id))];
      if (ids.length) {
        const { data: ps } = await supabase.from('profiles').select('id,username,display_name').in('id', ids);
        setNames(Object.fromEntries((ps ?? []).map(p => [p.id, p.display_name || `@${p.username}`])));
      }
    })();
  }, [id, mine]);

  let book = '';
  if (co.booking_url?.startsWith('https://')) {
    try { const u = new URL(co.booking_url); u.searchParams.set('utm_source', 'pinned'); u.searchParams.set('utm_medium', 'referral'); book = u.href; } catch { book = ''; }
  }
  const openBooking = () => {
    supabase.from('booking_clicks').insert({ course_id: id, user_id: uid ?? null }).then(() => {});
    Linking.openURL(book);
  };
  const remove = async () => {
    const go = async () => {
      const { error } = await supabase.rpc('unpin_course', { p_course: id });
      if (error) return Platform.OS === 'web' ? undefined : Alert.alert('Could not remove', error.message);
      await reload();
    };
    if (Platform.OS === 'web') return go();
    Alert.alert('Remove from your list?', co.name, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: go }]);
  };

  if (!courses.has(id)) return <View style={{ padding: 24 }}><Body muted>{ready ? 'That course isn\'t in pinned yet.' : 'Loading…'}</Body></View>;

  return (
    <ScrollView contentContainerStyle={{ padding: 20, gap: 16, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: '' }} />
      <Title size={38}>{co.name}</Title>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><Pill label={co.type} /><Body muted>{where(co)}</Body></View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1, padding: 16 }}><Body style={{ fontFamily: serif, fontSize: 26 }}>{mr ? `#${mr.rank} · ${f1(mr.score)}` : 'Not pinned'}</Body><Body muted size={14}>your list</Body></Card>
        {launched && <Card style={{ flex: 1, padding: 16 }}><Body style={{ fontFamily: serif, fontSize: 26 }}>{wr ? `#${wi + 1} · ${f1(wr.score)}` : 'Unranked'}</Body><Body muted size={14}>Top 100{wr ? `, ${plural(wr.golfers, 'golfer')}` : ''}</Body></Card>}
      </View>
      {book ? <Button title="Book a tee time" onPress={openBooking} /> : <Body muted size={14}>Visitor booking for {co.name} isn't linked yet.</Body>}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {uid ? <>
          <Button title={mr ? 'Re-pin or edit review' : 'Pin it'} onPress={() => router.push({ pathname: '/pin', params: { course: id } })} />
          {mr && <Button kind="ghost" title="Remove from my list" onPress={remove} />}
          {!mr && <Button kind="ghost" title={onBucket ? 'On your bucket list ✓' : 'Add to bucket list'} onPress={() => { setBucketErr(''); toggleBucket(id).catch(() => setBucketErr("Bucket lists aren't switched on yet.")); }} />}
        </> : <Button title="Create an account to pin it" onPress={() => router.push('/auth?mode=signup')} />}
      </View>
      {bucketErr ? <Body muted size={14}>{bucketErr}</Body> : null}
      {friendPins.length ? <>
        <Serif size={22} style={{ marginTop: 10 }}>Friends who've played it</Serif>
        {friendPins.map(f => {
          const p = social.friends.find(x => x.id === f.user_id)!;
          return (
            <Pressable key={f.user_id} accessibilityRole="button" onPress={() => router.push(`/golfer/${p.username}`)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: c.line, paddingVertical: 10 }}>
              <Body style={{ flex: 1 }}>{p.display_name || '@' + p.username}</Body>
              <Body muted size={14}>their #{f.rank}</Body>
              <Body style={{ fontFamily: serif, fontSize: 20 }}>{f1(f.score)}</Body>
            </Pressable>
          );
        })}
      </> : null}
      <Serif size={22} style={{ marginTop: 10 }}>Reviews</Serif>
      {reviews.length ? reviews.map(r => (
        <View key={r.user_id} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingVertical: 12, gap: 4 }}>
          <Body style={{ fontWeight: '700' }}>{r.user_id === uid ? 'You' : names[r.user_id] ?? 'A golfer'}{r.is_public ? '' : ' · only you'}</Body>
          <Body style={{ fontFamily: serif, fontSize: 17 }}>{r.body}</Body>
        </View>
      )) : <Body muted>No reviews yet.</Body>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap' }}>
        <Serif size={22} style={{ flexGrow: 1 }}>Photos</Serif>
        <Button kind="ghost" title="Add a photo" onPress={() => router.push(uid ? { pathname: '/add-photo', params: { course: id } } : '/auth')} />
      </View>
      {photos.length ? <PhotoGrid photos={photos} showCourse={false} onDelete={p => deletePhoto(p).then(loadPhotos)} /> : <Body muted>No photos of this course yet.</Body>}
    </ScrollView>
  );
}
