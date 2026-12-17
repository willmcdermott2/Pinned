import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { tap } from '../lib/feel';
import { useStore } from '../lib/store';
import { supabase } from '../lib/supabase';
import { serif, serifItalic, useColors } from '../lib/theme';
import { km, suggestTrips, unplayed, type Trip } from '../lib/trips';
import type { PinScore } from '../lib/types';
import { CourseRow } from './rows';
import { Body, Button, Card, Chip, Serif } from './ui';

type Poll = { id: string; kind: 'count' | 'trip' | 'courses' | 'other'; pick: number | null; question: string; options: { label: string; courses?: string[] }[] | string[]; created_by: string; closed: boolean; created_at: string };
type Vote = { poll_id: string; user_id: string; choice: number };
const label = (o: Poll['options'][number]) => (typeof o === 'string' ? o : o.label);

function useGems() {
  const [gems, setGems] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    supabase.from('hidden_gems').select('course_id,score').limit(2000)
      .then(({ data }) => setGems(new Map(((data ?? []) as { course_id: string; score: number }[]).map(g => [g.course_id, Number(g.score)]))), () => {});
  }, []);
  return gems;
}

/** Highly ranked courses most of the group hasn't played. */
export function NotPlayed({ pins, members }: { pins: PinScore[]; members: number }) {
  const { courses, world, launched } = useStore();
  const gems = useGems();
  const [area, setArea] = useState<'home' | 'world'>('home');
  const worldMap = useMemo(() => new Map((launched ? world.slice(0, 100) : []).map((w, i) => [w.course_id, 100 - i])), [world, launched]);
  const list = useMemo(() => {
    const all = unplayed([...courses.values()], pins, members, worldMap, gems);
    const home = new Set(['England', 'Scotland', 'Wales', 'Northern Ireland', 'Ireland']);
    return all.filter(x => (area === 'home') === home.has(x.co.country ?? '')).slice(0, 25);
  }, [courses, pins, members, worldMap, gems, area]);
  return (
    <Card style={{ gap: 4 }}>
      <Serif size={22}>Not played yet</Serif>
      <Body muted size={14}>Highly regarded courses that most of the group hasn't played. A good place to look for the next trip.</Body>
      <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10 }}>
        <Chip label="Britain & Ireland" on={area === 'home'} onPress={() => setArea('home')} />
        <Chip label="Worldwide" on={area === 'world'} onPress={() => setArea('world')} />
      </View>
      {list.map((x, i) => <CourseRow key={x.co.id} pos={i + 1} co={x.co} note={x.played ? `${x.played} of ${members} played` : 'Nobody has played it'} />)}
    </Card>
  );
}

