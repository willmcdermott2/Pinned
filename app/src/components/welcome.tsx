import { router, usePathname } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { useColors } from '../lib/theme';
import { FadeIn } from './fade';
import { Body, Button, Logo, Title } from './ui';

/** Shown once per launch, after the intro, to anyone who isn't signed in. */
export function Welcome({ active }: { active: boolean }) {
  const c = useColors();
  const path = usePathname();
  const [show, setShow] = useState(false);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!active || asked) return;
    setAsked(true);
    if (path.startsWith('/auth')) return;
    supabase.auth.getSession().then(({ data }) => { if (!data.session) setShow(true); }).catch(() => {});
  }, [active, asked, path]);
  if (!show) return null;
  const go = (mode?: 'signup' | 'signin') => { setShow(false); if (mode) router.push({ pathname: '/auth', params: { mode } }); };
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20,20,18,0.45)', zIndex: 1000, elevation: 20, justifyContent: 'flex-end', alignItems: 'center' }}>
      <Pressable accessibilityLabel="Close" onPress={() => go()} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <FadeIn style={{ width: '100%', maxWidth: 520 }}>
        <View style={{ backgroundColor: c.bg, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 28, paddingBottom: 44, gap: 12 }}>
          <Logo size={40} />
          <Title size={30}>Welcome to pinned</Title>
          <Body muted>Pin the courses you've played, rank them against each other, and help decide the golfers' Top 100. An account keeps your pins on every device.</Body>
          <Button title="Create an account" onPress={() => go('signup')} style={{ marginTop: 8 }} />
          <Button title="I already have one" kind="ghost" onPress={() => go('signin')} />
          <Body muted size={14} style={{ textAlign: 'center', textDecorationLine: 'underline', paddingTop: 4 }} onPress={() => go()}>Look around first</Body>
        </View>
      </FadeIn>
    </View>
  );
}
