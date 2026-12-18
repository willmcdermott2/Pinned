import { router, Stack } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';
import { Body, Card, Serif, Title } from '../components/ui';
import { tap } from '../lib/feel';
import { useStore } from '../lib/store';
import { serif, useColors } from '../lib/theme';
import { plural, where } from '../lib/types';

// Your bucket list. Tick a course off and you go straight to pinning it; pinning takes it off the list.
export default function Bucket() {
  const c = useColors();
  const { bucket, course, toggleBucket } = useStore();
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: 'Bucket list', headerBackTitle: 'Back' }} />
      <Title>Bucket list</Title>
      <Body muted>{bucket.length ? `${plural(bucket.length, 'course')} to play. Played one? Tick it off and pin it.` : 'Add courses you want to play from any course page or the map.'}</Body>
      {bucket.length ? <Card style={{ gap: 0, paddingVertical: 8 }}>
        {bucket.map(id => <BucketRow key={id} id={id} />)}
      </Card> : null}
    </ScrollView>
  );
  function BucketRow({ id }: { id: string }) {
    const co = course(id);
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line }}>
        <Pressable onPress={() => { tap(); router.push({ pathname: '/pin', params: { course: id } }); }} accessibilityRole="button" accessibilityLabel={`Tick off ${co.name} and pin it`} hitSlop={8}
          style={({ pressed }) => ({ width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, borderColor: c.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.ink : 'transparent' })}>
          {({ pressed }) => <Body size={14} style={{ color: pressed ? c.bg : c.ink, fontWeight: '700' }}>✓</Body>}
        </Pressable>
        <Pressable onPress={() => router.push(`/course/${id}`)} accessibilityRole="button" style={{ flex: 1 }}>
          <Serif size={18} numberOfLines={1}>{co.name}</Serif>
          <Body muted size={13} numberOfLines={1}>{where(co)}</Body>
        </Pressable>
        <Body muted size={13} style={{ textDecorationLine: 'underline' }} onPress={() => toggleBucket(id).catch(() => {})}>Remove</Body>
      </View>
    );
  }
}
