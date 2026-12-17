import { router, Stack } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { Body, Button, Field, Serif, Title } from '../components/ui';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { serifItalic, useColors } from '../lib/theme';
import { where } from '../lib/types';
import { Avatar } from '../components/avatar';
import { pickAvatar, removeAvatar } from '../lib/avatars';
import { deleteMyAccount } from '../lib/account';

export default function EditProfile() {
  const c = useColors();
  const { session, profile, courses, course, reload } = useStore();
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [hcp, setHcp] = useState('');
  const [home, setHome] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const askDelete = () => {
    if (!session) return;
    const go = async () => {
      setDeleting(true); setMsg('');
      try { await deleteMyAccount(session.user.id); router.dismissAll(); }
      catch { setMsg("Couldn't delete your account. Check your connection and try again."); }
      finally { setDeleting(false); }
    };
    const warn = 'This removes your profile, pins, reviews, rounds, photos and friends for good. It cannot be undone.';
    if (Platform.OS === 'web') { if (window.confirm(`Delete your account?\n\n${warn}`)) go(); return; }
    Alert.alert('Delete your account?', warn, [{ text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: go }]);
  };
  const changePhoto = async () => {
    if (!session) return;
    setPhotoBusy(true); setMsg('');
    try { if (await pickAvatar(session.user.id, profile?.avatar_path)) await reload(); }
    catch (e: any) { setMsg(String(e?.message ?? '').toLowerCase().includes('bucket') ? "Profile photos aren't switched on yet." : "Couldn't save that photo."); }
    finally { setPhotoBusy(false); }
  };
  const dropPhoto = async () => {
    if (!session) return;
    setPhotoBusy(true);
    try { await removeAvatar(session.user.id, profile?.avatar_path); await reload(); } catch { setMsg("Couldn't remove the photo."); } finally { setPhotoBusy(false); }
  };

  useEffect(() => {
    if (!profile) return;
    setName(profile.display_name ?? ''); setUsername(profile.username); setBio(profile.bio ?? '');
    setHcp(profile.handicap != null ? String(profile.handicap) : ''); setHome(profile.home_course ?? null);
  }, [profile]);

  const matches = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return ql.length < 2 ? [] : [...courses.values()].filter(x => `${x.name} ${where(x)}`.toLowerCase().includes(ql)).slice(0, 8);
  }, [q, courses]);

  if (!session || !profile) return <View style={{ padding: 24 }}><Body muted>Sign in to edit your profile.</Body></View>;

  const save = async () => {
    setMsg('');
    const u = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(u)) return setMsg('Usernames are 3 to 20 lowercase letters, numbers or underscores.');
    let handicap: number | null = null;
    if (hcp.trim()) {
      const t = hcp.trim().replace(/^\+/, '-');
      handicap = Number(t);
      if (!Number.isFinite(handicap) || handicap < -10 || handicap > 54) return setMsg('Handicap should be between +10 and 54. Write plus handicaps like +2.');
      handicap = Math.round(handicap * 10) / 10;
    }
    setBusy(true);
    try {
      if (u !== profile.username) {
        const { data: taken } = await supabase.from('profiles').select('id').eq('username', u).maybeSingle();
        if (taken) return setMsg('That username is taken. Try another.');
      }
      const { error } = await supabase.from('profiles')
        .update({ display_name: name.trim() || null, username: u, bio: bio.trim() || null, home_course: home, handicap })
        .eq('id', profile.id);
      if (error) return setMsg(error.message.includes('handicap') ? "Handicaps aren't switched on yet. Clear that box to save the rest." : error.message);
      await reload();
      router.back();
    } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: 'Your profile' }} />
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Title>Your profile</Title>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <Pressable onPress={changePhoto} accessibilityRole="button" accessibilityLabel="Change profile photo"><Avatar who={profile} size={84} /></Pressable>
          <View style={{ gap: 6 }}>
            <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={changePhoto}>{photoBusy ? 'Saving…' : profile?.avatar_path ? 'Change photo' : 'Add a photo'}</Body>
            {profile?.avatar_path && !photoBusy ? <Body muted size={14} style={{ textDecorationLine: 'underline' }} onPress={dropPhoto}>Remove</Body> : null}
          </View>
        </View>
        <Field label="Name" value={name} onChangeText={setName} maxLength={60} placeholder="How friends know you" textContentType="name" />
        <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} maxLength={20} />
        <View style={{ gap: 6 }}>
          {home && !q ? <>
            <Body style={{ fontWeight: '600', fontSize: 15 }}>Home club</Body>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderColor: c.line, borderRadius: 14, padding: 12, backgroundColor: c.card }}>
              <View style={{ flex: 1 }}><Serif size={17}>{course(home).name}</Serif><Body muted size={13}>{where(course(home))}</Body></View>
              <Body muted size={14} style={{ textDecorationLine: 'underline' }} onPress={() => setHome(null)}>Remove</Body>
            </View>
          </> : <Field label="Home club" value={q} onChangeText={setQ} placeholder="Search for your club" />}
          {matches.map(m => (
            <Pressable key={m.id} onPress={() => { setHome(m.id); setQ(''); }} accessibilityRole="button" style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
              <Serif size={17}>{m.name}</Serif><Body muted size={13}>{where(m)}</Body>
            </Pressable>
          ))}
          {home && !q ? null : <Body muted size={13}>Shown on your profile, and saved when you tap Save.</Body>}
        </View>
        <View style={{ gap: 6 }}>
          <Body style={{ fontWeight: '600', fontSize: 15 }}>Handicap index</Body>
          <View style={{ minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 14, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: c.card }}>
            <Body muted style={{ fontFamily: serifItalic }}>Coming soon, verified through England Golf</Body>
          </View>
          <Body muted size={13}>Rankings by handicap will only use verified handicaps, so they can be trusted.</Body>
        </View>
        <Field label="About you" value={bio} onChangeText={setBio} maxLength={280} multiline submitBehavior="blurAndSubmit" returnKeyType="done" placeholder="Favourite links, the course you'd play every day…" style={{ minHeight: 90, textAlignVertical: 'top' }} />
        <Button title="Save" onPress={save} busy={busy} />
        {msg ? <Body muted>{msg}</Body> : null}
        <Button kind="ghost" title="See my public page" onPress={() => router.push(`/golfer/${profile.username}`)} />
        <View style={{ height: 1, backgroundColor: c.line, marginTop: 24 }} />
        <Body muted size={14}>Deleting your account removes everything you've added to pinned. Comments you've left stay, but no longer show who wrote them.</Body>
        <Pressable onPress={askDelete} disabled={deleting} accessibilityRole="button" style={{ paddingVertical: 8 }}>
          <Body size={15} style={{ color: c.meh, fontWeight: '600' }}>{deleting ? 'Deleting…' : 'Delete my account'}</Body>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
