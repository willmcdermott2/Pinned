import { useEffect, useState } from 'react';
import { inviteLink } from '../lib/invites';
import { Linking, Platform, Pressable, Share, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { tap } from '../lib/feel';
import { serif, serifItalic, useColors } from '../lib/theme';
import { Avatar } from './avatar';
import { Logo } from './ui';

/** Invite people you play with: your link, quick ways to send it, and a QR code for the clubhouse. */
export function InviteCard({ profile }: { profile: { username: string; display_name?: string | null; avatar_path?: string | null } | null }) {
  const c = useColors();
  const [qr, setQr] = useState(false);
  const [msg, setMsg] = useState('');
  // The link carries your invite code: whoever signs up through it becomes your friend straight away.
  const [url, setUrl] = useState('');
  useEffect(() => { if (profile) inviteLink(profile.username).then(setUrl, () => {}); }, [profile?.username]);
  if (!profile || !url) return null;
  const text = `I'm ranking the golf courses I've played on pinned. Join me and we'll be friends on there straight away: ${url}`;
  const shown = url.replace(/^https?:\/\//, '').replace(/\?invite=.*$/, '');
  const web = Platform.OS === 'web';

  const open = (u: string) => { tap(); Linking.openURL(u).catch(() => setMsg("Couldn't open that app.")); };
  const copy = async () => {
    tap();
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    if (web && nav?.clipboard) { await nav.clipboard.writeText(url); setMsg('Link copied.'); }
    else await Share.share({ message: text }).catch(() => {});
  };
  const more = async () => {
    tap();
    const nav: any = typeof navigator !== 'undefined' ? navigator : null;
    try { if (web && nav?.share) await nav.share({ title: 'pinned', text, url }); else if (!web) await Share.share({ message: text }); else await copy(); } catch { /* closed */ }
  };
  const Btn = ({ label, onPress, strong }: { label: string; onPress: () => void; strong?: boolean }) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexGrow: 1, minWidth: 96, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center',
      backgroundColor: strong ? c.bg : 'transparent', borderWidth: 1, borderColor: strong ? c.bg : 'rgba(255,255,255,0.28)', opacity: pressed ? 0.75 : 1 })}>
      <Text style={{ color: strong ? c.ink : c.bg, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ backgroundColor: c.ink, borderRadius: 24, padding: 22, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar who={profile} size={46} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontFamily: serifItalic, fontSize: 16, color: c.bg, opacity: 0.7 }}>Golf's better with company</Text>
          <Text style={{ fontFamily: serif, fontSize: 28, lineHeight: 32, color: c.bg }}>Invite your playing partners</Text>
        </View>
      </View>
      <Text style={{ color: c.bg, opacity: 0.8, fontSize: 15, lineHeight: 22 }}>Send them your link. When they join through it you're friends straight away, so you'll see each other's rankings, tag each other in rounds and plan trips together.</Text>
      <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel="Copy your invite link"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14, backgroundColor: 'rgba(255,255,255,0.08)' }}>
        <Text numberOfLines={1} style={{ flex: 1, color: c.bg, fontSize: 15 }}>{shown}</Text>
        <Text style={{ color: c.bg, fontSize: 13, fontWeight: '700', opacity: 0.85 }}>{web ? 'COPY' : 'SHARE'}</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn label="WhatsApp" strong onPress={() => open(web ? `https://wa.me/?text=${encodeURIComponent(text)}` : `whatsapp://send?text=${encodeURIComponent(text)}`)} />
        {!web ? <Btn label="Messages" onPress={() => open(`sms:${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(text)}`)} /> : null}
        <Btn label="More…" onPress={more} />
        <Btn label={qr ? 'Hide QR' : 'QR code'} onPress={() => { tap(); setQr(!qr); }} />
      </View>
      {qr ? (
        <View style={{ alignItems: 'center', gap: 10 }}>
          <View style={{ backgroundColor: '#fdfcf8', padding: 16, borderRadius: 18 }}>
            <QRCode value={url} size={188} color="#1d1d1a" backgroundColor="#fdfcf8" />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Logo size={18} color={c.bg} /><Text style={{ color: c.bg, opacity: 0.75, fontSize: 13 }}>Scan at the 19th hole to join and add you</Text></View>
        </View>
      ) : null}
      {msg ? <Text style={{ color: c.bg, opacity: 0.8, fontSize: 14 }}>{msg}</Text> : null}
    </View>
  );
}
