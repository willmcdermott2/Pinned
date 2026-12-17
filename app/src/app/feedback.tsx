import Constants from 'expo-constants';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { Body, Button, Field, Title } from '../components/ui';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { useColors } from '../lib/theme';

export default function Feedback() {
  const c = useColors();
  const { session } = useStore();
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const send = async () => {
    setMsg(''); setBusy(true);
    try {
      const { error } = await supabase.from('feedback').insert({
        message: text.trim(), platform: Platform.OS,
        app_version: Constants.expoConfig?.version ?? null,
      });
      if (error) return setMsg("Couldn't send that. Check your connection and try again.");
      setSent(true);
    } finally { setBusy(false); }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: 'Send feedback' }} />
      <ScrollView contentContainerStyle={{ padding: 24, gap: 16, width: '100%', maxWidth: 560, alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
        <Title>Send feedback</Title>
        {!session ? <Body muted>Sign in to send feedback.</Body> : sent ? <View style={{ gap: 16 }}>
          <Body>Thanks, that's reached us. It really helps while pinned is being tested.</Body>
          <Button kind="ghost" title="Done" onPress={() => router.back()} />
        </View> : <>
          <Body muted>Something broken, confusing or missing? A course we've got wrong? Tell us here. On iPhone you can also take a screenshot in the TestFlight app and send it from there.</Body>
          <Field label="Your feedback" value={text} onChangeText={setText} maxLength={4000} multiline placeholder="What happened, and what did you expect?" style={{ minHeight: 140, textAlignVertical: 'top' }} />
          <Button title="Send" onPress={send} busy={busy} disabled={!text.trim()} />
          {msg ? <Body muted>{msg}</Body> : null}
        </>}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
