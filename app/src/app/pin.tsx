import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, View } from 'react-native';
import { Body, Button, Card, Chip, Field, Pill, Serif, Title } from '../components/ui';
import { Avatar } from '../components/avatar';
import { DateField } from '../components/datefield';
import { Access, PhotoAdder, TaggedPhotos, TypePicker, VisitorFee } from '../components/pinextras';
import { copyPhoto, uploadMany, type Photo, type Visibility } from '../lib/photos';
import type { ImagePickerAsset } from 'expo-image-picker';
import { todayIso } from '../lib/dates';
import { FadeIn } from '../components/fade';
import { success, tap } from '../lib/feel';
import { useStore } from '../lib/store';
import { searchCourses } from '../lib/search';
import { supabase } from '../lib/supabase';
import { bandColor, serif, serifItalic, useColors } from '../lib/theme';
import { BANDS, f1, nameOf, TYPES, where, type Band, type Course, type Precision } from '../lib/types';

type Step = 'pick' | 'new' | 'feel' | 'cmp' | 'saving' | 'done';

export default function Pin() {
  const c = useColors();
  // again=1: logging another round of a course you've pinned. tag=<id>: ranking a round a friend tagged you in.
  const params = useLocalSearchParams<{ course?: string; queue?: string; again?: string; tag?: string; date?: string }>();
  const [queue, setQueue] = useState<string[]>(params.queue ? String(params.queue).split(',').filter(Boolean) : []);
  const [myType, setMyType] = useState<string | null>(null);
  const { courses, course, mine, session, reload, addCourse, bucket, toggleBucket, hero, heroCredit, social } = useStore();
  const [tags, setTags] = useState<string[]>([]);
  const [tagFrom] = useState(params.tag ? String(params.tag) : null);
  const uid = session?.user.id;
  const [step, setStep] = useState<Step>(params.course ? 'feel' : 'pick');
  const [q, setQ] = useState('');
  const [co, setCo] = useState<(Course & { custom?: boolean }) | null>(params.course ? course(params.course) : null);
  const [played, setPlayed] = useState('');
  const [precision, setPrecision] = useState<Precision>('day');  // how exactly the golfer remembers the day
  const [review, setReview] = useState('');
  const [revPublic, setRevPublic] = useState(true);
  const [fee, setFee] = useState('');
  const [cand, setCand] = useState<string[]>([]);
  const [lo, setLo] = useState(0);
  const [hi, setHi] = useState(0);
  const [hist, setHist] = useState<[number, number][]>([]);
  const [err, setErr] = useState('');
  const [nc, setNc] = useState({ name: '', place: '', country: '', type: 'Parkland' });
  const [newPhotos, setNewPhotos] = useState<ImagePickerAsset[]>([]);
  const [photoVis, setPhotoVis] = useState<Visibility>('friends');
  const [friendPhotos, setFriendPhotos] = useState<Photo[]>([]);
  const [photoNote, setPhotoNote] = useState('');
  // Photos picked while pinning, and a tagging friend's photos you chose to keep. Never blocks the pin.
  async function savePhotos() {
    if (!co || !uid || (!newPhotos.length && !friendPhotos.length)) return;
    let failed = await uploadMany(uid, co.id, newPhotos, '', photoVis);
    for (const p of friendPhotos) { try { await copyPhoto(uid, p, photoVis); } catch { failed++; } }
    const total = newPhotos.length + friendPhotos.length;
    setPhotoNote(failed ? `${total - failed} of ${total} photos added. The rest didn't upload; try them again from the gallery.` : `${total} photo${total === 1 ? '' : 's'} added to your gallery.`);
    setNewPhotos([]); setFriendPhotos([]);
  }

  // Load an existing review and played date when re-pinning.
  useEffect(() => {
    if (!co || !uid) return;
    const p = mine.find(r => r.course_id === co.id);
    // Another round (or a tagged round): the date of that round. Otherwise the date already on the pin.
    const fromPin = !params.date && !(params.again || params.tag) && !!p?.played_on;
    setPlayed(params.date ? String(params.date).slice(0, 10) : params.again || params.tag ? (p ? todayIso() : '') : p?.played_on ? p.played_on.slice(0, 10) : '');
    setPrecision(fromPin ? p?.played_precision ?? 'day' : 'day');
    supabase.from('reviews').select('body,is_public').eq('user_id', uid).eq('course_id', co.id).maybeSingle()
      .then(({ data }) => { setReview(data?.body ?? ''); setRevPublic(data ? data.is_public : true); });
    setFee('');
    supabase.from('pins').select('green_fee').eq('user_id', uid).eq('course_id', co.id).maybeSingle()
      .then(({ data }) => setFee(data?.green_fee != null ? String(data.green_fee) : ''), () => {});
  }, [co?.id, uid]);

  const results = useMemo(() => {
    return q.trim() ? searchCourses(courses.values(), q, { limit: 60 }) : [...courses.values()].slice(0, 60);
  }, [q, courses]);
  const pinned = new Set(mine.map(r => r.course_id));

  function choose(b: Band) {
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

  // The round, with how exact its date is (left out if the database doesn't know about that yet).
  async function saveRound() {
    if (!co || !uid || !played) return;
    const row = { user_id: uid, course_id: co.id, played_on: played };
    const opts = { onConflict: 'user_id,course_id,played_on', ignoreDuplicates: true };
    const { error } = await supabase.from('rounds').upsert({ ...row, played_precision: precision }, opts);
    if (error) await supabase.from('rounds').upsert(row, opts).then(() => {}, () => {});
  }
  // Updates this course's pin; the date's precision is saved too where the database has it.
  async function updatePin(upd: Record<string, unknown>) {
    if (!co || !uid) return;
    const withP = 'played_on' in upd ? { ...upd, played_precision: upd.played_on ? precision : 'day' } : upd;
    const { error } = await supabase.from('pins').update(withP).eq('user_id', uid).eq('course_id', co.id);
    if (error && withP !== upd) await supabase.from('pins').update(upd).eq('user_id', uid).eq('course_id', co.id);
  }
  // The round itself, friends tagged in it, and the tag that brought you here.
  async function afterRound() {
    if (!co || !uid) return;
    if (played) await saveRound();
    if (tags.length) await supabase.from('pin_tags').insert(tags.map(t => ({ tagged: t, course_id: co.id, played_on: played || null }))).then(() => {}, () => {});
    if (tagFrom) await supabase.from('pin_tags').update({ status: 'done' }).eq('id', tagFrom).then(() => {}, () => {});
  }
  // Another round without changing the ranking: log the round, keep the review up to date.
  async function keepRanking() {
    if (!co || !uid) return;
    if (!played) return setErr('Add when you played.');
    setStep('saving');
    try {
      await afterRound();
      await savePhotos();
      if (fee) await supabase.from('pins').update({ green_fee: Number(fee) }).eq('user_id', uid).eq('course_id', co.id);
      const existing = mine.find(r => r.course_id === co.id);
      if (!existing?.played_on || played > existing.played_on) await updatePin({ played_on: played });
      const body = review.trim();
      if (body) await supabase.from('reviews').upsert({ user_id: uid, course_id: co.id, body, is_public: revPublic });
      await reload();
      success();
      setStep('done');
    } catch (e: any) { setErr(`Could not save: ${e?.message ?? e}`); setStep('feel'); }
  }

  // Editing a pinned course without re-ranking: save the review, date, fee and type, leave the ranking alone.
  async function saveOnly() {
    if (!co || !uid) return;
    const f = fee.trim().replace(/^£/, '');
    setStep('saving');
    try {
      const body = review.trim();
      const r = body
        ? await supabase.from('reviews').upsert({ user_id: uid, course_id: co.id, body, is_public: revPublic })
        : await supabase.from('reviews').delete().eq('user_id', uid).eq('course_id', co.id);
      if (r.error) throw r.error;
      const upd: Record<string, unknown> = { played_on: played || null };
      if (f) upd.green_fee = Number(f);
      await updatePin(upd);
      await saveRound();
      if (myType) await supabase.rpc('vote_course_type', { p_course: co.id, p_type: myType }).then(() => {}, () => {});
      await savePhotos();
      await reload();
      success();
      setStep('done');
    } catch (e: any) { setErr(`Could not save: ${e?.message ?? e}`); setStep('feel'); }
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
      if (played && precision !== 'day') await updatePin({ played_on: played });
      await afterRound();
      const body = review.trim();
      const r = body
        ? await supabase.from('reviews').upsert({ user_id: uid, course_id: co.id, body, is_public: revPublic })
        : await supabase.from('reviews').delete().eq('user_id', uid).eq('course_id', co.id);
      if (r.error) throw r.error;
      const f = fee.trim().replace(/^£/, '');
      if (f) await supabase.from('pins').update({ green_fee: Number(f) }).eq('user_id', uid).eq('course_id', co.id);
      if (bucket.includes(co.id)) await toggleBucket(co.id).catch(() => {});
      if (myType) await supabase.rpc('vote_course_type', { p_course: co.id, p_type: myType }).then(() => {}, () => {});
      await savePhotos();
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
      {(() => { const has = mine.some(r => r.course_id === co.id); return <>
        <Title>{has && (params.again || tagFrom) ? `Another round at ${co.name}` : has ? co.name : `How was ${co.name}?`}</Title>
        {has && !(params.again || tagFrom) ? <Body muted>Edit your review or date, add photos and save, or re-rank it if you see it differently now.</Body> : null}
        {has && (params.again || tagFrom) ? <Body muted>Log the round. If you see the course differently now, re-rank it; otherwise keep it where it is.</Body> : null}
      </>; })()}
      <Body muted>{[where(co), co.type !== 'Other' ? co.type : null].filter(Boolean).join(' · ')}</Body>
      <Access co={co} />
      <TypePicker co={co} value={myType} onChange={setMyType} />
      <DateField label={params.again || tagFrom ? 'When you played' : 'When you played (optional)'} value={played || null} onChange={d => setPlayed(d ?? '')} precision={precision} onPrecision={setPrecision} />
      {social.friends.length ? <View style={{ gap: 8 }}>
        <Body size={15} style={{ fontWeight: '600' }}>Played with friends? Tag them and they'll be asked to rank it too</Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {social.friends.map(f => {
            const on = tags.includes(f.id);
            return (
              <Pressable key={f.id} onPress={() => { tap(); setTags(t => on ? t.filter(x => x !== f.id) : [...t, f.id]); }} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 5, paddingLeft: 5, paddingRight: 12, borderRadius: 999, borderWidth: 1, borderColor: on ? c.ink : c.line, backgroundColor: on ? c.ink : 'transparent' }}>
                <Avatar who={f} size={24} />
                <Body size={14} style={{ color: on ? c.bg : c.ink }}>{nameOf(f)}</Body>
              </Pressable>
            );
          })}
        </View>
      </View> : null}
      <VisitorFee courseId={co.id} day={played} onFee={a => setFee(a == null ? '' : String(a))} />
      {tagFrom ? <TaggedPhotos tagId={tagFrom} courseId={co.id} picked={friendPhotos} onPicked={setFriendPhotos} /> : null}
      <PhotoAdder photos={newPhotos} onChange={setNewPhotos} vis={photoVis} onVis={setPhotoVis} />
      <Field label="Your review (optional)" value={review} onChangeText={setReview} multiline submitBehavior="blurAndSubmit" returnKeyType="done" maxLength={4000} placeholder="Greens, routing, the hole you'll never forget…" style={{ minHeight: 110, textAlignVertical: 'top' }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Switch value={revPublic} onValueChange={setRevPublic} /><Body>Let other golfers read my review</Body></View>
      {err ? <Body style={{ color: c.meh }}>{err}</Body> : null}
      {(params.again || tagFrom) && mine.some(r => r.course_id === co.id) ? <>
        <Button title="Keep my ranking" onPress={keepRanking} />
        <Body muted size={14} style={{ textAlign: 'center' }}>or re-rank it:</Body>
      </> : null}
      {!(params.again || tagFrom) && mine.some(r => r.course_id === co.id) ? <>
        <Button title="Save without re-ranking" onPress={saveOnly} />
        <Body muted size={14} style={{ textAlign: 'center' }}>or re-rank it with a few head-to-heads:</Body>
      </> : null}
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
        {hero(x.id) && heroCredit(x.id) ? <Body muted size={11} style={{ alignSelf: 'flex-end', marginTop: -4 }}>Photo: {heroCredit(x.id)}</Body> : null}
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

  if (step === 'saving') return <ScrollView contentContainerStyle={wrap}><Body muted>Saving {co?.name}…</Body></ScrollView>;

  const r = mine.find(x => x.course_id === co?.id);
  return (
    <ScrollView contentContainerStyle={[wrap, { alignItems: 'center' }]}>
      <FadeIn style={{ width: '100%' }}><Card style={{ alignItems: 'center', gap: 6, width: '100%' }}>
        <Body muted>{co?.name} is pinned at</Body>{/* also shown after keeping the ranking */}
        <Body style={{ fontFamily: serif, fontSize: 64, lineHeight: 70 }}>#{r?.rank ?? '?'}</Body>
        <Body>on your list, scoring <Body style={{ fontWeight: '700' }}>{r ? f1(r.score) : '?'}</Body> out of 10.</Body>
        {photoNote ? <Body muted size={14} style={{ textAlign: 'center' }}>{photoNote}</Body> : null}
      </Card></FadeIn>
      {queue.length ? <>
        <Button title={`Next: ${course(queue[0]).name}`} onPress={() => {
          const [next, ...rest] = queue;
          setQueue(rest); setCo(course(next)); setReview(''); setPlayed(''); setPrecision('day'); setFee(''); setMyType(null); setNewPhotos([]); setFriendPhotos([]); setPhotoNote(''); setErr(''); setTags([]); setStep('feel');
        }} />
        <Body muted size={14}>{queue.length} more to rank · <Body muted size={14} style={{ textDecorationLine: 'underline' }} onPress={() => router.back()}>finish later</Body></Body>
      </> : <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button title="Pin another" onPress={() => { setCo(null); setQ(''); setReview(''); setPlayed(''); setPrecision('day'); setFee(''); setMyType(null); setNewPhotos([]); setFriendPhotos([]); setPhotoNote(''); setTags([]); setStep('pick'); }} />
        <Button kind="ghost" title="Done" onPress={() => router.back()} />
      </View>}
    </ScrollView>
  );
}
