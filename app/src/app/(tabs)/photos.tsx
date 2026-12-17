import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { PhotoGrid } from '../../components/photos';
import { Screen } from '../../components/screen';
import { Body, Button, Card, Chip, Title } from '../../components/ui';
import { deletePhoto, listPhotos, type Photo } from '../../lib/photos';
import { useStore } from '../../lib/store';

export default function Photos() {
  const { session } = useStore();
  const [view, setView] = useState<'all' | 'mine'>('all');
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');
  const uid = session?.user.id;

  const load = useCallback(async () => {
    setLoading(true);
    try { setPhotos(await listPhotos(view === 'mine' && uid ? { userId: uid } : {})); setErr(''); }
    catch (e: any) { setErr(e?.message ?? 'Could not load photos.'); }
    finally { setLoading(false); }
  }, [view, uid]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const remove = (p: Photo) => {
    const go = async () => { try { await deletePhoto(p); load(); } catch (e: any) { setErr(e?.message ?? 'Could not remove.'); } };
    if (Platform.OS === 'web') return go();
    Alert.alert('Remove this photo?', undefined, [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: go }]);
  };

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Title size={30} style={{ flexGrow: 1 }}>Course photos</Title>
        <Button title="Add a photo" onPress={() => router.push(uid ? '/add-photo' : '/auth')} />
      </View>
      {uid && <View style={{ flexDirection: 'row', gap: 8 }}>
        <Chip label="Everyone's" on={view === 'all'} onPress={() => setView('all')} />
        <Chip label="Mine" on={view === 'mine'} onPress={() => setView('mine')} />
      </View>}
      {err ? <Body muted>{err}</Body> : null}
      {photos.length ? <PhotoGrid photos={photos} onDelete={remove} /> : !loading && (
        <Card style={{ alignItems: 'center', paddingVertical: 32, gap: 6 }}>
          <Body muted style={{ textAlign: 'center' }}>No photos yet. Add the group shot from your last round.</Body>
          <Body muted size={14} style={{ textAlign: 'center' }}>Share with everyone, just your friends, or keep it to yourself.</Body>
        </Card>
      )}
    </Screen>
  );
}
