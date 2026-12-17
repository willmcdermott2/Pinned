import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { CourseRow } from '../../components/rows';
import { Screen } from '../../components/screen';
import { Body, Button, Card, Chip, Pill, Score, Serif, Title } from '../../components/ui';
import { useStore } from '../../lib/store';
import { serif, useColors } from '../../lib/theme';
import { f1, TYPES, where } from '../../lib/types';

export default function MyCourses() {
  const c = useColors();
  const { session, mine, course, reload, bucket } = useStore();
  const [type, setType] = useState('All');
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };

  if (!session) return (
    <Screen><Card style={{ alignItems: 'center', gap: 12, paddingVertical: 36 }}>
      <Title size={30}>Your board starts here</Title>
      <Body muted style={{ textAlign: 'center', maxWidth: 440 }}>Create a free account to pin the courses you've played. Each one finds its exact place on your list through a few head-to-heads.</Body>
      <Button title="Create an account" onPress={() => router.push('/auth?mode=signup')} />
    </Card></Screen>
  );
  if (!mine.length) return (
    <Screen refreshing={refreshing} onRefresh={refresh}><Card style={{ alignItems: 'center', gap: 12, paddingVertical: 36 }}>
      <Title size={30}>Your board is empty</Title>
      <Body muted style={{ textAlign: 'center', maxWidth: 440 }}>Pick a course you've played, say how it felt, then settle a few head-to-heads to pin it to its exact place on your list.</Body>
      <Button title="Pin your first course" onPress={() => router.push('/pin')} />
    </Card></Screen>
  );

  const byType = [...TYPES, 'Other'].map(t => {
    const r = mine.filter(x => course(x.course_id).type === t);
    return { t, n: r.length, avg: r.length ? r.reduce((s, x) => s + Number(x.score), 0) / r.length : 0 };
  }).filter(x => x.n);
  const max = Math.max(...byType.map(x => x.n));
  const best = [...byType].sort((a, b) => b.avg - a.avg)[0];
  const rows = type === 'All' ? mine : mine.filter(x => course(x.course_id).type === type);
  const countries = new Set(mine.map(x => course(x.course_id).country).filter(Boolean)).size;

  return (
    <Screen refreshing={refreshing} onRefresh={refresh}>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {[[mine.length, 'courses pinned'], [countries, 'countries'], [byType.length, 'course types']].map(([n, l]) => (
          <Card key={String(l)} style={{ flex: 1, padding: 14 }}><Title size={30}>{n}</Title><Body muted size={13}>{l}</Body></Card>
        ))}
      </View>
      <Card style={{ gap: 4 }}>
        <Title size={30}>{type === 'All' ? 'My courses' : `${type} courses`}</Title>
        <Body muted>{rows.length} pinned</Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 }}>
          {['All', ...byType.map(x => x.t)].map(t => <Chip key={t} label={t} on={t === type} onPress={() => setType(t)} />)}
        </View>
        {rows.map((r, i) => {
          const co = course(r.course_id);
          return (
            <Pressable key={r.course_id} onPress={() => router.push(`/course/${r.course_id}`)} accessibilityRole="button"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
              <Body style={{ fontFamily: serif, fontSize: 24, width: 32, textAlign: 'center', color: c.mut }}>{i + 1}</Body>
              <View style={{ flex: 1, gap: 3 }}>
                <Serif numberOfLines={2}>{co.name}</Serif>
                <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Pill label={co.type} /><Body muted size={14}>{where(co)}{type !== 'All' ? ` · #${r.rank} overall` : ''}</Body>
                </View>
              </View>
              <Score value={r.score} band={r.band} />
            </Pressable>
          );
        })}
      </Card>
      <Card style={{ gap: 10 }}>
        <Serif size={21}>By course type</Serif>
        {byType.map(x => (
          <Pressable key={x.t} onPress={() => setType(type === x.t ? 'All' : x.t)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Body style={{ width: 96, fontWeight: type === x.t ? '700' : '400' }}>{x.t}</Body>
            <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.soft }}><View style={{ width: `${(x.n / max) * 100}%`, height: 8, borderRadius: 4, backgroundColor: c.accent }} /></View>
            <Body style={{ width: 24, textAlign: 'right' }}>{x.n}</Body>
          </Pressable>
        ))}
        <Body muted size={14}>Your {best.t.toLowerCase()} courses score highest on average ({f1(best.avg)}).</Body>
      </Card>
      {bucket.length ? <Card style={{ gap: 4 }}>
        <Serif size={21}>Bucket list</Serif>
        <Body muted size={14}>Courses you want to play. Add more from any course page.</Body>
        {bucket.map(id => <CourseRow key={id} co={course(id)} />)}
      </Card> : null}
    </Screen>
  );
}
