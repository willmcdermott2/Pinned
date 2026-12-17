import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { Body, Button, Card, Chip, Field, Pill, Serif, Title } from '../components/ui';
import { DateField } from '../components/datefield';
import { FadeIn } from '../components/fade';
import { success, tap } from '../lib/feel';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { bandColor, serif, serifItalic, useColors } from '../lib/theme';
import { BANDS, f1, TYPES, where, type Band, type Course } from '../lib/types';

type Step = 'pick' | 'new' | 'feel' | 'cmp' | 'saving' | 'done';

export default function Pin() {
  const c = useColors();
  const params = useLocalSearchParams<{ course?: string; queue?: string }>();
  const [queue, setQueue] = useState<string[]>(params.queue ? String(params.queue).split(',').filter(Boolean) : []);
  const [myType, setMyType] = useState<string | null>(null);
  const { courses, course, mine, session, reload, addCourse, bucket, toggleBucket, hero } = useStore();
  const uid = session?.user.id;
  const [step, setStep] = useState<Step>(params.course ? 'feel' : 'pick');
  const [q, setQ] = useState('');
  const [co, setCo] = useState<(Course & { custom?: boolean }) | null>(params.course ? course(params.course) : null);
  const [played, setPlayed] = useState('');
  const [review, setReview] = useState('');
  const [revPublic, setRevPublic] = useState(true);
  const [fee, setFee] = useState('');
  const [cand, setCand] = useState<string[]>([]);
  const [lo, setLo] = useState(0);
  const [hi, setHi] = useState(0);
  const [hist, setHist] = useState<[number, number][]>([]);
  const [err, setErr] = useState('');
  const [nc, setNc] = useState({ name: '', place: '', country: '', type: 'Parkland' });

  // Load an existing review and played date when re-pinning.
  useEffect(() => {
    if (!co || !uid) return;
    const p = mine.find(r => r.course_id === co.id);
    setPlayed(p?.played_on ? p.played_on.slice(0, 10) : '');
    supabase.from('reviews').select('body,is_public').eq('user_id', uid).eq('course_id', co.id).maybeSingle()
      .then(({ data }) => { setReview(data?.body ?? ''); setRevPublic(data ? data.is_public : true); });
    setFee('');
    supabase.from('pins').select('green_fee').eq('user_id', uid).eq('course_id', co.id).maybeSingle()
      .then(({ data }) => setFee(data?.green_fee != null ? String(data.green_fee) : ''), () => {});
  }, [co?.id, uid]);

  const results = useMemo(() => {
    const ql = q.toLowerCase();
    return [...courses.values()].filter(x => !ql || `${x.name} ${where(x)} ${x.type}`.toLowerCase().includes(ql)).slice(0, 60);
  }, [q, courses]);
  const pinned = new Set(mine.map(r => r.course_id));

  function choose(b: Band) {
    if (fee.trim() && !/^\d{1,4}$/.test(fee.trim().replace(/^£/, ''))) return setErr('Write the green fee as a whole number of pounds, for example 85.');
    setErr('');
    const list = mine.filter(r => r.band === b && r.course_id !== co!.id).sort((x, y) => x.position - y.position).map(r => r.course_id);
    setCand(list); setLo(0); setHi(list.length); setHist([]);
    if (!list.length) finish(b, 0); else { setBandSel(b); setStep('cmp'); }
  }
  const [bandSel, setBandSel] = useState<Band>('loved');

  function pick(w: 'new' | 'old' | 'tie') {
    const mid = (lo + hi) >> 1;
    let nl = lo, nh = hi;
    if (w === 'new') nh = mid; else if (w === 'old') nl = mid + 1; else { nl = mid + 1; nh = mid + 1; }
    tap();
    setHist([...hist, [lo, hi]]); setLo(nl); setHi(nh);
    if (nl >= nh) finish(bandSel, nl);
  }

  async function finish(b: Band, pos: number) {
    if (!co || !uid) return;
    setStep('saving');
    try {
      if (co.custom) {
        const { error } = await supabase.from('courses').insert({ id: co.id, name: co.name, place: co.place || null, country: co.country || null, type: co.type, is_custom: true, created_by: uid });
        if (error) throw error;
        addCourse(co);
      }
      const { error } = await supabase.rpc('pin_course', { p_course: co.id, p_band: b, p_position: pos, p_played_on: played || null });
      if (error) throw error;
      const body = review.trim();
      const r = body
        ? await supabase.from('reviews').upsert({ user_id: uid, course_id: co.id, body, is_public: revPublic })
        : await supabase.from('reviews').delete().eq('user_id', uid).eq('course_id', co.id);
      if (r.error) throw r.error;
      const f = fee.trim().replace(/^£/, '');
      await supabase.from('pins').update({ green_fee: f ? Number(f) : null }).eq('user_id', uid).eq('course_id', co.id);
      if (bucket.includes(co.id)) await toggleBucket(co.id).catch(() => {});
      if (myType) await supabase.rpc('vote_course_type', { p_course: co.id, p_type: myType }).then(() => {}, () => {});
      await reload();
      success();
      setStep('done');
    } catch (e: any) {
      setErr(`Could not pin: ${e?.message ?? e}`);
      setStep('feel');
    }
  }

  const wrap = { padding: 24, gap: 16, width: '100%' as const, maxWidth: 720, alignSelf: 'center' as const };

  if (!uid) return <ScrollView contentContainerStyle={wrap}><Title>Sign in to pin courses</Title><Button title="Sign in" onPress={() => router.replace('/auth')} /></ScrollView>;

  if (step === 'pick') return (
    <ScrollView contentContainerStyle={wrap} keyboardShouldPersistTaps="handled">
      <Title>Which course are you pinning?</Title>
      <Field label="Search" value={q} onChangeText={setQ} placeholder="Name, town, country or type" autoFocus />
      <View>
        {results.map(x => (
          <Pressable key={x.id} onPress={() => { setCo(x); setStep('feel'); }} accessibilityRole="button"
            style={({ pressed }) => ({ paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.line, gap: 2, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}><Serif size={18}>{x.name}</Serif>{pinned.has(x.id) && <Pill label="on your list" />}</View>
            <Body muted size={14}>{where(x)} · {x.type}</Body>
          </Pressable>
        ))}
        {!results.length && <Body muted>No match in the list.</Body>}
      </View>
      <Button kind="ghost" title="Add a course that isn't listed" onPress={() => { setNc({ ...nc, name: q }); setStep('new'); }} />
    </ScrollView>
  );

  if (step === 'new') return (
    <ScrollView contentContainerStyle={wrap} keyboardShouldPersistTaps="handled">
      <Title>Add a course</Title>
      <Field label="Course name" value={nc.name} onChangeText={name => setNc({ ...nc, name })} maxLength={120} />
      <Field label="Town or region" value={nc.place} onChangeText={place => setNc({ ...nc, place })} maxLength={120} />
      <Field label="Country" value={nc.country} onChangeText={country => setNc({ ...nc, country })} maxLength={60} />
      <Body style={{ fontWeight: '600' }}>Course type</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{TYPES.map(t => <Chip key={t} label={t} on={nc.type === t} onPress={() => setNc({ ...nc, type: t })} />)}</View>
      <Button title="Continue" disabled={nc.name.trim().length < 2} onPress={() => {
        const slug = nc.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'course';
        setCo({ id: `u-${slug}-${Math.random().toString(36).slice(2, 7)}`, name: nc.name.trim(), place: nc.place.trim(), country: nc.country.trim(), type: nc.type, booking_url: null, custom: true });
        setStep('feel');
      }} />
    </ScrollView>
  );

  if (step === 'feel' && co) return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90} style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={wrap} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Title>How was {co.name}?</Title>
      <Body muted>{[where(co), co.type !== 'Other' ? co.type : null].filter(Boolean).join(' · ')}</Body>
      {!co.verified && !co.custom ? <View style={{ gap: 8 }}>
        <Body size={15} style={{ fontWeight: '600' }}>{co.type === 'Other' ? 'What type of course is it?' : 'Course type (fix it if this is wrong)'}</Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TYPES.map(t => <Chip key={t} label={t} on={(myType ?? co.type) === t} onPress={() => { tap(); setMyType(myType === t ? null : t); }} />)}
        </View>
      </View> : null}
      <DateField label="Day you played (optional)" value={played || null} onChange={d => setPlayed(d ?? '')} />
      <Field label="Green fee you paid, £ (optional)" value={fee} onChangeText={setFee} placeholder="e.g. 85" maxLength={5} keyboardType="number-pad" returnKeyType="done" />
      <Field label="Your review (optional)" value={review} onChangeText={setReview} multiline submitBehavior="blurAndSubmit" returnKeyType="done" maxLength={4000} placeholder="Greens, routing, the hole you'll never forget…" style={{ minHeight: 110, textAlignVertical: 'top' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Switch value={revPublic} onValueChange={setRevPublic} /><Body>Let other golfers read my review</Body></View>
      {err ? <Body style={{ color: c.meh }}>{err}</Body> : null}
      <View style={{ gap: 10 }}>
        {BANDS.map(b => (
          <Pressable key={b.k} onPress={() => choose(b.k)} accessibilityRole="button"
            style={({ pressed }) => ({ minHeight: 54, borderRadius: 999, borderWidth: 1.5, borderColor: bandColor(c, b.k), alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? bandColor(c, b.k) : 'transparent' })}>
            {({ pressed }) => <Body style={{ fontWeight: '600', color: pressed ? c.bg : bandColor(c, b.k) }}>{b.label}</Body>}
          </Pressable>
        ))}
      </View>
    </ScrollView>
    </KeyboardAvoidingView>
  );

  if (step === 'cmp' && co) {
    const mid = (lo + hi) >> 1, other = course(cand[mid]), tot = Math.max(1, Math.ceil(Math.log2(cand.length + 1)));
    const Opt = ({ x, w }: { x: Course; w: 'new' | 'old' }) => (
      <Pressable onPress={() => pick(w)} accessibilityRole="button" style={({ pressed }) => ({ flex: 1, minWidth: 220, minHeight: 150, borderRadius: 20, borderWidth: 1.5, borderColor: pressed ? c.accent : 'transparent', backgroundColor: c.card, padding: 18, transform: [{ scale: pressed ? 0.97 : 1 }], alignItems: 'center', justifyContent: 'center', gap: 8 })}>
        {hero(x.id) ? <Image source={{ uri: hero(x.id)! }} style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 14, backgroundColor: c.soft }} resizeMode="cover" /> : null}
        <Serif size={21} style={{ textAlign: 'center' }}>{x.name}</Serif>
        <Body muted size={14} style={{ textAlign: 'center' }}>{where(x)}</Body>
        {x.type !== 'Other' ? <View style={{ alignSelf: 'center' }}><Pill label={x.type} /></View> : null}
      </Pressable>
    );
    return (
      <ScrollView contentContainerStyle={wrap}>
        <Title>Which did you prefer?</Title>
        <Body muted>Head-to-head {hist.length + 1} of about {tot}</Body>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: c.line }}><View style={{ height: 4, borderRadius: 2, backgroundColor: c.accent, width: `${Math.min(100, (hist.length / tot) * 100)}%` }} /></View>
        <FadeIn key={`${lo}-${hi}`} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'center' }}>
          <Opt x={co} w="new" />
          <Body style={{ fontFamily: serifItalic, fontSize: 20, color: c.mut }}>or</Body>
          <Opt x={other} w="old" />
        </FadeIn>
        <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Button kind="ghost" title="Too close to call" onPress={() => pick('tie')} />
          {hist.length > 0 && <Button kind="ghost" title="Undo" onPress={() => { const [a, b] = hist[hist.length - 1]; setHist(hist.slice(0, -1)); setLo(a); setHi(b); }} />}
        </View>
      </ScrollView>
    );
  }

  if (step === 'saving') return <ScrollView contentContainerStyle={wrap}><Body muted>Pinning {co?.name}…</Body></ScrollView>;

  const r = mine.find(x => x.course_id === co?.id);
  return (
    <ScrollView contentContainerStyle={[wrap, { alignItems: 'center' }]}>
      <FadeIn style={{ width: '100%' }}><Card style={{ alignItems: 'center', gap: 6, width: '100%' }}>
        <Body muted>{co?.name} is pinned at</Body>
        <Body style={{ fontFamily: serif, fontSize: 64, lineHeight: 70 }}>#{r?.rank ?? '?'}</Body>
        <Body>on your list, scoring <Body style={{ fontWeight: '700' }}>{r ? f1(r.score) : '?'}</Body> out of 10.</Body>
      </Card></FadeIn>
      {queue.length ? <>
        <Button title={`Next: ${course(queue[0]).name}`} onPress={() => {
          const [next, ...rest] = queue;
          setQueue(rest); setCo(course(next)); setReview(''); setPlayed(''); setFee(''); setMyType(null); setErr(''); setStep('feel');
        }} />
        <Body muted size={14}>{queue.length} more to rank · <Body muted size={14} style={{ textDecorationLine: 'underline' }} onPress={() => router.back()}>finish later</Body></Body>
      </> : <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Pin another" onPress={() => { setCo(null); setQ(''); setReview(''); setPlayed(''); setFee(''); setMyType(null); setStep('pick'); }} />
        <Button kind="ghost" title="Done" onPress={() => router.back()} />
      </View>}
    </ScrollView>
  );
}
