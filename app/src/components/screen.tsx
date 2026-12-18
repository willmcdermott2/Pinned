import { router, useIsFocused, usePathname } from 'expo-router';
import { useEffect, useMemo, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { PanResponder, Pressable, RefreshControl, ScrollView, Text, View, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useStore } from '../lib/store';
import { useColors } from '../lib/theme';
import { Menu, MenuButton, onOpenMenu, openMenu } from './menu';
import { Body, Button, Title } from './ui';

/** A swipe to the right anywhere inside opens the menu (horizontal scrollers inside keep their own swipes). */
export function SwipeMenu({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dx > 18 && Math.abs(g.dy) < g.dx * 0.5,
    onPanResponderRelease: (_, g) => { if (g.dx > 60 || g.vx > 0.5) openMenu(); },
    onPanResponderTerminationRequest: () => true,
  }), []);
  return <View style={style ?? { flex: 1 }} {...pan.panHandlers}>{children}</View>;
}

export function Screen({ children, refreshing, onRefresh, scrollRef }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void; scrollRef?: RefObject<ComponentRef<typeof ScrollView> | null> }) {
  const c = useColors();
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: c.bg }}>
      <SwipeMenu>
      <ScrollView ref={scrollRef} contentContainerStyle={{ padding: 20, paddingBottom: 60, width: '100%', maxWidth: 1100, alignSelf: 'center', gap: 18 }}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
        keyboardShouldPersistTaps="handled">
        <Header />
        {children}
      </ScrollView>
      </SwipeMenu>
    </SafeAreaView>
  );
}

export function Header({ compact }: { compact?: boolean } = {}) {
  const c = useColors();
  const { session, error, markSeen } = useStore();
  const [open, setOpen] = useState(false);
  const focused = useIsFocused();
  const path = usePathname();
  useEffect(() => (focused ? onOpenMenu(() => setOpen(true)) : undefined), [focused]);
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
      {compact || path !== '/' ? null : <Body muted>Pin the courses you've played. The Top 100 list is decided by golfers.</Body>}
      {error ? <Body muted style={{ backgroundColor: c.card, padding: 12, borderRadius: 14 }}>Couldn't reach pinned: {error}</Body> : null}
    </View>
  );
}
