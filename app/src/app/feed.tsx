import { Stack } from 'expo-router';
import { ScrollView } from 'react-native';
import { FriendsFeed } from '../components/feed';
import { Body, Title } from '../components/ui';
import { useColors } from '../lib/theme';

// Everything your friends have played lately, by the day of the round.
export default function FeedScreen() {
  const c = useColors();
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ padding: 20, gap: 14, width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 60 }}>
      <Stack.Screen options={{ title: 'Friends feed' }} />
      <Title>Friends feed</Title>
      <Body muted>Your friends' rounds, newest round first, with how they rated each course.</Body>
      <FriendsFeed full />
    </ScrollView>
  );
}
