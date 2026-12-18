import { Stars } from './stars';
import { router, type Href } from 'expo-router';
import { PRIVACY_URL } from '../lib/links';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Linking, Modal, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Notice } from '../lib/social';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { setThemePref, useColors, useThemePref, type ThemePref } from '../lib/theme';
import { nameOf } from '../lib/types';
import { Body, Logo, Serif } from './ui';
import { Avatar } from './avatar';
import { useWrappedOpen } from '../lib/wrappedwindow';

export function MenuButton({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  const c = useColors();
  const { unread } = useStore();
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={unread ? `Menu, ${unread} new notifications` : 'Menu'} accessibilityState={{ expanded: open }}
      style={({ pressed }) => ({ padding: 4, borderRadius: 12, opacity: pressed ? 0.7 : 1 })}>
      <Logo size={44} />
      {unread > 0 && <View style={{ position: 'absolute', top: 2, right: 0, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: c.meh, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.bg }}>
        <Text style={{ color: '#fff', fontSize: 10, fontWeight: '700' }}>{unread > 9 ? '9+' : unread}</Text>
      </View>}
    </Pressable>
  );
}

function noticeText(n: Notice, courseName: (id: string) => string) {
  const who = nameOf(n.who);
  if (n.kind === 'request') return `${who} wants to be friends`;
  if (n.kind === 'accepted') return `${who} accepted your friend request`;
  const quote = n.text ? `: “${n.text.length > 60 ? n.text.slice(0, 57) + '…' : n.text}”` : '';
  if (n.kind === 'tag') return `${who} tagged you in a round at ${courseName(n.courseId!)}. Tap to rank it`;
  if (n.kind === 'comment') return `${who} commented on your review of ${courseName(n.courseId!)}${quote}`;
  if (n.kind === 'reply') return `${who} replied in a thread on ${courseName(n.courseId!)}${quote}`;
  const feel = n.band === 'loved' ? 'loved' : n.band === 'fine' ? 'thought it was fine at' : "didn't like";
  return `${who} pinned ${courseName(n.courseId!)} and ${feel === 'thought it was fine at' ? 'thought it was fine' : feel + ' it'}`;
}
const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

// Lets a swipe anywhere open the menu of the screen in view. Off until the opening screen has gone,
// so a swipe while pinned loads does nothing.
const openers = new Set<() => void>();
let enabled = false;
export const setMenuEnabled = (on: boolean) => { enabled = on; };
export const onOpenMenu = (f: () => void) => { openers.add(f); return () => { openers.delete(f); }; };
export const openMenu = () => { if (enabled) openers.forEach(f => f()); };

