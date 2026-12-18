import { forwardRef, useRef, useState, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { shareCard } from '../lib/share';
import { useStore } from '../lib/store';
import { serif, serifItalic, serifMed, useColors } from '../lib/theme';
import { Body, Button, Logo } from './ui';

/** A 4:5 card (1080×1350 when shared): the right shape for Instagram posts and WhatsApp. */
export const CardFrame = forwardRef<any, { children: ReactNode; title: string; kicker?: string }>(function CardFrame({ children, title, kicker }, ref) {
  const c = { bg: '#f4f1ea', ink: '#1d1d1a', mut: '#66645d', line: '#e3dfd4' };  // always the light look, whatever the phone's theme
  return (
    <View ref={ref} collapsable={false} style={{ width: 360, height: 450, backgroundColor: c.bg, padding: 26, justifyContent: 'space-between' }}>
      <View style={{ gap: 2 }}>
        {kicker ? <Text style={{ fontFamily: serifItalic, fontSize: 15, color: c.mut }}>{kicker}</Text> : null}
        <Text style={{ fontFamily: serif, fontSize: 32, lineHeight: 36, color: c.ink, letterSpacing: -0.3 }}>{title}</Text>
      </View>
      <View style={{ flex: 1, justifyContent: 'center' }}>{children}</View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: 1, borderTopColor: c.line, paddingTop: 12 }}>
        <Logo size={22} color={c.ink} />
        <Text style={{ fontFamily: serifMed, fontSize: 17, color: c.ink, flex: 1 }}>pinned</Text>
        <Text style={{ fontSize: 11, color: c.mut }}>rank the courses you've played</Text>
      </View>
    </View>
  );
});

/** Rows for a card: position, name, score. */
export function CardRows({ rows }: { rows: { name: string; sub?: string; score?: string }[] }) {
  const tight = rows.length > 6;  // ten rows have to fit the same card
  const fs = tight ? 15 : 17, ns = tight ? 14.5 : 16;
  return (
    <View style={{ gap: tight ? 3 : 7 }}>
      {rows.map((r, i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontFamily: serif, fontSize: fs, lineHeight: fs * 1.3, color: '#66645d', width: 22, textAlign: 'right' }}>{i + 1}</Text>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontFamily: serifMed, fontSize: ns, lineHeight: ns * 1.3, color: '#1d1d1a' }}>{r.name}</Text>
            {r.sub ? <Text numberOfLines={1} style={{ fontSize: 10.5, color: '#66645d' }}>{r.sub}</Text> : null}
          </View>
          {r.score ? <Text style={{ fontFamily: serif, fontSize: fs, lineHeight: fs * 1.3, color: '#1d1d1a' }}>{r.score}</Text> : null}
        </View>
      ))}
    </View>
  );
}

/** Preview a card and share it. */
export function ShareSheet({ open, onClose, name, text, children, header }: { open: boolean; onClose: () => void; name: string; text: string; children: (ref: React.RefObject<any>) => ReactNode; header?: ReactNode }) {
  const c = useColors();
  const ref = useRef<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [full, setFull] = useState(false);  // the web capture reads the card as drawn, so show it full size while capturing
  const win = useWindowDimensions();
  const k = full ? 1 : Math.min(1, (win.width - 40) / 360, (win.height - 190) / 450);  // the preview shrinks to fit; the picture stays 1080 wide
  const go = async () => {
    setBusy(true); setMsg('');
    if (Platform.OS === 'web' && k < 1) { setFull(true); await new Promise(r => setTimeout(r, 60)); }
    try { const r = await shareCard(ref, name, text); if (r === 'downloaded') setMsg('Saved the picture. Post it to Instagram or send it on WhatsApp from your photos.'); }
    catch (e: any) { if (!String(e?.message ?? '').toLowerCase().includes('cancel')) setMsg("Couldn't make the picture on this device."); }
    finally { setBusy(false); setFull(false); }
  };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(15,15,13,0.6)' }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 16 }}>
          {header ? <View style={{ width: Math.min(400, win.width - 40), backgroundColor: c.card, borderRadius: 18, padding: 12, gap: 8 }}>{header}</View> : null}
          <View style={{ width: 360 * k, height: 450 * k, borderRadius: 14 * k, overflow: 'hidden' }}>
            <View style={{ width: 360, height: 450, transform: [{ translateX: -180 * (1 - k) }, { translateY: -225 * (1 - k) }, { scale: k }] }}>{children(ref)}</View>
          </View>
          <View style={{ width: Math.min(360, win.width - 40), gap: 10 }}>
            <Button title="Share to WhatsApp, Instagram…" busy={busy} onPress={go} />
            <Pressable onPress={onClose} style={{ alignItems: 'center', padding: 10 }}><Text style={{ color: '#fff', fontSize: 15 }}>Close</Text></Pressable>
            {msg ? <Body size={14} style={{ color: '#fff', textAlign: 'center' }}>{msg}</Body> : null}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

/** "My bucket list" as a card to share: the ten most recently added, with where each one is. */
export function BucketShare({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { bucket, course, profile } = useStore();
  return (
    <ShareSheet open={open} onClose={onClose} name="pinned-bucket-list" text="The golf courses on my bucket list, on pinned">
      {ref => (
        <CardFrame ref={ref} kicker={`${profile?.display_name || '@' + (profile?.username ?? '')} · ${bucket.length} to play`} title="My bucket list">
          <CardRows rows={bucket.slice(0, 10).map(id => { const co = course(id); return { name: co.name, sub: [co.region || co.place, co.country].filter(Boolean).join(', ') || undefined }; })} />
        </CardFrame>
      )}
    </ShareSheet>
  );
}
