import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { longDate } from '../lib/dates';
import { addPhotoComment, deletePhotoComment, listPhotoComments, saveToDevice, type Photo, type PhotoComment } from '../lib/photos';
import { useStore } from '../lib/store';
import { serif } from '../lib/theme';
import { nameOf } from '../lib/types';
import { Stars } from './stars';

const VIS = { public: 'Everyone', friends: 'Friends', private: 'Only you' } as const;

/** Full-screen photos from one course: swipe left and right between them, comment, save to the camera roll. */
export function PhotoViewer({ photos, start, onClose, onRemove }: { photos: Photo[]; start: number | null; onClose: () => void; onRemove?: (p: Photo) => void }) {
  const { width, height } = useWindowDimensions();
  const { course, session } = useStore();
  const uid = session?.user.id;
  const [i, setI] = useState(start ?? 0);
  const list = useRef<FlatList<Photo>>(null);
  useEffect(() => { if (start !== null) setI(start); }, [start]);
  const cur = start !== null ? photos[i] : null;
  const go = (n: number) => { const k = Math.max(0, Math.min(photos.length - 1, n)); setI(k); list.current?.scrollToIndex({ index: k, animated: true }); };

  return (
    <Modal visible={start !== null && !!cur} transparent animationType="fade" onRequestClose={onClose}>
      {cur ? (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: 'rgba(12,12,10,0.96)' }}>
          <Pressable onPress={onClose} accessibilityLabel="Close" style={{ position: 'absolute', top: 44, right: 20, zIndex: 3, padding: 8 }}>
            <Text style={{ color: '#fff', fontSize: 30 }}>×</Text>
          </Pressable>
          <View style={{ height: height * 0.56, marginTop: 70 }}>
            <FlatList ref={list} data={photos} horizontal pagingEnabled showsHorizontalScrollIndicator={false} keyExtractor={p => p.id}
              initialScrollIndex={start ?? 0} getItemLayout={(_, k) => ({ length: width, offset: width * k, index: k })}
              onMomentumScrollEnd={e => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
              renderItem={({ item }) => (
                <View style={{ width, height: '100%', justifyContent: 'center' }}>
                  {item.url ? <Image source={{ uri: item.url }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /> : null}
                </View>
              )} />
            {i > 0 ? <Pressable onPress={() => go(i - 1)} accessibilityLabel="Previous photo" style={{ position: 'absolute', left: 4, top: '42%', padding: 14 }}><Text style={{ color: '#fff', fontSize: 34 }}>‹</Text></Pressable> : null}
            {i < photos.length - 1 ? <Pressable onPress={() => go(i + 1)} accessibilityLabel="Next photo" style={{ position: 'absolute', right: 4, top: '42%', padding: 14 }}><Text style={{ color: '#fff', fontSize: 34 }}>›</Text></Pressable> : null}
          </View>
          {photos.length > 1 ? <Text style={{ color: '#aaa', fontSize: 12, textAlign: 'center', marginTop: 6 }}>{i + 1} of {photos.length} · swipe for more</Text> : null}
          <Details key={cur.id} p={cur} uid={uid} courseName={course(cur.course_id).name} onClose={onClose} onRemove={onRemove} />
        </KeyboardAvoidingView>
      ) : null}
    </Modal>
  );
}

function Details({ p, uid, courseName, onClose, onRemove }: { p: Photo; uid?: string; courseName: string; onClose: () => void; onRemove?: (p: Photo) => void }) {
  const [comments, setComments] = useState<PhotoComment[]>([]);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const load = () => listPhotoComments(p.id).then(setComments, () => setComments([]));
  useEffect(() => { load(); }, [p.id]);
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try { await addPhotoComment(p.id, text); setText(''); await load(); } catch (e: any) { setMsg(e?.message ?? 'Could not post.'); }
    finally { setBusy(false); }
  };
  const save = async () => {
    setMsg('Saving…');
    try { await saveToDevice(p); setMsg(Platform.OS === 'web' ? 'Downloaded.' : 'Saved to your photos.'); } catch (e: any) { setMsg(e?.message ?? 'Could not save.'); }
  };
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, gap: 6, width: '100%', maxWidth: 720, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      <Text style={{ color: '#fff', fontFamily: serif, fontSize: 19 }}>{courseName}</Text>
      {p.caption ? <Text style={{ color: '#eee', fontSize: 15 }}>{p.caption}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <Text style={{ color: '#aaa', fontSize: 13 }}>{p.user_id === uid ? 'You' : p.by ?? 'A golfer'}</Text>
        <Stars userId={p.user_id} color="#e3bf73" />
        <Text style={{ color: '#aaa', fontSize: 13 }}> · {longDate(p.created_at)} · {VIS[p.visibility]}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 18, marginTop: 8, flexWrap: 'wrap' }}>
        <Text style={{ color: '#fff', fontSize: 15 }} onPress={() => { onClose(); router.push(`/course/${p.course_id}`); }}>View course</Text>
        <Text style={{ color: '#fff', fontSize: 15 }} onPress={save}>{Platform.OS === 'web' ? 'Download' : 'Save to camera roll'}</Text>
        {p.user_id === uid && onRemove ? <Text style={{ color: '#e8a99a', fontSize: 15 }} onPress={() => onRemove(p)}>Remove</Text> : null}
      </View>
      {msg ? <Text style={{ color: '#ccc', fontSize: 13 }}>{msg}</Text> : null}
      <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.15)', marginVertical: 10 }} />
      {comments.map(cm => (
        <View key={cm.id} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingVertical: 4 }}>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ color: '#fff', fontWeight: '600', fontSize: 14 }}>{cm.user_id === uid ? 'You' : nameOf(cm.by)}</Text>
              <Stars userId={cm.user_id} color="#e3bf73" />
            </View>
            <Text style={{ color: '#ddd', fontSize: 14 }}>{cm.body}</Text>
          </View>
          {uid && (cm.user_id === uid || p.user_id === uid) ? <Text style={{ color: '#999', fontSize: 12 }} onPress={() => deletePhotoComment(cm.id).then(load, () => {})}>Delete</Text> : null}
        </View>
      ))}
      {uid ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 6 }}>
          <TextInput value={text} onChangeText={setText} placeholder="Add a comment" placeholderTextColor="#888" maxLength={1000} returnKeyType="send" onSubmitEditing={send}
            style={{ flex: 1, minHeight: 42, borderRadius: 21, paddingHorizontal: 16, color: '#fff', backgroundColor: 'rgba(255,255,255,0.1)', fontSize: 15 }} />
          <Text onPress={busy ? undefined : send} style={{ color: text.trim() ? '#fff' : '#777', fontWeight: '600', fontSize: 15, padding: 6 }}>Post</Text>
        </View>
      ) : <Text style={{ color: '#aaa', fontSize: 13 }}>{comments.length ? '' : 'No comments yet. '}Sign in to comment.</Text>}
    </ScrollView>
  );
}
