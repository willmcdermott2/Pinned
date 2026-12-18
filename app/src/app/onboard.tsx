import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Body, Button, Pill, Serif, Title } from '../components/ui';
import { FEATURED } from '../lib/featured';
import { tap } from '../lib/feel';
import { useStore } from '../lib/store';
import { searchCourses } from '../lib/search';
import { useColors } from '../lib/theme';
import { where, type Course } from '../lib/types';

// Quick start: tick every course you've played, then rank them one after another.
export default function Onboard() {
  const c = useColors();
  const { courses, mine, course } = useStore();
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const pinned = useMemo(() => new Set(mine.map(m => m.course_id)), [mine]);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    if (ql.length < 2) return FEATURED.filter(id => courses.has(id) && !pinned.has(id)).map(id => courses.get(id)!).slice(0, 60);
    return searchCourses(courses.values(), q, { limit: 80, filter: x => !pinned.has(x.id) });
  }, [q, courses, pinned]);

  const toggle = (id: string) => { tap(); setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id])); };
  const start = () => router.replace({ pathname: '/pin', params: { course: picked[0], queue: picked.slice(1).join(',') } });

  const Row = ({ x }: { x: Course }) => {
    const on = picked.includes(x.id);
    return (
      <Pressable onPress={() => toggle(x.id)} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
        <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 1.5, borderColor: on ? c.accent : c.line, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
          {on ? <Text style={{ color: c.onAccent, fontSize: 16, fontWeight: '700' }}>✓</Text> : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Serif size={18} numberOfLines={1}>{x.name}</Serif>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>{x.type !== 'Other' && <Pill label={x.type} />}<Body muted size={13}>{where(x)}</Body></View>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: 'Courses you\'ve played' }} />
      <FlatList
        data={list}
        keyExtractor={x => x.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 140, width: '100%', maxWidth: 720, alignSelf: 'center' }}
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            <Title size={30}>Tick every course you've played</Title>
            <Body muted>Then we'll go through them one by one. Each takes a few quick head-to-heads.</Body>
            <TextInput value={q} onChangeText={setQ} placeholder="Search 3,000+ courses" placeholderTextColor={c.mut} accessibilityLabel="Search courses"
              style={{ minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 16, color: c.ink, backgroundColor: c.card }} />
            {q.trim().length < 2 ? <Body muted size={14}>Well-known courses to start you off. Search for the rest.</Body> : null}
            {picked.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {picked.map(id => (
                <Pressable key={id} onPress={() => toggle(id)} accessibilityLabel={`Remove ${course(id).name}`}
                  style={{ flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: c.card, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}>
                  <Text style={{ color: c.ink, fontSize: 14 }}>{course(id).name}</Text><Text style={{ color: c.mut }}>×</Text>
                </Pressable>
              ))}
            </View> : null}
          </View>
        }
        renderItem={({ item }) => <Row x={item} />}
        ListEmptyComponent={<Body muted style={{ paddingVertical: 20 }}>No courses match. Try another spelling, or add it from "Pin a course".</Body>}
      />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: 20, paddingBottom: 34, backgroundColor: c.bg, borderTopWidth: 1, borderTopColor: c.line, alignItems: 'center' }}>
        <Button title={picked.length ? `Rank ${picked.length} course${picked.length === 1 ? '' : 's'}` : 'Tick the courses you\'ve played'} disabled={!picked.length} onPress={start} style={{ width: '100%', maxWidth: 520 }} />
      </View>
    </View>
  );
}
