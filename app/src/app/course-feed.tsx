import { Stack } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
import { CourseFeedList } from '../components/coursefeed';
import { Body, Title } from '../components/ui';
import { useColors } from '../lib/theme';

// Course news: the biggest movers in the Top 100, and posts from clubs and from us.
export default function CourseFeed() {
  const c = useColors();
  const [key, setKey] = useState(0);
  const [loading, setLoading] = useState(true);
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 14, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => setKey(k => k + 1)} />}>
      <Stack.Screen options={{ title: 'Course feed', headerBackTitle: 'Back' }} />
      <Title>Course feed</Title>
      <Body muted>The biggest movers in the Top 100, and news from the clubs.</Body>
      <CourseFeedList refreshKey={key} onLoading={setLoading} />
    </ScrollView>
  );
}
