import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Body, Button, Chip, Field, Serif, Title } from '../components/ui';
import { uploadPhoto, type Visibility } from '../lib/photos';
import { useStore } from '../lib/store';
import { useColors } from '../lib/theme';
import { where } from '../lib/types';

export default function AddPhoto() {
  const c = useColors();
  const params = useLocalSearchParams<{ course?: string }>();
  const { courses, course, mine, session } = useStore();
  const [courseId, setCourseId] = useState(params.course ?? '');
  const [q, setQ] = useState('');
  const [img, setImg] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [caption, setCaption] = useState('');
  const [vis, setVis] = useState<Visibility>('public');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const options = useMemo(() => {
    const ql = q.toLowerCase();
    const pinnedIds = new Set(mine.map(r => r.course_id));
    const all = [...courses.values()].filter(x => !ql || `${x.name} ${where(x)}`.toLowerCase().includes(ql));
    return [...all.filter(x => pinnedIds.has(x.id)), ...all.filter(x => !pinnedIds.has(x.id))].slice(0, 30);
  }, [q, courses, mine]);

  async function pick() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (!res.canceled && res.assets[0]) setImg(res.assets[0]);
  }
  async function save() {
    if (!session || !img || !courseId) return;
    setBusy(true); setMsg('');
    try {
      await uploadPhoto(session.user.id, courseId, img.uri, img.width, img.height, caption, vis);
      router.back();
    } catch (e: any) {
      setMsg(`Upload failed: ${e?.message ?? e}`);
    } finally { setBusy(false); }
  }

  const wrap = { padding: 24, gap: 16, width: '100%' as const, maxWidth: 640, alignSelf: 'center' as const };
  if (!session) return <ScrollView contentContainerStyle={wrap}><Title>Sign in to add photos</Title><Button title="Sign in" onPress={() => router.replace('/auth')} /></ScrollView>;

  return (
    <ScrollView contentContainerStyle={wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Title>Add a photo</Title>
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
      {img ? <Image source={{ uri: img.uri }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 18, backgroundColor: c.soft }} resizeMode="cover" /> : null}
      <Button kind="ghost" title={img ? 'Choose a different photo' : 'Choose a photo'} onPress={pick} />
      <Field label="Caption (optional)" value={caption} onChangeText={setCaption} maxLength={200} placeholder="Four-ball on the 18th" returnKeyType="done" />
      <Body style={{ fontWeight: '600' }}>Who can see it</Body>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Chip label="Everyone" on={vis === 'public'} onPress={() => setVis('public')} />
        <Chip label="Friends" on={vis === 'friends'} onPress={() => setVis('friends')} />
        <Chip label="Only me" on={vis === 'private'} onPress={() => setVis('private')} />
      </View>
      <Button title="Add photo" onPress={save} busy={busy} disabled={!img || !courseId} />
      {msg ? <Body style={{ color: c.meh }}>{msg}</Body> : null}
    </ScrollView>
  );
}
