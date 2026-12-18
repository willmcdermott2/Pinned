import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Body, Button, Chip, Field, Serif, Title } from '../components/ui';
import { uploadMany, type Visibility } from '../lib/photos';
import { useStore } from '../lib/store';
import { searchCourses } from '../lib/search';
import { useColors } from '../lib/theme';
import { where } from '../lib/types';

export default function AddPhoto() {
  const c = useColors();
  const params = useLocalSearchParams<{ course?: string }>();
  const { courses, course, mine, session } = useStore();
  const [courseId, setCourseId] = useState(params.course ?? '');
  const [q, setQ] = useState('');
  const [imgs, setImgs] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [caption, setCaption] = useState('');
  const [vis, setVis] = useState<Visibility>('friends');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const options = useMemo(() => {
    const pinnedIds = new Set(mine.map(r => r.course_id));
    if (q.trim()) return searchCourses(courses.values(), q, { limit: 30, boost: x => (pinnedIds.has(x.id) ? 3 : 0) });
    const all = [...courses.values()];
    return [...all.filter(x => pinnedIds.has(x.id)), ...all.filter(x => !pinnedIds.has(x.id))].slice(0, 30);
  }, [q, courses, mine]);

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: 20, orderedSelection: true });
    if (!res.canceled) setImgs(prev => [...prev, ...res.assets].slice(0, 20));
  }
  async function save() {
    if (!session || !imgs.length || !courseId) return;
    setBusy(true); setMsg('');
    try {
      const failed = await uploadMany(session.user.id, courseId, imgs, caption, vis, (d, t) => setMsg(t > 1 ? `Uploading ${Math.min(d + 1, t)} of ${t}…` : ''));
      if (failed) { setMsg(`${imgs.length - failed} of ${imgs.length} uploaded. ${failed} didn't; try those again.`); return; }
      router.back();
    } catch (e: any) {
      setMsg(`Upload failed: ${e?.message ?? e}`);
    } finally { setBusy(false); }
  }

  const wrap = { padding: 24, gap: 16, width: '100%' as const, maxWidth: 640, alignSelf: 'center' as const };
  if (!session) return <ScrollView contentContainerStyle={wrap}><Title>Sign in to add photos</Title><Button title="Sign in" onPress={() => router.replace('/auth')} /></ScrollView>;

  return (
    <ScrollView contentContainerStyle={wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Title>Add photos</Title>
      {courseId ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Serif>{course(courseId).name}</Serif>
          {!params.course && <Pressable onPress={() => setCourseId('')} accessibilityRole="button"><Body muted style={{ textDecorationLine: 'underline' }}>Change</Body></Pressable>}
        </View>
      ) : (
        <View style={{ gap: 4 }}>
          <Field label="Course" value={q} onChangeText={setQ} placeholder="Search courses" />
          {options.map(x => (
            <Pressable key={x.id} onPress={() => setCourseId(x.id)} accessibilityRole="button" style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
              <Serif size={17}>{x.name}</Serif><Body muted size={14}>{where(x)}</Body>
            </Pressable>
          ))}
        </View>
      )}
      {imgs.length === 1 ? <Image source={{ uri: imgs[0].uri }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 18, backgroundColor: c.soft }} resizeMode="cover" /> : null}
      {imgs.length > 1 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {imgs.map((p, i) => (
          <View key={p.uri + i}>
            <Image source={{ uri: p.uri }} style={{ width: 96, height: 96, borderRadius: 10, backgroundColor: c.soft }} />
            <Pressable onPress={() => setImgs(imgs.filter((_, j) => j !== i))} accessibilityLabel="Remove photo" hitSlop={8}
              style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: '#fff', fontSize: 14, lineHeight: 16 }}>×</Text>
            </Pressable>
          </View>
        ))}
      </View> : null}
      <Button kind="ghost" title={imgs.length ? 'Add more photos' : 'Choose photos'} onPress={pick} />
      <Field label={imgs.length > 1 ? 'Caption for all of them (optional)' : 'Caption (optional)'} value={caption} onChangeText={setCaption} maxLength={200} placeholder="Four-ball on the 18th" returnKeyType="done" />
      <Body style={{ fontWeight: '600' }}>Who can see it</Body>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label="Everyone" on={vis === 'public'} onPress={() => setVis('public')} />
        <Chip label="Friends" on={vis === 'friends'} onPress={() => setVis('friends')} />
        <Chip label="Only me" on={vis === 'private'} onPress={() => setVis('private')} />
      </View>
      <Button title={imgs.length > 1 ? `Add ${imgs.length} photos` : 'Add photo'} onPress={save} busy={busy} disabled={!imgs.length || !courseId} />
      {msg ? <Body style={{ color: c.meh }}>{msg}</Body> : null}
    </ScrollView>
  );
}
