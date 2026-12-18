import { router, Stack } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { BucketShare } from '../components/sharecard';
import { Body, Button, Card, SeeMore, Serif, Title } from '../components/ui';
import { tap } from '../lib/feel';
import { searchCourses } from '../lib/search';
import { useStore } from '../lib/store';
import { useColors } from '../lib/theme';
import { plural, where } from '../lib/types';

// Your bucket list, most recently added first. Add courses with the + at the top right; tick one off
// and you go straight to pinning it (pinning takes it off the list).
export default function Bucket() {
  const c = useColors();
  const { bucket, course, courses, toggleBucket, mine, session } = useStore();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [share, setShare] = useState(false);
  const [msg, setMsg] = useState('');
  const pinned = useMemo(() => new Set(mine.map(r => r.course_id)), [mine]);
  const found = useMemo(() => (q.trim().length < 2 ? [] : searchCourses(courses.values(), q, { limit: 12, filter: x => !pinned.has(x.id) })), [q, courses, pinned]);
  const add = async (id: string) => {
    tap(); setMsg('');
    try { if (!bucket.includes(id)) await toggleBucket(id); setQ(''); setAdding(false); }
    catch { setMsg("Couldn't add that course. Try again."); }
  };

  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }} keyboardShouldPersistTaps="handled">
      <Stack.Screen options={{
        title: 'Bucket list', headerBackTitle: 'Back',
        headerRight: () => session ? (
          <Pressable onPress={() => { tap(); setAdding(a => !a); }} accessibilityRole="button" accessibilityLabel="Add a course to your bucket list" hitSlop={10}
            style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, backgroundColor: c.accent, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <Text style={{ color: c.onAccent, fontSize: 24, lineHeight: 26, fontWeight: '400' }}>{adding ? '×' : '+'}</Text>
          </Pressable>
        ) : null,
      }} />
      <Title>Bucket list</Title>
      <Body muted>{bucket.length ? `${plural(bucket.length, 'course')} to play, newest first. Played one? Tick it off and pin it.` : 'Courses you want to play. Tap + to add one.'}</Body>
      {adding ? <Card style={{ gap: 6 }}>
        <TextInput value={q} onChangeText={setQ} autoFocus placeholder="Find a course to add" placeholderTextColor={c.mut} accessibilityLabel="Find a course to add"
          style={{ minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 16, color: c.ink, backgroundColor: c.bg }} />
        {found.map(x => {
          const on = bucket.includes(x.id);
          return (
            <Pressable key={x.id} onPress={() => add(x.id)} disabled={on} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ flex: 1 }}><Serif size={17} numberOfLines={1}>{x.name}</Serif><Body muted size={13} numberOfLines={1}>{where(x)}</Body></View>
              <Body size={14} style={{ color: on ? c.goldInk : c.ink, fontWeight: '600' }}>{on ? 'On your list ✓' : '+ Add'}</Body>
            </Pressable>
          );
        })}
        {q.trim().length >= 2 && !found.length ? <Body muted size={14}>No courses match. Try another spelling.</Body> : null}
        {msg ? <Body muted size={14}>{msg}</Body> : null}
      </Card> : null}
      {bucket.length ? <Card style={{ gap: 0, paddingVertical: 8 }}>
        {(all ? bucket : bucket.slice(0, 5)).map(id => <BucketRow key={id} id={id} />)}
        {bucket.length > 5 ? <SeeMore open={all} onPress={() => setAll(!all)} label={`See all ${bucket.length}`} /> : null}
      </Card> : null}
      {bucket.length ? <Button kind="ghost" title="Share my bucket list" onPress={() => setShare(true)} /> : null}
      <BucketShare open={share} onClose={() => setShare(false)} />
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
