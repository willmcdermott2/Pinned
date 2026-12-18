import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { km } from '../lib/trips';
import { Pressable, View } from 'react-native';
import { longDate } from '../lib/dates';
import { tap } from '../lib/feel';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { serif, serifItalic, useColors } from '../lib/theme';
import { nameOf, where } from '../lib/types';
import { Avatar } from './avatar';
import { Body, Button, Card, Chip, Serif, Title } from './ui';
import { useWrappedOpen } from '../lib/wrappedwindow';

/** Rounds friends have tagged you in, waiting for your ranking. */
export function TagPrompts() {
  const c = useColors();
  const { social, course, reloadSocial } = useStore();
  if (!social.tags.length) return null;
  const later = async (id: string) => { tap(); await supabase.from('pin_tags').update({ status: 'dismissed' }).eq('id', id); reloadSocial(); };
  return (
    <Card style={{ gap: 4 }}>
      <Serif size={22}>You've been tagged</Serif>
      {social.tags.slice(0, 5).map(t => (
        <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line, flexWrap: 'wrap' }}>
          <Avatar who={t.who} size={36} />
          <View style={{ flex: 1, minWidth: 160 }}>
            <Body size={15}><Body size={15} style={{ fontWeight: '700' }}>{nameOf(t.who)}</Body> played {course(t.courseId).name} with you</Body>
            {t.playedOn ? <Body muted size={13} style={{ fontFamily: serifItalic }}>{longDate(t.playedOn)}</Body> : null}
          </View>
          <Button title="Rank it" onPress={() => router.push({ pathname: '/pin', params: { course: t.courseId, tag: t.id, ...(t.playedOn ? { date: t.playedOn } : {}) } })} style={{ paddingVertical: 8, minHeight: 0 }} />
          <Body muted size={14} style={{ textDecorationLine: 'underline' }} onPress={() => later(t.id)}>Not now</Body>
        </View>
      ))}
    </Card>
  );
}

/**
 * From the Wrapped day each year (14 December unless changed in app_settings) to 31 December:
 * a prompt on Home to look back at the year. Dismissed once per year.
 */
export function WrappedPrompt() {
  const c = useColors();
  const { mine } = useStore();
  const { open } = useWrappedOpen();
  const [year, setYear] = useState<number | null>(null);
  useEffect(() => {
    if (!open) return setYear(null);
    const y = new Date().getFullYear();
    AsyncStorage.getItem(`pinned.wrappedSeen.${y}`).then(v => setYear(v ? null : y));
  }, [open]);
  if (!year || !mine.length) return null;
  const close = () => { AsyncStorage.setItem(`pinned.wrappedSeen.${year}`, '1'); setYear(null); };
  return (
    <Pressable onPress={() => { close(); router.push({ pathname: '/wrapped', params: { year: String(year) } }); }} accessibilityRole="button"
      style={({ pressed }) => ({ backgroundColor: c.ink, borderRadius: 22, padding: 22, gap: 6, opacity: pressed ? 0.85 : 1 })}>
      <Body size={14} style={{ color: c.bg, opacity: 0.75, fontFamily: serifItalic, fontSize: 16 }}>It's that time of year</Body>
      <Title size={32} style={{ color: c.bg }}>Your {year} Wrapped is ready</Title>
      <Body style={{ color: c.bg, opacity: 0.85 }}>The courses you played, your course of the year and where golf took you. Tap to open.</Body>
      <Body size={14} style={{ color: c.bg, opacity: 0.7, textDecorationLine: 'underline', marginTop: 4 }} onPress={close}>Not now</Body>
    </Pressable>
  );
}

/** Courses you haven't played that golfers with similar taste loved, with a quick bucket-list add.
 *  Split into "Near you" (within about 30 miles of your home club, or of where you play most if no home club is set) and
 *  "Further afield". */
