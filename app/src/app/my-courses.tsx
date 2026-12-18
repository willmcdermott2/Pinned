import { Stack } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { CourseRow } from '../components/rows';
import { Body, Chip, Score, Title } from '../components/ui';
import { useStore } from '../lib/store';
import { useColors } from '../lib/theme';
import { TYPES } from '../lib/types';

// Every course you've pinned, best first, with a course-type filter. Home shows only the top 10.
export default function MyCourses() {
  const c = useColors();
  const { mine, course } = useStore();
  const [type, setType] = useState('All');
  const types = [...TYPES, 'Other'].filter(t => mine.some(r => course(r.course_id).type === t));
  const rows = type === 'All' ? mine : mine.filter(r => course(r.course_id).type === type);
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 12, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: 'My courses', headerBackTitle: 'Back' }} />
      <Title>{type === 'All' ? 'My courses' : `${type} courses`}</Title>
      <Body muted>{rows.length} pinned</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {['All', ...types].map(t => <Chip key={t} label={t} on={t === type} onPress={() => setType(t)} />)}
      </View>
      <View>
        {rows.map((r, i) => <CourseRow key={r.course_id} pos={i + 1} co={course(r.course_id)} note={type !== 'All' ? `#${r.rank} overall` : undefined} right={<Score value={r.score} band={r.band} />} />)}
      </View>
    </ScrollView>
  );
}
