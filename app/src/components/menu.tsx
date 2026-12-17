import { router, type Href } from 'expo-router';
import { Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Notice } from '../lib/social';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { useColors } from '../lib/theme';
import { nameOf } from '../lib/types';
import { Body, Logo, Serif } from './ui';

export function MenuButton({ open, onOpen }: { open: boolean; onOpen: () => void }) {
  const c = useColors();
  const { unread } = useStore();
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={unread ? `Menu, ${unread} new notifications` : 'Menu'} accessibilityState={{ expanded: open }}
      style={({ pressed }) => ({ padding: 4, borderRadius: 12, opacity: pressed ? 0.7 : 1 })}>
      <Logo size={38} />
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
  const feel = n.band === 'loved' ? 'loved' : n.band === 'fine' ? 'thought it was fine at' : "didn't like";
  return `${who} pinned ${courseName(n.courseId!)} and ${feel === 'thought it was fine at' ? 'thought it was fine' : feel + ' it'}`;
}
const ago = (iso: string) => {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
};

export function Menu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { session, profile, social, unread, markSeen, course } = useStore();
  const go = (href: Href) => { onClose(); router.push(href); };
  const close = () => { markSeen(); onClose(); };

  const shortcuts: [string, Href, string?][] = session ? [
    ['Pin a course', '/pin'],
    ['Add a photo', '/add-photo'],
    ['Friends', '/friends', social.incoming.length ? String(social.incoming.length) : undefined],
    ['My profile', '/profile'],
    ['My courses', '/'],
    ['Top 100', '/world'],
  ] : [['Sign in', '/auth'], ['Create an account', '/auth?mode=signup'], ['Top 100', '/world'], ['Photos', '/photos']];

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <Pressable onPress={close} accessibilityLabel="Close menu" style={{ flex: 1, backgroundColor: 'rgba(20,20,18,0.18)' }}>
        <Pressable onPress={() => {}} style={{ position: 'absolute', top: insets.top + 12, left: 12, width: Math.min(360, width - 24), maxHeight: height - insets.top - 40,
          backgroundColor: c.card, borderRadius: 22, borderWidth: 1, borderColor: c.line, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}>
          <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Logo size={30} />
              <View style={{ flex: 1 }}>
                <Serif size={20}>{session ? nameOf(profile) : 'pinned'}</Serif>
                {session && profile?.display_name ? <Body muted size={13}>@{profile.username}</Body> : null}
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {shortcuts.map(([label, href, badge]) => (
                <Pressable key={label} onPress={() => go(href)} accessibilityRole="button"
                  style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 14, borderRadius: 14, backgroundColor: c.bg, opacity: pressed ? 0.7 : 1 })}>
                  <Text style={{ color: c.ink, fontSize: 15, fontWeight: '500' }}>{label}</Text>
                  {badge ? <View style={{ backgroundColor: c.meh, borderRadius: 9, minWidth: 18, height: 18, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{badge}</Text></View> : null}
                </Pressable>
              ))}
            </View>
            {session ? <>
              <Serif size={18} style={{ marginTop: 4 }}>Notifications{unread ? ` · ${unread} new` : ''}</Serif>
              {social.notices.length ? social.notices.slice(0, 12).map(n => (
                <Pressable key={n.key} accessibilityRole="button"
                  onPress={() => go(n.kind === 'pinned' ? `/course/${n.courseId}` : n.kind === 'request' ? '/friends' : `/golfer/${n.who.username}`)}
                  style={({ pressed }) => ({ flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 8, backgroundColor: n.at > '' && unread && social.notices.indexOf(n) < unread ? c.meh : 'transparent' }} />
                  <Body size={14} style={{ flex: 1 }}>{noticeText(n, id => course(id).name)}</Body>
                  <Body muted size={12}>{ago(n.at)}</Body>
                </Pressable>
              )) : <Body muted size={14}>Nothing yet. Friend requests, and courses your friends pin, show up here.</Body>}
              <Pressable onPress={() => { onClose(); supabase.auth.signOut(); }} accessibilityRole="button" style={{ paddingVertical: 6 }}>
                <Text style={{ color: c.mut, fontSize: 14 }}>Sign out</Text>
              </Pressable>
            </> : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