export function Menu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { session, profile, social, unread, markSeen, course } = useStore();
  const W = Math.min(330, width * 0.86);
  const theme = useThemePref();
  const wrapped = useWrappedOpen();
  const x = useRef(new Animated.Value(-W)).current;
  const [shown, setShown] = useState(open);

  useEffect(() => {
    if (open) { setShown(true); Animated.timing(x, { toValue: 0, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start(); }
    else Animated.timing(x, { toValue: -W, duration: 180, easing: Easing.in(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start(() => setShown(false));
  }, [open, W, x]);

  const close = () => { markSeen(); onClose(); };
  const go = (href: Href) => { close(); router.push(href); };
  const fade = x.interpolate({ inputRange: [-W, 0], outputRange: [0, 1] });

  const nav: [string, Href, string?][] = session ? [
    ['My profile', '/profile'],
    ['Home', '/'],
    ['Friends feed', '/feed'],
    ['Top 100', '/world'],
    ['Map', '/map'],
    ['Bucket list', '/bucket'],
    ['Course feed', '/course-feed'],
    ['Groups', '/groups'],
    ['Friends', '/friends', social.incoming.length ? String(social.incoming.length) : undefined],
    ['Leaderboards', '/leaderboards'],
    ['Gallery', '/photos'],
    ...(wrapped.open ? [[`Wrapped ${new Date().getFullYear()}`, '/wrapped'] as [string, Href]] : []),
    ['Hidden gems', '/gems'],
  ] : [['Home', '/'], ['Top 100', '/world'], ['Map', '/map'], ['Hidden gems', '/gems'], ['Gallery', '/photos']];

  const Row = ({ label, onPress, badge, strong }: { label: string; onPress: () => void; badge?: string; strong?: boolean }) => (
    <Pressable onPress={onPress} accessibilityRole="button"
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12, backgroundColor: pressed ? c.bg : 'transparent' })}>
      <Text style={{ color: c.ink, fontSize: 17, fontWeight: strong ? '600' : '400' }}>{label}</Text>
      {badge ? <View style={{ backgroundColor: c.meh, borderRadius: 10, minWidth: 20, height: 20, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{badge}</Text></View> : null}
    </Pressable>
  );

  return (
    <Modal visible={shown} transparent animationType="none" onRequestClose={close}>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(20,20,18,0.28)', opacity: fade }}>
        <Pressable onPress={close} accessibilityLabel="Close menu" style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View accessibilityViewIsModal style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: W, backgroundColor: c.card, transform: [{ translateX: x }],
        borderRightWidth: 1, borderRightColor: c.line, shadowColor: '#000', shadowOpacity: 0.14, shadowRadius: 24, shadowOffset: { width: 6, height: 0 }, elevation: 12 }}>
        <ScrollView contentContainerStyle={{ paddingTop: insets.top + 18, paddingBottom: insets.bottom + 24, paddingHorizontal: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, marginBottom: 14 }}>
            {session && profile?.avatar_path ? <Avatar who={profile} size={44} /> : <Logo size={44} />}
            <View style={{ flex: 1 }}>
              <Serif size={22}>{session ? nameOf(profile) : 'pinned'}{session ? <Stars userId={profile?.id} size={16} /> : null}</Serif>
              {session && profile?.display_name ? <Body muted size={13}>@{profile.username}</Body> : null}
              {session && profile?.home_course ? <Body muted size={13} numberOfLines={1}>{course(profile.home_course).name}</Body> : null}
            </View>
            <Pressable onPress={close} accessibilityLabel="Close menu" hitSlop={12}><Text style={{ fontSize: 24, color: c.mut }}>×</Text></Pressable>
          </View>
          {session ? <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 4, marginBottom: 10 }}>
            <Pressable onPress={() => go('/pin')} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 999, backgroundColor: c.accent, opacity: pressed ? 0.8 : 1 })}>
              <Text style={{ color: c.onAccent, fontWeight: '600', fontSize: 15 }}>Pin a course</Text>
            </Pressable>
            <Pressable onPress={() => go('/onboard')} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, alignItems: 'center', paddingVertical: 12, borderRadius: 999, borderWidth: 1, borderColor: c.line, opacity: pressed ? 0.7 : 1 })}>
              <Text style={{ color: c.ink, fontWeight: '600', fontSize: 15 }}>Add several</Text>
            </Pressable>
          </View> : null}
          {nav.map(([label, href, badge]) => <Row key={label} label={label} badge={badge} onPress={() => go(href)} />)}
          {session ? <>
            <View style={{ height: 1, backgroundColor: c.line, marginVertical: 12 }} />
            <Serif size={18} style={{ paddingHorizontal: 12, marginBottom: 4 }}>Notifications{unread ? ` · ${unread} new` : ''}</Serif>
            {social.notices.length ? social.notices.slice(0, 15).map((n, i) => (
              <Pressable key={n.key} accessibilityRole="button"
                onPress={() => go(n.kind === 'tag' ? `/pin?course=${n.courseId}&tag=${n.tagId}${n.playedOn ? `&date=${n.playedOn}` : ''}` : n.kind === 'comment' || n.kind === 'reply' ? `/course/${n.courseId}?review=${n.reviewUser}` : n.kind === 'pinned' ? `/course/${n.courseId}` : n.kind === 'request' ? '/friends' : `/golfer/${n.who.username}`)}
                style={({ pressed }) => ({ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: pressed ? c.bg : 'transparent' })}>
                <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 8, backgroundColor: i < unread ? c.meh : 'transparent' }} />
                <Body size={14} style={{ flex: 1 }}>{noticeText(n, id => course(id).name)}</Body>
                <Body muted size={12}>{ago(n.at)}</Body>
              </Pressable>
            )) : <Body muted size={14} style={{ paddingHorizontal: 12 }}>Nothing yet. Friend requests, comments on your reviews and courses your friends pin show up here.</Body>}
            <View style={{ height: 1, backgroundColor: c.line, marginVertical: 12 }} />
            <Row label="Send feedback" onPress={() => go('/feedback')} />
            <Row label="Sign out" onPress={() => { close(); supabase.auth.signOut(); }} />
          </> : <>
            <View style={{ height: 1, backgroundColor: c.line, marginVertical: 12 }} />
            <Row label="Sign in" strong onPress={() => go('/auth')} />
            <Row label="Create an account" onPress={() => go('/auth?mode=signup')} />
          </>}
          <View style={{ height: 1, backgroundColor: c.line, marginVertical: 12 }} />
          <Body muted size={13} style={{ paddingHorizontal: 12, marginBottom: 6 }}>Appearance</Body>
          <View style={{ flexDirection: 'row', marginHorizontal: 8, borderRadius: 999, borderWidth: 1, borderColor: c.line, padding: 3 }}>
            {(['light', 'system', 'dark'] as ThemePref[]).map(t => (
              <Pressable key={t} onPress={() => setThemePref(t)} accessibilityRole="button" accessibilityState={{ selected: theme === t }}
                style={{ flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: 999, backgroundColor: theme === t ? c.accent : 'transparent' }}>
                <Text style={{ color: theme === t ? c.onAccent : c.ink, fontSize: 14, fontWeight: '500' }}>{t === 'system' ? 'Auto' : t === 'light' ? 'Light' : 'Dark'}</Text>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => Linking.openURL(PRIVACY_URL)} accessibilityRole="link" style={{ paddingHorizontal: 12, paddingTop: 18 }}>
            <Body muted size={13} style={{ textDecorationLine: 'underline' }}>Privacy policy</Body>
          </Pressable>
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}
