import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Body, Button, Title } from '../../components/ui';
import { joinByCode } from '../../lib/groups';
import { useStore } from '../../lib/store';

// Invite links: /join/ABC123
export default function Join() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session, ready } = useStore();
  const [msg, setMsg] = useState('Joining…');
  useEffect(() => {
    if (!ready || !session) return;
    joinByCode(String(code)).then(id => router.replace(`/group/${id}`), e => setMsg(e?.message ?? 'Could not join.'));
  }, [code, session, ready]);
  return (
    <View style={{ padding: 24, gap: 14, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
      <Stack.Screen options={{ title: 'Join a group' }} />
      {session ? <Body muted>{msg}</Body> : <>
        <Title size={30}>You've been invited to a group</Title>
        <Body muted>Sign in or create an account, then open the link again to join (code {String(code).toUpperCase()}).</Body>
        <Button title="Create an account" onPress={() => router.push('/auth?mode=signup')} />
        <Button kind="ghost" title="Sign in" onPress={() => router.push('/auth')} />
      </>}
    </View>
  );
}
