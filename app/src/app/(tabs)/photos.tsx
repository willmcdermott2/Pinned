import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Image, Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Screen } from '../../components/screen';
import { Body, Button, Card, Chip, Serif, Title } from '../../components/ui';
import { deletePhoto, listPhotos, type Photo } from '../../lib/photos';
import { useStore } from '../../lib/store';
import { longDate } from '../../lib/dates';
import { serifItalic, useColors } from '../../lib/theme';

type Who = 'mine' | 'friends' | 'all';
const VIS = { public: 'Everyone', friends: 'Friends', private: 'Only you' } as const;

// Gallery: your photos, your friends', or everyone's, filtered by course.
export default function Gallery() {
  const c = useColors();
  const params = useLocalSearchParams<{ course?: string; who?: string }>();
  const { session, social, course } = useStore();
  const uid = session?.user.id;
  const [who, setWho] = useState<Who>(params.who === 'mine' || params.who === 'friends' ? params.who : uid && !params.course ? 'mine' : 'all');
  const [only, setOnly] = useState<string | null>(params.course ?? null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const { width } = useWindowDimensions();
  useEffect(() => {
    if (params.course !== undefined) setOnly(params.course || null);
    if (params.who === 'mine' || params.who === 'friends' || params.who === 'all') setWho(params.who);
  }, [params.course, params.who]);
  const friendIds = social.friends.map(f => f.id).join(',');
  const scope: Who = !uid && who !== 'all' ? 'all' : who;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const base = { limit: 300, courseId: params.course && only === params.course ? only : undefined };
      setPhotos(await listPhotos(scope === 'mine' ? { ...base, userId: uid } : scope === 'friends' ? { ...base, userIds: friendIds ? friendIds.split(',') : [] } : base));
      setErr('');
    } catch (e: any) { setErr(e?.message ?? 'Could not load photos.'); }
    finally { setLoading(false); }
  }, [scope, uid, friendIds, only, params.course]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const coursesHere = useMemo(() => {
    const n = new Map<string, number>();
    photos.forEach(p => n.set(p.course_id, (n.get(p.course_id) ?? 0) + 1));
    return [...n.entries()].sort((a, b) => course(a[0]).name.localeCompare(course(b[0]).name));
  }, [photos, course]);
  const { mine } = useStore();
  // One section per course, newest first; each shows the day you played (or the newest photo's date).
  const groups = useMemo(() => {
    const list = only ? photos.filter(p => p.course_id === only) : photos;
    const m = new Map<string, Photo[]>();
    list.forEach(p => { if (!m.has(p.course_id)) m.set(p.course_id, []); m.get(p.course_id)!.push(p); });
    const played = new Map(mine.map(r => [r.course_id, r.played_on]));
    return [...m.entries()].map(([id, ps]) => ({ id, photos: ps, date: (scope === 'mine' && played.get(id)) || ps[0].created_at }));
  }, [photos, only, mine, scope]);
  const shown = groups.flatMap(g => g.photos);
  const cols = width < 520 ? 3 : width < 900 ? 4 : 5;
  const gap = 4;
  const inner = Math.min(width, 1100) - 40;
  const tile = Math.floor((inner - gap * (cols - 1)) / cols);

  const remove = (p: Photo) => {
    const go = async () => { try { await deletePhoto(p); setOpen(null); load(); } catch (e: any) { setErr(e?.message ?? 'Could not remove.'); } };
    if (Platform.OS === 'web') return go();
    Alert.alert('Remove this photo?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: go }]);
  };
  const cur = open !== null ? shown[open] : null;

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Title size={30} style={{ flexGrow: 1 }}>Gallery</Title>
        <Button title="Add a photo" onPress={() => router.push(uid ? { pathname: '/add-photo', params: only ? { course: only } : {} } : '/auth')} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {uid ? <Chip label="Mine" on={scope === 'mine'} onPress={() => setWho('mine')} /> : null}
        {uid ? <Chip label="Friends'" on={scope === 'friends'} onPress={() => setWho('friends')} /> : null}
        <Chip label="Everyone's" on={scope === 'all'} onPress={() => setWho('all')} />
      </View>
      {coursesHere.length > 1 || only ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="All courses" on={!only} onPress={() => setOnly(null)} />
          {only && !coursesHere.some(([id]) => id === only) ? <Chip label={course(only).name} on onPress={() => setOnly(null)} /> : null}
          {coursesHere.map(([id, n]) => <Chip key={id} label={`${course(id).name} · ${n}`} on={only === id} onPress={() => setOnly(only === id ? null : id)} />)}
        </ScrollView>
      ) : null}
      {err ? <Body muted>{err}</Body> : null}
      {shown.length ? (
        <View style={{ gap: 22 }}>
          {groups.map(g => (
            <View key={g.id} style={{ gap: 8 }}>
              <Pressable onPress={() => router.push(`/course/${g.id}`)} accessibilityRole="button" style={{ gap: 0 }}>
                <Serif size={21}>{course(g.id).name}</Serif>
                <Body muted style={{ fontFamily: serifItalic, fontSize: 16 }}>{longDate(g.date)}{g.photos.length > 1 ? ` · ${g.photos.length} photos` : ''}</Body>
              </Pressable>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
                {g.photos.map(p => {
                  const i = shown.indexOf(p);
                  return (
                    <Pressable key={p.id} onPress={() => setOpen(i)} accessibilityRole="imagebutton" accessibilityLabel={p.caption || `Photo at ${course(p.course_id).name}`}
                      style={({ pressed }) => ({ width: tile, height: tile, borderRadius: 6, overflow: 'hidden', backgroundColor: c.soft, opacity: pressed ? 0.8 : 1 })}>
                      {p.url ? <Image source={{ uri: p.url }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      ) : !loading && (
        <Card style={{ alignItems: 'center', paddingVertical: 32, gap: 6 }}>
          <Body muted style={{ textAlign: 'center' }}>{scope === 'friends' && !friendIds ? 'Add friends to see their photos here.' : scope === 'mine' ? 'Your photos will live here. Add the group shot from your last round.' : 'No photos here yet.'}</Body>
          <Body muted size={14} style={{ textAlign: 'center' }}>Share with everyone, just your friends, or keep it to yourself.</Body>
        </Card>
      )}

      <Modal visible={!!cur} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        {cur ? (
          <View style={{ flex: 1, backgroundColor: 'rgba(12,12,10,0.94)', justifyContent: 'center' }}>
            <Pressable onPress={() => setOpen(null)} accessibilityLabel="Close" style={{ position: 'absolute', top: 44, right: 20, zIndex: 2, padding: 8 }}>
              <Text style={{ color: '#fff', fontSize: 30 }}>×</Text>
            </Pressable>
            {cur.url ? <Image source={{ uri: cur.url }} style={{ width: '100%', height: '70%' }} resizeMode="contain" /> : null}
            <View style={{ padding: 20, gap: 4, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
              <Serif size={19} style={{ color: '#fff' }} >{course(cur.course_id).name}</Serif>
              {cur.caption ? <Text style={{ color: '#eee', fontSize: 15 }}>{cur.caption}</Text> : null}
              <Text style={{ color: '#aaa', fontSize: 13 }}>{cur.user_id === uid ? 'You' : cur.by ?? 'A golfer'} · {longDate(cur.created_at)} · {VIS[cur.visibility]}</Text>
              <View style={{ flexDirection: 'row', gap: 18, marginTop: 10, flexWrap: 'wrap' }}>
                <Text style={{ color: '#fff', fontSize: 15 }} onPress={() => { setOpen(null); router.push(`/course/${cur.course_id}`); }}>View course</Text>
                {cur.user_id === uid ? <Text style={{ color: '#e8a99a', fontSize: 15 }} onPress={() => remove(cur)}>Remove</Text> : null}
              </View>
            </View>
            {open! > 0 ? <Pressable onPress={() => setOpen(open! - 1)} accessibilityLabel="Previous photo" style={{ position: 'absolute', left: 8, top: '38%', padding: 14 }}><Text style={{ color: '#fff', fontSize: 34 }}>‹</Text></Pressable> : null}
            {open! < shown.length - 1 ? <Pressable onPress={() => setOpen(open! + 1)} accessibilityLabel="Next photo" style={{ position: 'absolute', right: 8, top: '38%', padding: 14 }}><Text style={{ color: '#fff', fontSize: 34 }}>›</Text></Pressable> : null}
          </View>
        ) : null}
      </Modal>
    </Screen>
  );
}
