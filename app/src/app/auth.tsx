import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Chip } from '../components/ui';
import { pendingInvite } from '../lib/invites';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Body, Button, Field, Title } from '../components/ui';
import { PRIVACY_URL } from '../lib/links';
import { supabase } from '../lib/supabase';
import { useColors } from '../lib/theme';

const HEARD = ['A friend or playing partner', 'My golf club', 'Instagram', 'TikTok', 'Facebook', 'X (Twitter)', 'YouTube', 'A podcast', 'Searching online', 'The App Store', 'Somewhere else'];

export default function Auth() {
  const c = useColors();
  const params = useLocalSearchParams<{ mode?: string }>();
  const [mode, setMode] = useState<'signup' | 'signin'>(params.mode === 'signup' ? 'signup' : 'signin');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const up = mode === 'signup';
  // Where they heard about pinned, for anyone who didn't come through a friend's invite link.
  const [invited, setInvited] = useState(false);
  const [heard, setHeard] = useState('');
  const [heardOther, setHeardOther] = useState('');
  useEffect(() => { pendingInvite().then(c => setInvited(!!c)); }, []);
  const heardFrom = invited ? 'Invited by a friend' : heard === 'Somewhere else' ? (heardOther.trim() ? `Other: ${heardOther.trim()}` : 'Somewhere else') : heard;

  async function submit() {
    setMsg(''); setBusy(true);
    try {
      if (up) {
        const u = username.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(u)) return setMsg('Usernames are 3 to 20 lowercase letters, numbers or underscores.');
        if (password.length < 8) return setMsg('Use at least 8 characters for your password.');
        if (!heardFrom) return setMsg('Let us know where you heard about pinned.');
        const { data: taken } = await supabase.from('profiles').select('id').eq('username', u).maybeSingle();
        if (taken) return setMsg('That username is taken. Try another.');
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { data: { username: u, heard_from: heardFrom }, emailRedirectTo: Platform.OS === 'web' ? window.location.origin : 'pinned://' },
        });
        if (error) return setMsg(error.message);
        if (!data.session) { setMode('signin'); return setMsg(`Check ${email.trim()} for a link to confirm your account, then sign in here.`); }
      } else {
        let login = email.trim();
        if (!login.includes('@')) {
          const { data: found, error: e } = await supabase.rpc('login_email', { p_username: login, p_password: password });
          if (e || !found) return setMsg(e ? 'Signing in with a username isn\'t ready yet. Use your email for now.' : 'That username and password don\'t match. Check both, or use your email.');
          login = String(found);
        }
        const { error } = await supabase.auth.signInWithPassword({ email: login, password });
        if (error) return setMsg(error.message === 'Email not confirmed' ? 'Confirm your email first: check your inbox for the link.'
          : error.message === 'Invalid login credentials' ? 'That email and password don\'t match. No account yet? Create one below.' : error.message);
      }
      router.back();
    } finally { setBusy(false); }
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16, width: '100%', maxWidth: 520, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <Title>{up ? 'Create your account' : 'Welcome back'}</Title>
        <Body muted>{up ? 'Your pins, reviews and photos follow you to any device.' : 'Sign in to pin courses.'}</Body>
        {up && <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} placeholder="lowercase, 3 to 20 letters" maxLength={20} textContentType="username" />}
        <Field label={up ? 'Email' : 'Email or username'} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType={up ? 'email-address' : 'default'} textContentType={up ? 'emailAddress' : 'username'} autoComplete={up ? 'email' : 'username'} />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType={up ? 'newPassword' : 'password'} onSubmitEditing={submit} />
        {up && !invited ? <View style={{ gap: 8 }}>
          <Text style={{ fontWeight: '600', fontSize: 15, color: c.ink }}>Where did you hear about pinned?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {HEARD.map(h => <Chip key={h} label={h} on={heard === h} onPress={() => setHeard(h)} />)}
          </View>
          {heard === 'Somewhere else' ? <Field label="Where?" value={heardOther} onChangeText={setHeardOther} maxLength={100} placeholder="Optional" /> : null}
        </View> : null}
        <Button title={up ? 'Create account' : 'Sign in'} onPress={submit} busy={busy} disabled={!email || !password} />
        {msg ? <Body muted>{msg}</Body> : null}
        {up ? <Body muted size={13}>By creating an account you agree to how we use your data, set out in our <Text style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL(PRIVACY_URL)}>privacy policy</Text>.</Body> : null}
        <Pressable onPress={() => { setMode(up ? 'signin' : 'signup'); setMsg(''); }} accessibilityRole="button" style={{ paddingVertical: 8 }}>
          <Text style={{ color: c.ink, fontSize: 15 }}>{up ? 'Already have an account? ' : "Don't have an account yet? "}<Text style={{ fontWeight: '700', textDecorationLine: 'underline' }}>{up ? 'Sign in' : 'Create one'}</Text></Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
