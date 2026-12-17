import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, TextInput, View } from 'react-native';
import { Screen } from '../../components/screen';
import { Body, Button, Card, Serif, Title } from '../../components/ui';
import { addFriend, removeFriend, searchGolfers } from '../../lib/social';
import { useStore } from '../../lib/store';
import { useColors } from '../../lib/theme';
import { f1, nameOf, type Profile } from '../../lib/types';
import { Avatar } from '../../components/avatar';

const SITE = 'https://pinned-opal-three.vercel.app';

export default function Friends() {
  const c = useColors();
  const { session, profile, social, reloadSocial, reload } = useStore();
  const uid = session?.user.id;
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Profile[]>([]);
  const [msg, setMsg] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { searchGolfers(q, uid).then(setFound).catch(() => setFound([])); }, 250);
    return () => clearTimeout(t);
  }, [q, uid]);

  if (!session) return (
    <Screen><Card style={{ alignItems: 'center', gap: 12, paddingVertical: 36 }}>
      <Title size={30}>Golf's better with friends</Title>
      <Body muted style={{ textAlign: 'center', maxWidth: 440 }}>Create an account to add friends, see their rankings and share photos just with them.</Body>
      <Button title="Create an account" onPress={() => router.push('/auth?mode=signup')} />
    </Card></Screen>
  );

  const act = async (fn: () => Promise<unknown>, done?: string) => {
    setMsg('');
    try { await fn(); await reloadSocial(); if (done) setMsg(done); }
    catch (e: any) { setMsg(e?.message?.includes('add_friend') || e?.code === 'PGRST202' ? "Friends aren't switched on yet. Try again soon." : e?.message ?? 'Something went wrong.'); }
  };
  const invite = async () => {
    const base = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : SITE;
    const url = `${base}/golfer/${profile?.username ?? ''}`;
    const message = `I'm ranking the golf courses I've played on pinned. Join me and add me as a friend: ${url}`;
    try {
      if (Platform.OS === 'web') {
        const nav: any = typeof navigator !== 'undefined' ? navigator : null;
        if (nav?.share) await nav.share({ title: 'pinned', text: message, url });
        else { await nav?.clipboard?.writeText(message); setMsg('Invite link copied. Paste it into a message to a friend.'); }
      } else await Share.share({ message });
    } catch { /* closed the share sheet */ }
  };

  const Person = ({ p, children }: { p: Profile; children?: React.ReactNode }) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line, flexWrap: 'wrap' }}>
      <Avatar who={p} size={40} />
      <Pressable onPress={() => router.push(`/golfer/${p.username}`)} accessibilityRole="button" style={{ flex: 1, minWidth: 160 }}>
        <Serif>{nameOf(p)}</Serif>
        <Body muted size={14}>{['@' + p.username, null].filter(Boolean).join(' · ')}</Body>
      </Pressable>
      {children}
    </View>
  );
  const small = { paddingVertical: 8, paddingHorizontal: 14, minHeight: 0 };

  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await reload(); setRefreshing(false); }}>
      <Card style={{ gap: 10 }}>
        <Title size={30}>Friends</Title>
        <TextInput value={q} onChangeText={setQ} placeholder="Find golfers by name or username" placeholderTextColor={c.mut} autoCapitalize="none" autoCorrect={false}
          accessibilityLabel="Find golfers by name or username"
          style={{ minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 16, color: c.ink, backgroundColor: c.bg }} />
        {q.trim().length >= 2 && (found.length ? found.map(p => {
          const st = social.status(p.id);
          return <Person key={p.id} p={p}>
            {st === 'friend' ? <Body muted size={14}>Friends</Body>
              : st === 'outgoing' ? <Body muted size={14}>Requested</Body>
              : <Button style={small} title={st === 'incoming' ? 'Accept' : 'Add'} onPress={() => act(() => addFriend(p.id), st === 'incoming' ? `You and ${nameOf(p)} are now friends.` : `Request sent to ${nameOf(p)}.`)} />}
          </Person>;
        }) : <Body muted size={14}>No golfers match "{q.trim()}". Invite them below.</Body>)}
        {msg ? <Body muted size={14}>{msg}</Body> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
          <Body muted size={14} style={{ flex: 1, minWidth: 200 }}>Not on pinned yet? Send them a link to your profile.</Body>
          <Button kind="ghost" title="Invite a friend" onPress={invite} />
        </View>
      </Card>

      {social.incoming.length ? <Card style={{ gap: 2 }}>
        <Serif size={21}>Friend requests</Serif>
        {social.incoming.map(p => <Person key={p.id} p={p}>
          <Button style={small} title="Accept" onPress={() => act(() => addFriend(p.id))} />
          <Button style={small} kind="ghost" title="Decline" onPress={() => act(() => removeFriend(uid!, p.id))} />
        </Person>)}
      </Card> : null}

      <Card style={{ gap: 2 }}>
        <Serif size={21}>Your friends{social.friends.length ? ` · ${social.friends.length}` : ''}</Serif>
        {social.friends.length ? social.friends.map(p => <Person key={p.id} p={p}><Body muted size={14}>See ranking ›</Body></Person>)
          : <Body muted size={14} style={{ paddingVertical: 8 }}>No friends yet. Search above, or invite someone you play with.</Body>}
      </Card>

      {social.outgoing.length ? <Card style={{ gap: 2 }}>
        <Serif size={21}>Waiting for a reply</Serif>
        {social.outgoing.map(p => <Person key={p.id} p={p}>
          <Button style={small} kind="ghost" title="Cancel" onPress={() => act(() => removeFriend(uid!, p.id))} />
        </Person>)}
      </Card> : null}
    </Screen>
  );
}
