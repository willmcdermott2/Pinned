import { router, Stack, useLocalSearchParams } from 'expo-router';
import { ScrollView } from 'react-native';
import { Leaderboards } from '../components/leaderboards';
import { Body, Button, Title } from '../components/ui';
import { useStore } from '../lib/store';
import { useColors } from '../lib/theme';

// Leaderboards among your friends or everyone who has chosen to appear. Groups have their own, on the group page.
export default function LeaderboardsPage() {
  const c = useColors();
  const { session } = useStore();
  const params = useLocalSearchParams<{ scope?: string }>();
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 14, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: 'Leaderboards', headerBackTitle: 'Back' }} />
      <Title>Leaderboards</Title>
      <Body muted>Who has played the most of each country's top 100, the top courses in each county, and the most countries.</Body>
      {session ? <Leaderboards key={params.scope ?? ''} start={params.scope === 'all' ? 'all' : 'friends'} />
        : <Button title="Create an account" onPress={() => router.push('/auth?mode=signup')} />}
    </ScrollView>
  );
}
