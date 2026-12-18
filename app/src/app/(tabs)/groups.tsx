import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Screen } from '../../components/screen';
import { SkeletonRows } from '../../components/skeleton';
import { Body, Button, Card, Field, Serif, Title } from '../../components/ui';
import { createGroup, findGroups, joinByCode, joinPublic, myGroups, cleanCode, showCode, type Group } from '../../lib/groups';
import { useStore } from '../../lib/store';
import { useColors } from '../../lib/theme';
import { plural } from '../../lib/types';

export default function Groups() {
  const c = useColors();
  const { session } = useStore();
  const uid = session?.user.id;
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [code, setCode] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Group[]>([]);
  const [making, setMaking] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [priv, setPriv] = useState(true);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return setGroups([]);
    try { setGroups(await myGroups(uid)); setMsg(''); }
    catch { setGroups([]); setMsg("Groups aren't switched on yet."); }
  }, [uid]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { const t = setTimeout(() => findGroups(q).then(setFound).catch(() => setFound([])), 250); return () => clearTimeout(t); }, [q]);

  if (!session) return (
    <Screen><Card style={{ alignItems: 'center', gap: 12, paddingVertical: 36 }}>
      <Title size={30}>Your society's own ranking</Title>
      <Body muted style={{ textAlign: 'center', maxWidth: 460 }}>Make a group for your society, club or regular four-ball. Everyone's pins combine into a ranking just for the group, and you can see where each member has played.</Body>
      <Button title="Create an account" onPress={() => router.push('/auth?mode=signup')} />
    </Card></Screen>
  );

  const go = async (fn: () => Promise<string>) => {
    setBusy(true); setMsg('');
    try { const id = await fn(); await load(); router.push(`/group/${id}`); }
    catch (e: any) { setMsg(e?.message ?? 'Something went wrong.'); }
    finally { setBusy(false); }
  };
  const mineIds = new Set((groups ?? []).map(g => g.id));

  return (
    <Screen refreshing={false} onRefresh={load}>
      <Card style={{ gap: 4 }}>
        <Title size={30}>Groups</Title>
        <Body muted size={15}>Societies, clubs and regular four-balls, each with a ranking of its own.</Body>
        {groups === null ? <SkeletonRows n={3} /> : groups.length ? groups.map(g => (
          <Pressable key={g.id} onPress={() => router.push(`/group/${g.id}`)} accessibilityRole="button"
            style={({ pressed }) => ({ paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1, marginTop: 6 })}>
            <Serif size={20}>{g.name}</Serif>
            <Body muted size={14}>{plural(g.members ?? 1, 'member')}{g.is_private ? ' · private' : ' · public'}</Body>
          </Pressable>
        )) : <Body muted style={{ paddingVertical: 10 }}>You're not in any groups yet. Join one with a code, or start your own.</Body>}
      </Card>

      <Card style={{ gap: 10 }}>
        <Serif size={21}>Join a group</Serif>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <TextInput value={code} onChangeText={t => setCode(showCode(t))} placeholder="10-character code" placeholderTextColor={c.mut} autoCapitalize="characters" autoCorrect={false} maxLength={11}
            accessibilityLabel="Group code" style={{ flex: 1, minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 14, paddingHorizontal: 14, fontSize: 18, letterSpacing: 2, color: c.ink, backgroundColor: c.bg }} />
          <Button title="Join" disabled={cleanCode(code).length < 6} busy={busy} onPress={() => go(() => joinByCode(code))} />
        </View>
        <TextInput value={q} onChangeText={setQ} placeholder="Or find a public group by name" placeholderTextColor={c.mut} accessibilityLabel="Find a public group"
          style={{ minHeight: 46, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 16, color: c.ink, backgroundColor: c.bg }} />
        {found.map(g => (
          <View key={g.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
            <Pressable style={{ flex: 1 }} onPress={() => router.push(`/group/${g.id}`)}><Serif size={18}>{g.name}</Serif>{g.description ? <Body muted size={13}>{g.description}</Body> : null}</Pressable>
            {mineIds.has(g.id) ? <Body muted size={14}>Joined</Body> : <Button title="Join" style={{ paddingVertical: 8, minHeight: 0 }} onPress={() => go(() => joinPublic(g.id))} />}
          </View>
        ))}
      </Card>

      <Card style={{ gap: 10 }}>
        {making ? <>
          <Serif size={21}>Start a group</Serif>
          <Field label="Name" value={name} onChangeText={setName} maxLength={60} placeholder="e.g. Royal Troon Tuesday Society" returnKeyType="done" />
          <Field label="About (optional)" value={desc} onChangeText={setDesc} maxLength={280} placeholder="Who it's for, when you play" returnKeyType="done" />
          {/* Private is the default; whichever is chosen shows in green. */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {([[true, 'Private', 'People join with the group code'], [false, 'Public', 'Anyone can find it and join']] as [boolean, string, string][]).map(([v, l, d]) => (
              <Pressable key={l} onPress={() => setPriv(v)} accessibilityRole="radio" accessibilityState={{ checked: priv === v }}
                style={{ flex: 1, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: priv === v ? c.goodInk : c.line, backgroundColor: priv === v ? c.good : 'transparent', gap: 2 }}>
                <Body style={{ fontWeight: '700', color: priv === v ? c.goodInk : c.ink }}>{priv === v ? '✓ ' : ''}{l}</Body>
                <Body muted size={13}>{d}</Body>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Create group" disabled={name.trim().length < 2} busy={busy} onPress={() => go(() => createGroup(name, desc, priv))} />
            <Button kind="ghost" title="Cancel" onPress={() => setMaking(false)} />
          </View>
        </> : <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Body muted style={{ flex: 1, minWidth: 200 }}>Run a society or a regular game? Start a group and share its code.</Body>
          <Button title="Start a group" onPress={() => setMaking(true)} />
        </View>}
      </Card>
      {msg ? <Body muted>{msg}</Body> : null}
    </Screen>
  );
}