/** Trip ideas (2 to 5 courses close together) and the group's polls on how many courses and which trip. */
export function TripsAndPolls({ groupId, pins, members, uid, isMember }: { groupId: string; pins: PinScore[]; members: number; uid?: string; isMember: boolean }) {
  const c = useColors();
  const { courses, world, launched, course } = useStore();
  const gems = useGems();
  const [polls, setPolls] = useState<Poll[] | null>(null);
  const [votes, setVotes] = useState<Vote[]>([]);
  const [n, setN] = useState(3);
  const [picked, setPicked] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [bookNote, setBookNote] = useState<string | null>(null);
  const [partners, setPartners] = useState<{ name: string; url: string; blurb: string | null; countries: string[]; regions: string[] }[]>([]);
  useEffect(() => { supabase.from('travel_partners').select('name,url,blurb,countries,regions').then(({ data }) => setPartners((data ?? []) as any), () => {}); }, []);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('group_polls').select('*').eq('group_id', groupId).order('created_at', { ascending: false }).limit(20);
    if (error) { setPolls([]); return setMsg("Polls aren't switched on yet."); }
    setPolls((data ?? []) as Poll[]);
    const ids = (data ?? []).map(p => p.id);
    const { data: v } = ids.length ? await supabase.from('poll_votes').select('poll_id,user_id,choice').in('poll_id', ids) : { data: [] };
    setVotes((v ?? []) as Vote[]);
  }, [groupId]);
  useEffect(() => { load(); }, [load]);

  // Once the group has voted on how many courses, plan for the winning number.
  const countPoll = polls?.find(p => p.kind === 'count');
  useEffect(() => {
    if (!countPoll) return;
    const tally = countPoll.options.map((_, i) => votes.filter(v => v.poll_id === countPoll.id && v.choice === i).length);
    const best = tally.indexOf(Math.max(...tally));
    const num = parseInt(label(countPoll.options[best]), 10);
    if (Math.max(...tally) > 0 && num >= 2 && num <= 5) setN(num);
  }, [countPoll?.id, votes]);

  const worldMap = useMemo(() => new Map((launched ? world.slice(0, 100) : []).map((w, i) => [w.course_id, 100 - i])), [world, launched]);
  const pool = useMemo(() => unplayed([...courses.values()], pins, members, worldMap, gems), [courses, pins, members, worldMap, gems]);
  const trips = useMemo(() => suggestTrips(pool, n), [pool, n]);

  // Course by course: up to 8 good courses near the trip's base; everyone ticks the ones they want and
  // the most-ticked make the trip.
  const askCourses = async (t: Trip) => {
    setMsg('');
    const base = t.courses[0].co;
    const options = pool.filter(x => x.co.country === base.country && km(base, x.co) <= 70).sort((a, b) => b.note - a.note).slice(0, 8).map(x => ({ label: x.co.name, courses: [x.co.id] }));
    if (options.length < 2) return setMsg('Not enough courses nearby for a vote.');
    const { error } = await supabase.from('group_polls').insert({ group_id: groupId, kind: 'courses', pick: Math.min(n, options.length), question: `Which courses around ${t.region}? Tick all you'd play.`, options });
    if (error) return setMsg("Couldn't start the poll.");
    tap(); load();
  };
  const ask = async (kind: 'count' | 'trip') => {
    setMsg('');
    const options = kind === 'count'
      ? ['2 courses', '3 courses', '4 courses', '5 courses']
      : trips.filter(t => picked.includes(t.key)).map(t => ({ label: `${t.region} (${t.courses.length})`, courses: t.courses.map(x => x.co.id) }));
    if (options.length < 2) return setMsg('Pick at least two trips to put to a vote.');
    const { error } = await supabase.from('group_polls').insert({ group_id: groupId, kind, question: kind === 'count' ? 'How many courses should the trip be?' : 'Which trip should we take?', options });
    if (error) return setMsg("Couldn't start the poll.");
    tap(); setPicked([]); load();
  };
  const vote = async (p: Poll, choice: number) => {
    if (!uid) return;
    tap();
    if (p.kind === 'courses') {  // tick or untick
      const had = votes.some(v => v.poll_id === p.id && v.user_id === uid && v.choice === choice);
      setVotes(vs => had ? vs.filter(v => !(v.poll_id === p.id && v.user_id === uid && v.choice === choice)) : [...vs, { poll_id: p.id, user_id: uid, choice }]);
      const { error } = had
        ? await supabase.from('poll_votes').delete().eq('poll_id', p.id).eq('user_id', uid).eq('choice', choice)
        : await supabase.from('poll_votes').insert({ poll_id: p.id, choice });
      if (error) load();
      return;
    }
    setVotes(vs => [...vs.filter(v => !(v.poll_id === p.id && v.user_id === uid)), { poll_id: p.id, user_id: uid, choice }]);
    await supabase.from('poll_votes').delete().eq('poll_id', p.id).eq('user_id', uid);
    const { error } = await supabase.from('poll_votes').insert({ poll_id: p.id, choice });
    if (error) load();
  };
  const close = async (p: Poll) => { await supabase.from('group_polls').update({ closed: true }).eq('id', p.id); load(); };

  const TripCard = ({ t, selectable }: { t: Trip; selectable: boolean }) => {
    const on = picked.includes(t.key);
    return (
      <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingVertical: 12, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Serif size={19}>{t.region}</Serif>
            <Body muted size={13}>{t.country} · {t.courses.length} courses within {Math.max(5, t.spreadKm)} km</Body>
          </View>
          {selectable ? <Chip label={on ? 'In the poll ✓' : 'Add to poll'} on={on} onPress={() => setPicked(p => on ? p.filter(k => k !== t.key) : [...p, t.key])} /> : null}
        </View>
        {t.courses.map(x => (
          <Body key={x.co.id} size={15} onPress={() => router.push(`/course/${x.co.id}`)}>· {x.co.name}{x.played ? <Body muted size={13}>  {x.played} played</Body> : null}</Body>
        ))}
        <View style={{ flexDirection: 'row', gap: 18, flexWrap: 'wrap' }}>
          {selectable ? <Body size={14} style={{ textDecorationLine: 'underline' }} onPress={() => askCourses(t)}>Vote on the courses</Body> : null}
          <Body size={14} style={{ textDecorationLine: 'underline' }} onPress={() => setBookNote(bookNote === t.key ? null : t.key)}>Book this trip</Body>
        </View>
        {bookNote === t.key ? (() => {
          const fit = partners.filter(p => (!p.countries.length || p.countries.includes(t.country)) && (!p.regions.length || p.regions.includes(t.region)));
          return fit.length ? fit.map(p => (
            <Body key={p.url} size={14} onPress={() => Linking.openURL(p.url)}><Body size={14} style={{ textDecorationLine: 'underline' }}>{p.name}</Body>{p.blurb ? <Body muted size={13}>  {p.blurb}</Body> : null}</Body>
          )) : <Body muted size={14} style={{ fontFamily: serifItalic }}>Booking a whole trip through golf travel partners is coming soon. For now, each course page has its own booking link where the club offers one.</Body>;
        })() : null}
      </View>
    );
  };

  return (
    <>
      {isMember ? (
        <Card style={{ gap: 6 }}>
          <Serif size={22}>Polls</Serif>
          {polls === null ? <Body muted>Loading…</Body> : null}
          {polls?.map(p => {
            const tally = p.options.map((_, i) => votes.filter(v => v.poll_id === p.id && v.choice === i).length);
            const multi = p.kind === 'courses';
            const voters = new Set(votes.filter(v => v.poll_id === p.id).map(v => v.user_id)).size;
            const total = multi ? Math.max(1, voters) : tally.reduce((a, b) => a + b, 0);
            const mineSet = new Set(votes.filter(v => v.poll_id === p.id && v.user_id === uid).map(v => v.choice));
            const lead = Math.max(...tally);
            // the courses making the cut: the top `pick` by ticks (ties go to the earlier, better-regarded one)
            const cut = new Set(multi ? tally.map((t, i) => [t, i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, p.pick ?? 3).filter(([t]) => t > 0).map(([, i]) => i) : []);
            return (
              <View key={p.id} style={{ borderTopWidth: 1, borderTopColor: c.line, paddingVertical: 10, gap: 6 }}>
                <Body style={{ fontWeight: '700' }}>{p.question}{p.closed ? <Body muted size={13}>  closed</Body> : null}</Body>
                {p.options.map((o, i) => {
                  const share = total ? tally[i] / total : 0;
                  const mine = mineSet.has(i) ? i : -1;
                  const cs = typeof o === 'string' ? [] : o.courses ?? [];
                  return (
                    <Pressable key={i} disabled={p.closed} onPress={() => vote(p, i)} accessibilityRole="button" accessibilityLabel={`Vote for ${label(o)}`}
                      style={{ borderWidth: 1, borderColor: mine === i ? c.ink : c.line, borderRadius: 12, overflow: 'hidden' }}>
                      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${share * 100}%`, backgroundColor: c.soft }} />
                      <View style={{ paddingHorizontal: 12, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Body size={15} style={{ fontWeight: mine === i || cut.has(i) || (!multi && p.closed && tally[i] === lead && lead > 0) ? '700' : '400' }}>{label(o)}{mine === i ? '  ✓' : ''}</Body>
                          {multi && cut.has(i) ? <Body muted size={12} style={{ fontFamily: serifItalic }}>making the trip</Body> : null}
                          {cs.length && !multi ? <Body muted size={12} numberOfLines={2}>{cs.map(id => course(id).name).join(' · ')}</Body> : null}
                        </View>
                        <Body muted size={13}>{tally[i]}</Body>
                      </View>
                    </Pressable>
                  );
                })}
                {multi ? <Body muted size={13}>Tick every course you'd play. The {p.pick ?? 3} with the most ticks make the trip.</Body> : null}
                <Body muted size={13}>{multi ? voters : total} of {members} voted{!p.closed && p.created_by === uid ? '  ·  ' : ''}{!p.closed && p.created_by === uid ? <Body size={13} style={{ textDecorationLine: 'underline' }} onPress={() => close(p)}>Close poll</Body> : null}</Body>
              </View>
            );
          })}
          {polls && !polls.length && !msg ? <Body muted size={14}>No polls yet. Start with how many courses the trip should be.</Body> : null}
          {!countPoll || countPoll.closed ? <Button kind="ghost" title="Ask: how many courses?" onPress={() => ask('count')} /> : null}
          {msg ? <Body muted size={14}>{msg}</Body> : null}
        </Card>
      ) : null}
      <Card style={{ gap: 4 }}>
        <Serif size={22}>Trip ideas</Serif>
        <Body muted size={14}>Highly regarded courses close together that most of the group hasn't played.{countPoll && votes.some(v => v.poll_id === countPoll.id) ? ' Planned for the number of courses the group voted for.' : ''}</Body>
        <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <Body muted size={14} style={{ fontFamily: serif }}>Courses</Body>
          {[2, 3, 4, 5].map(k => <Chip key={k} label={String(k)} on={n === k} onPress={() => setN(k)} />)}
        </View>
        {trips.length ? trips.map(t => <TripCard key={t.key} t={t} selectable={isMember} />) : <Body muted>No trip ideas for {n} courses yet.</Body>}
        {isMember && picked.length ? <Button title={`Put ${picked.length} trip${picked.length === 1 ? '' : 's'} to a vote`} onPress={() => ask('trip')} style={{ marginTop: 8 }} /> : null}
      </Card>
    </>
  );
}
