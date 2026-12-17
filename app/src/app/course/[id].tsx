import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { PhotoGrid } from '../../components/photos';
import { Body, Button, Card, Chip, Pill, Serif, Title } from '../../components/ui';
import { deletePhoto, listPhotos, type Photo } from '../../lib/photos';
import { useStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { serif, useColors } from '../../lib/theme';
import { f1, plural, TYPES, where } from '../../lib/types';
import { tap } from '../../lib/feel';

type Review = { user_id: string; body: string; is_public: boolean; updated_at: string };

export default function CourseScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { course, courses, ready, mine, world, session, reload, launched, bucket, toggleBucket, social, hero, addCourse } = useStore();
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
  const [myVote, setMyVote] = useState<string | null>(null);
  useEffect(() => {
    if (!uid) return;
    supabase.from('course_type_votes').select('type').eq('course_id', id).eq('user_id', uid).maybeSingle().then(({ data }) => setMyVote(data?.type ?? null), () => {});
  }, [id, uid]);
  const vote = async (t: string) => {
    tap(); setMyVote(t);
    const { data, error } = await supabase.rpc('vote_course_type', { p_course: id, p_type: t });
    if (!error && data) addCourse({ ...co, type: String(data) });
  };
  // The owner's photo for this course, or else the newest public photo a golfer took.
  const heroUrl = hero(id) ?? photos.find(p => p.visibility === 'public')?.url ?? null;
  const heroBy = hero(id) ? null : photos.find(p => p.visibility === 'public')?.by;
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
      {heroUrl ? <View style={{ borderRadius: 22, overflow: 'hidden', backgroundColor: c.card }}>
        <Image source={{ uri: heroUrl }} style={{ width: '100%', aspectRatio: 16 / 9 }} resizeMode="cover" accessibilityLabel={`Photo of ${co.name}`} />
        {heroBy ? <Body size={12} style={{ position: 'absolute', right: 10, bottom: 8, color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 }}>Photo: {heroBy}</Body> : null}
      </View> : null}
      <Title size={38}>{co.name}</Title>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{co.type !== 'Other' && <Pill label={co.type} />}<Body muted>{[where(co), co.holes ? `${co.holes} holes` : null].filter(Boolean).join(' · ')}</Body></View>
      {uid && !co.verified ? <View style={{ gap: 8 }}>
        <Body muted size={14}>{co.type === 'Other' ? 'What type of course is it? Tap to tell other golfers.' : myVote ? 'Thanks. Change your answer any time.' : 'Course type wrong? Tap the right one.'}</Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{TYPES.map(t => <Chip key={t} label={t} on={(myVote ?? null) === t} onPress={() => vote(t)} />)}</View>
      </View> : null}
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
      {photos.length ? <>
        <PhotoGrid photos={photos.slice(0, 6)} showCourse={false} onDelete={p => deletePhoto(p).then(loadPhotos)} />
        <View style={{ flexDirection: 'row', gap: 18, flexWrap: 'wrap' }}>
          {uid && photos.some(p => p.user_id === uid) ? <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => router.push({ pathname: '/photos', params: { course: id, who: 'mine' } })}>My photos here ({photos.filter(p => p.user_id === uid).length})</Body> : null}
          <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => router.push({ pathname: '/photos', params: { course: id, who: 'all' } })}>View gallery{photos.length > 6 ? ` (${photos.length})` : ''}</Body>
        </View>
      </> : <Body muted>No photos of this course yet.</Body>}
    </ScrollView>
  );
}
