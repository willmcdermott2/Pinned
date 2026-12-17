import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { useColors } from '../lib/theme';
import { Body, Button, Logo, Title } from './ui';

export function Screen({ children, refreshing, onRefresh }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  const c = useColors();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: 60, width: '100%', maxWidth: 1100, alignSelf: 'center', gap: 18 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
        keyboardShouldPersistTaps="handled">
        <Header />
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function Header() {
  const c = useColors();
  const { session, profile, error } = useStore();
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Logo size={38} />
        <Title size={40} style={{ flexGrow: 1 }}>pinned</Title>
        {session ? (
          <Pressable onPress={() => supabase.auth.signOut()} accessibilityRole="button" style={{ padding: 8 }}>
            <Text style={{ color: c.mut, fontSize: 15 }}>@{profile?.username ?? ''} · Sign out</Text>
          </Pressable>
        ) : (
          <Pressable onPress={() => router.push('/auth')} accessibilityRole="button" style={{ padding: 8 }}>
            <Text style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>Sign in</Text>
          </Pressable>
        )}
        <Button title="Pin a course" onPress={() => router.push(session ? '/pin' : '/auth')} />
      </View>
      <Body muted>Pin the courses you've played. The world list is decided by golfers, not panels.</Body>
      {error ? <Body muted style={{ backgroundColor: c.card, padding: 12, borderRadius: 14 }}>Couldn't reach pinned: {error}</Body> : null}
    </View>
  );
}
