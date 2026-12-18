import { Access } from '../../components/pinextras';
import { router, Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, ScrollView, View } from 'react-native';
import { PhotoGrid } from '../../components/photos';
import { CourseReviews } from '../../components/reviews';
import { Body, Button, Card, Chip, Pill, Serif, Title } from '../../components/ui';
import { deletePhoto, listPhotos, type Photo } from '../../lib/photos';
import { useStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { serif, serifItalic, useColors } from '../../lib/theme';
import { f1, plural, TYPES, where } from '../../lib/types';
import { tap } from '../../lib/feel';
import { longDate } from '../../lib/dates';

type Club = { premium: boolean; history: string | null; booking_url: string | null };

export default function CourseScreen() {
  const c = useColors();
  const { id, review } = useLocalSearchParams<{ id: string; review?: string }>();
  const { course, courses, ready, mine, world, session, reload, launched, bucket, toggleBucket, social, hero, heroCredit, addCourse } = useStore();
  const co = course(id);
  const uid = session?.user.id;
  const mr = mine.find(x => x.course_id === id);
  const wi = world.findIndex(x => x.course_id === id);
  const wr = wi >= 0 ? world[wi] : null;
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
  const heroBy = hero(id) ? heroCredit(id) : photos.find(p => p.visibility === 'public')?.by;
  const loadPhotos = useCallback(() => { listPhotos({ courseId: id, limit: 40 }).then(setPhotos).catch(() => setPhotos([])); }, [id]);
  useFocusEffect(useCallback(() => { loadPhotos(); }, [loadPhotos]));

  // Your rounds here.
  const [rounds, setRounds] = useState<string[]>([]);  // already formatted, e.g. "14 June 2025" or "2019"
  useEffect(() => {
    if (!uid) return setRounds([]);
    supabase.from('rounds').select('*').eq('user_id', uid).eq('course_id', id).order('played_on', { ascending: false })
      .then(({ data }) => setRounds((data ?? []).map(r => longDate(r.played_on as string, r.played_precision))), () => {});
  }, [id, uid, mine]);
  // How other golfers rank it, before the Top 100 launches (provisional: every pinned course counts).
  const [comm, setComm] = useState<{ golfers: number; mean_score: number; provisional_rank: number; ranked_courses: number } | null>(null);
  useEffect(() => {
    if (!uid || launched) return setComm(null);
    supabase.rpc('course_community', { p_course: id }).then(({ data, error }) => setComm(error ? null : ((data ?? [])[0] ?? null)), () => setComm(null));
  }, [id, uid, launched, mine]);
  // Club extras (history, gallery, booking link) for courses with a club profile.
  const [club, setClub] = useState<Club | null>(null);
  const [clubPhotos, setClubPhotos] = useState<string[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  useEffect(() => {
    setClub(null); setClubPhotos([]);
    supabase.from('club_profiles').select('premium,history,booking_url').eq('course_id', id).maybeSingle().then(({ data }) => {
      if (!data?.premium) return;
      setClub(data as Club);
      supabase.storage.from('course-heroes').list(`club/${id}`, { limit: 24 }).then(({ data: files }) => setClubPhotos((files ?? [])
        .filter(f => /\.(jpe?g|png|webp)$/i.test(f.name)).map(f => supabase.storage.from('course-heroes').getPublicUrl(`club/${id}/${f.name}`).data.publicUrl)));
    }, () => {});
  }, [id]);

  let book = '';
  const bookUrl = club?.booking_url || co.booking_url;
  if (bookUrl?.startsWith('https://')) {
    try { const u = new URL(bookUrl); u.searchParams.set('utm_source', 'pinned'); u.searchParams.set('utm_medium', 'referral'); book = u.href; } catch { book = ''; }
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
      {heroUrl ? <View style={{ gap: 6 }}>
        <View style={{ borderRadius: 22, overflow: 'hidden', backgroundColor: c.card }}>
          <Image source={{ uri: heroUrl }} style={{ width: '100%', aspectRatio: 16 / 9 }} resizeMode="cover" accessibilityLabel={`Photo of ${co.name}`} />
        </View>
        {heroBy ? <Body muted size={12} style={{ alignSelf: 'flex-end', paddingRight: 4 }}>Photo: {heroBy}</Body> : null}
      </View> : null}
      <Title size={38}>{co.name}</Title>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>{co.type !== 'Other' && <Pill label={co.type} />}<Body muted>{[where(co), co.holes ? `${co.holes} holes` : null].filter(Boolean).join(' · ')}</Body></View>
      <Access co={co} />
      {uid && !co.verified && !co.type_locked ? <View style={{ gap: 8 }}>
        <Body muted size={14}>{co.type === 'Other' ? "We couldn't find this course's type. Tap to tell other golfers." : `Suggested by golfers: ${co.type}. ${myVote ? 'Thanks for your answer; change it any time.' : 'Not right? Tap the right one.'}`}</Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{TYPES.map(t => <Chip key={t} label={t} on={(myVote ?? null) === t} onPress={() => vote(t)} />)}</View>
      </View> : null}
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Card style={{ flex: 1, padding: 16 }}><Body numberOfLines={1} style={{ fontFamily: serif, fontSize: 26, lineHeight: 34, paddingTop: 2 }}>{mr ? `#${mr.rank} · ${f1(mr.score)}` : 'Not pinned'}</Body><Body muted size={14}>your list</Body></Card>
        {!launched && uid ? <Card style={{ flex: 1, padding: 16 }}>
          <Body numberOfLines={1} style={{ fontFamily: serif, fontSize: 26, lineHeight: 34, paddingTop: 2 }}>{comm ? `#${comm.provisional_rank} · ${f1(Number(comm.mean_score))}` : 'No pins yet'}</Body>
          <Body muted size={14}>{comm ? `golfers' ranking, ${plural(comm.golfers, 'golfer')} · provisional` : "golfers' ranking"}</Body>
        </Card> : null}
        {launched && uid && <Card style={{ flex: 1, padding: 16 }}><Body numberOfLines={1} style={{ fontFamily: serif, fontSize: 26, lineHeight: 34, paddingTop: 2 }}>{wr ? `#${wi + 1} · ${f1(wr.score)}` : 'Unranked'}</Body><Body muted size={14}>Top 100{wr ? `, ${plural(wr.golfers, 'golfer')}` : ''}</Body></Card>}
      </View>
      {book ? <Button title="Book a tee time" onPress={openBooking} /> : <Body muted size={14}>Visitor booking for {co.name} isn't linked yet.</Body>}
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {uid ? <>
          {mr ? <Button title="Log another round" onPress={() => router.push({ pathname: '/pin', params: { course: id, again: '1' } })} /> : null}
          <Button kind={mr ? 'ghost' : 'primary'} title={mr ? 'Edit review or re-rank' : 'Pin it'} onPress={() => router.push({ pathname: '/pin', params: { course: id } })} />
          {mr && <Button kind="ghost" title="Remove from my list" onPress={remove} />}
          {!mr && <Button kind="ghost" title={onBucket ? 'On your bucket list ✓' : 'Add to bucket list'} onPress={() => { setBucketErr(''); toggleBucket(id).catch(() => setBucketErr("Bucket lists aren't switched on yet.")); }} />}
        </> : <Button title="Create an account to pin it" onPress={() => router.push('/auth?mode=signup')} />}
      </View>
      {bucketErr ? <Body muted size={14}>{bucketErr}</Body> : null}
      {rounds.length ? <Body muted size={14}>You've played here {rounds.length === 1 ? 'once' : rounds.length === 2 ? 'twice' : `${rounds.length} times`}: <Body muted size={14} style={{ fontFamily: serifItalic }}>{rounds.slice(0, 4).join(', ')}{rounds.length > 4 ? '…' : ''}</Body></Body> : null}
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
      {club?.history ? <>
        <Serif size={22} style={{ marginTop: 10 }}>The club</Serif>
        <Body style={{ fontFamily: serif, fontSize: 17, lineHeight: 25 }} numberOfLines={showHistory ? undefined : 6}>{club.history}</Body>
        {club.history.length > 400 ? <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => setShowHistory(v => !v)}>{showHistory ? 'Show less' : 'Read more'}</Body> : null}
      </> : null}
      {clubPhotos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {clubPhotos.map(u => <Image key={u} source={{ uri: u }} style={{ width: 220, height: 150, borderRadius: 12, backgroundColor: c.line }} />)}
        </ScrollView>
      ) : null}
      <Serif size={22} style={{ marginTop: 10 }}>Reviews</Serif>
      <CourseReviews courseId={id} uid={uid} open={review} refreshKey={mine} />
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
