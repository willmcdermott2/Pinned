import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { useColors } from '../lib/theme';
import { Menu, MenuButton } from './menu';
import { Body, Button, Title } from './ui';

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

export function Header({ compact }: { compact?: boolean } = {}) {
  const c = useColors();
  const { session, error, markSeen } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <MenuButton open={open} onOpen={() => setOpen(true)} />
        <Menu open={open} onClose={() => { markSeen(); setOpen(false); }} />
        <Title size={40} style={{ flexGrow: 1 }}>pinned</Title>
        {session ? null : (
          <Pressable onPress={() => router.push('/auth')} accessibilityRole="button" style={{ padding: 8 }}>
            <Text style={{ color: c.ink, fontSize: 15, fontWeight: '600' }}>Sign in</Text>
          </Pressable>
        )}
        <Button title="Pin a course" onPress={() => router.push(session ? '/pin' : '/auth')} />
      </View>
      {compact ? null : <Body muted>Pin the courses you've played. The world list is decided by golfers, not panels.</Body>}
      {error ? <Body muted style={{ backgroundColor: c.card, padding: 12, borderRadius: 14 }}>Couldn't reach pinned: {error}</Body> : null}
    </View>
  );
}
