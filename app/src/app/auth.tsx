import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text } from 'react-native';
import { Body, Button, Field, Title } from '../components/ui';
import { supabase } from '../lib/supabase';
import { useColors } from '../lib/theme';

export default function Auth() {
  const c = useColors();
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const up = mode === 'signup';

  async function submit() {
    setMsg(''); setBusy(true);
    try {
      if (up) {
        const u = username.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,20}$/.test(u)) return setMsg('Usernames are 3 to 20 lowercase letters, numbers or underscores.');
        if (password.length < 8) return setMsg('Use at least 8 characters for your password.');
        const { data: taken } = await supabase.from('profiles').select('id').eq('username', u).maybeSingle();
        if (taken) return setMsg('That username is taken. Try another.');
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(), password,
          options: { data: { username: u }, emailRedirectTo: Platform.OS === 'web' ? window.location.origin : 'pinned://' },
        });
        if (error) return setMsg(error.message);
        if (!data.session) { setMode('signin'); return setMsg(`Check ${email.trim()} for a link to confirm your account, then sign in here.`); }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) return setMsg(error.message === 'Email not confirmed' ? 'Confirm your email first: check your inbox for the link.' : error.message);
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
        <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
        <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType={up ? 'newPassword' : 'password'} onSubmitEditing={submit} />
        <Button title={up ? 'Create account' : 'Sign in'} onPress={submit} busy={busy} disabled={!email || !password} />
        {msg ? <Body muted>{msg}</Body> : null}
        <Pressable onPress={() => { setMode(up ? 'signin' : 'signup'); setMsg(''); }} accessibilityRole="button" style={{ paddingVertical: 8 }}>
          <Text style={{ color: c.ink, fontSize: 15 }}>{up ? 'Already have an account? ' : 'New to pinned? '}<Text style={{ fontWeight: '700', textDecorationLine: 'underline' }}>{up ? 'Sign in' : 'Create an account'}</Text></Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