export function Recommendations() {
  const c = useColors();
  const { course, bucket, toggleBucket, mine, profile } = useStore();
  const [rows, setRows] = useState<{ course_id: string; golfers: number }[] | null>(null);
  const [tab, setTab] = useState<'near' | 'far' | null>(null);
  useEffect(() => {
    supabase.rpc('recommendations', { p_limit: 40 }).then(({ data, error }) => setRows(error ? [] : ((data ?? []) as any[])), () => setRows([]));
  }, [mine.length]);
  // Where "near" is measured from: your home club, or else the middle of the courses you've played.
  const base = useMemo(() => {
    const h = profile?.home_course ? course(profile.home_course) : null;
    if (h?.lat != null && h.lon != null) return h;
    const pts = mine.map(r => course(r.course_id)).filter(x => x.lat != null && x.lon != null);
    if (!pts.length) return null;
    const mid = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    return { ...pts[0], lat: mid(pts.map(x => x.lat!)), lon: mid(pts.map(x => x.lon!)) };
  }, [profile?.home_course, mine, course]);
  const split = useMemo(() => {
    const near: typeof rows = [], far: typeof rows = [];
    for (const r of rows ?? []) {
      const co = course(r.course_id);
      (base && co.lat != null && co.lon != null && km(base, co) <= 48 ? near : far)!.push(r);
    }
    return { near: near!, far: far! };
  }, [rows, base, course]);
  if (!rows) return null;
  if (!rows.length) return mine.length < 3 ? null : (
    <Card style={{ gap: 4 }}>
      <Serif size={22}>Recommended for you</Serif>
      <Body muted size={14}>As more golfers pin courses you've played, you'll see what people with similar taste loved.</Body>
    </Card>
  );
  const which = tab ?? (split.near.length ? 'near' : 'far');
  const shown = (base ? (which === 'near' ? split.near : split.far) : rows).slice(0, 6);
  return (
    <Card style={{ gap: 2 }}>
      <Serif size={22}>Recommended for you</Serif>
      <Body muted size={14}>Loved by golfers who rank courses like you do.</Body>
      <Body size={13} style={{ color: c.goodInk, fontWeight: '600', marginBottom: 6 }}>Unbiased: no club can pay to appear here.</Body>
      {base ? <View style={{ flexDirection: 'row', gap: 8, marginBottom: 6 }}>
        <Chip label={`Near you · ${split.near.length}`} on={which === 'near'} onPress={() => setTab('near')} />
        <Chip label={`Further afield · ${split.far.length}`} on={which === 'far'} onPress={() => setTab('far')} />
      </View> : null}
      {!shown.length ? <Body muted size={14} style={{ paddingVertical: 8 }}>{which === 'near' ? 'Nothing close to home yet. Try further afield.' : 'Everything recommended for you is close to home.'}</Body> : null}
      {shown.map(r => {
        const co = course(r.course_id), on = bucket.includes(r.course_id);
        return (
          <View key={r.course_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.line }}>
            <Pressable onPress={() => router.push(`/course/${r.course_id}`)} accessibilityRole="button" style={{ flex: 1 }}>
              <Body style={{ fontFamily: serif, fontSize: 18 }}>{co.name}</Body>
              <Body muted size={13}>{where(co)} · loved by {r.golfers} {r.golfers === 1 ? 'golfer' : 'golfers'} like you</Body>
            </Pressable>
            <Pressable onPress={() => { tap(); toggleBucket(r.course_id).catch(() => {}); }} accessibilityRole="button" accessibilityLabel={on ? 'On your bucket list' : 'Add to bucket list'} hitSlop={8}
              style={{ paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: on ? c.gold : c.line, backgroundColor: on ? c.goldBg : 'transparent' }}>
              <Body size={13} style={{ color: on ? c.goldInk : c.ink }}>{on ? 'Bucket list ✓' : '+ Bucket list'}</Body>
            </Pressable>
          </View>
        );
      })}
    </Card>
  );
}
