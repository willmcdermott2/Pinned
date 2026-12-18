import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Text, View } from 'react-native';
import { tap } from '../lib/feel';
import { longDate, todayIso } from '../lib/dates';
import { listPhotos, type Photo, type Visibility } from '../lib/photos';
import { supabase } from '../lib/supabase';
import { useColors } from '../lib/theme';
import { TYPES, type Course } from '../lib/types';
import { Body, Button, Chip } from './ui';

/** Course type when pinning. Known types (from the course's own details) are locked; for the rest,
 *  golfers tag it and the most common answer is suggested. */
export function TypePicker({ co, value, onChange }: { co: Course & { custom?: boolean }; value: string | null; onChange: (t: string | null) => void }) {
  const c = useColors();
  const [tally, setTally] = useState<{ type: string; votes: number }[] | null>(null);
  const locked = !!(co.verified || co.type_locked || co.custom);
  useEffect(() => {
    setTally(null);
    if (locked) return;
    supabase.rpc('course_type_tally', { p_course: co.id }).then(({ data }) => setTally((data ?? []) as { type: string; votes: number }[]), () => setTally([]));
  }, [co.id, locked]);
  if (locked) return null;
  const total = (tally ?? []).reduce((s, r) => s + r.votes, 0);
  const top = tally?.[0];
  return (
    <View style={{ gap: 8 }}>
      <Body size={15} style={{ fontWeight: '600' }}>What type of course is it?</Body>
      <Body muted size={14}>
        {top ? `Suggested: ${top.type}. ${top.votes} of ${total} golfer${total === 1 ? '' : 's'} who've played it call it that.` : "We couldn't find its type. Be the first to say."}
      </Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TYPES.map(t => {
          const votes = tally?.find(r => r.type === t)?.votes;
          return <Chip key={t} label={votes ? `${t} · ${votes}` : t} on={(value ?? (top?.type ?? null)) === t} onPress={() => { tap(); onChange(value === t ? null : t); }} />;
        })}
      </View>
    </View>
  );
}

type Rate = { id: number; label: string; kind: string; amount: number; currency: string; source_url: string | null };
const money = (r: Rate) => `${r.currency === 'GBP' ? '£' : r.currency === 'EUR' ? '€' : r.currency === 'USD' ? '$' : r.currency + ' '}${Number(r.amount).toFixed(Number(r.amount) % 1 ? 2 : 0)}`;
const ASK: Record<string, string> = { twilight: 'Did you use the twilight rate?', early: 'Did you use the early-bird rate?' };

/** The visitors' green fee on the day you played, from the club's published rates. Golfers can't type
 *  a fee; where the club's rates aren't known yet, nothing shows. */
export function VisitorFee({ courseId, day, onFee }: { courseId: string; day: string; onFee: (amount: number | null) => void }) {
  const c = useColors();
  const [rates, setRates] = useState<Rate[]>([]);
  const [pick, setPick] = useState<number | null>(null);
  const on = day || todayIso();
  useEffect(() => {
    let live = true;
    supabase.rpc('visitor_fees_on', { p_course: courseId, p_day: on }).then(({ data }) => {
      if (!live) return;
      const list = (data ?? []) as Rate[];
      setRates(list); setPick(list[0]?.id ?? null); onFee(list[0] ? Number(list[0].amount) : null);
    }, () => { if (live) { setRates([]); onFee(null); } });
    return () => { live = false; };
  }, [courseId, on]);
  if (!rates.length) return null;
  const std = rates.find(r => r.kind === 'standard' || r.kind === 'winter') ?? rates[0];
  const offers = rates.filter(r => r !== std);
  const chosen = rates.find(r => r.id === pick) ?? std;
  return (
    <View style={{ gap: 8, padding: 14, borderRadius: 14, backgroundColor: c.soft }}>
      <Body size={15} style={{ fontWeight: '600' }}>Visitors' green fee{day ? ` on ${longDate(day)}` : ' today'}: {money(chosen)}</Body>
      <Body muted size={13}>{chosen.label}, per golfer in a four-ball, from the club's published rates.</Body>
      {offers.length ? <>
        <Body size={14}>{ASK[offers[0].kind] ?? 'Which rate did you pay?'}</Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {[std, ...offers].map(r => <Chip key={r.id} label={`${r === std ? 'No, ' + r.label.toLowerCase() : 'Yes, ' + r.label.toLowerCase()} · ${money(r)}`} on={chosen.id === r.id} onPress={() => { tap(); setPick(r.id); onFee(Number(r.amount)); }} />)}
        </View>
      </> : null}
    </View>
  );
}

export const VIS_LABEL: [Visibility, string][] = [['public', 'Everyone'], ['friends', 'Friends'], ['private', 'Only me']];

/** Pick several photos to add with this pin. */
export function PhotoAdder({ photos, onChange, vis, onVis }: { photos: ImagePicker.ImagePickerAsset[]; onChange: (p: ImagePicker.ImagePickerAsset[]) => void; vis: Visibility; onVis: (v: Visibility) => void }) {
  const c = useColors();
  async function add() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: 20, orderedSelection: true });
    if (!res.canceled) onChange([...photos, ...res.assets].slice(0, 20));
  }
  return (
    <View style={{ gap: 8 }}>
      <Body size={15} style={{ fontWeight: '600' }}>Photos from the round (optional)</Body>
      {photos.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {photos.map((p, i) => (
            <View key={p.uri + i}>
              <Image source={{ uri: p.uri }} style={{ width: 84, height: 84, borderRadius: 10, backgroundColor: c.soft }} />
              <Pressable onPress={() => onChange(photos.filter((_, j) => j !== i))} accessibilityLabel="Remove photo" hitSlop={8}
                style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontSize: 14, lineHeight: 16 }}>×</Text>
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}
      <Button kind="ghost" title={photos.length ? 'Add more photos' : 'Add photos'} onPress={add} />
      {photos.length ? <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Body muted size={14}>Who can see them:</Body>
        {VIS_LABEL.map(([v, l]) => <Chip key={v} label={l} on={vis === v} onPress={() => onVis(v)} />)}
      </View> : null}
    </View>
  );
}

/** When a friend tagged you in a round, offer their photos from that course to add to your own gallery. */
export function TaggedPhotos({ tagId, courseId, picked, onPicked }: { tagId: string; courseId: string; picked: Photo[]; onPicked: (p: Photo[]) => void }) {
  const c = useColors();
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [who, setWho] = useState('');
  useEffect(() => {
    (async () => {
      const { data: tag } = await supabase.from('pin_tags').select('tagger').eq('id', tagId).maybeSingle();
      if (!tag?.tagger) return;
      const list = await listPhotos({ courseId, userId: tag.tagger, limit: 40 }).catch(() => [] as Photo[]);
      setPhotos(list); setWho(list[0]?.by ?? 'Your friend');
    })();
  }, [tagId, courseId]);
  if (!photos.length) return null;
  const has = (p: Photo) => picked.some(x => x.id === p.id);
  return (
    <View style={{ gap: 8 }}>
      <Body size={15} style={{ fontWeight: '600' }}>{who} added {photos.length === 1 ? 'a photo' : `${photos.length} photos`} from this course. Add any to your gallery?</Body>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {photos.map(p => (
          <Pressable key={p.id} onPress={() => { tap(); onPicked(has(p) ? picked.filter(x => x.id !== p.id) : [...picked, p]); }} accessibilityRole="checkbox" accessibilityState={{ checked: has(p) }}
            style={{ borderRadius: 12, borderWidth: 3, borderColor: has(p) ? c.ink : 'transparent' }}>
            {p.url ? <Image source={{ uri: p.url }} style={{ width: 84, height: 84, borderRadius: 9, backgroundColor: c.soft }} /> : null}
            {has(p) ? <View style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: 11, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: c.bg, fontSize: 13 }}>✓</Text></View> : null}
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Body size={14} style={{ textDecorationLine: 'underline' }} onPress={() => onPicked(photos)}>Select all</Body>
        {picked.length ? <Body muted size={14} style={{ textDecorationLine: 'underline' }} onPress={() => onPicked([])}>Clear</Body> : null}
      </View>
    </View>
  );
}

const ACCESS: Record<string, [string, string]> = {
  public: ['Open to visitors', 'Anyone can book a tee time.'],
  resort: ['Resort course', 'Open to resort guests, and often to other visitors too.'],
  'semi-private': ['Visitors at set times', "A members' club that takes visitors on certain days or times."],
  private: ['Private', "You'll need to play with, or be introduced by, a member."],
};
/** Whether a visitor can get a game here, from the club's own details. Shows nothing until it's known. */
export function Access({ co, compact }: { co: Course; compact?: boolean }) {
  const c = useColors();
  const a = co.access ? ACCESS[co.access] : null;
  if (!a) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: compact ? 0 : 12, borderRadius: 14, backgroundColor: compact ? 'transparent' : c.soft }}>
      <View style={{ width: 9, height: 9, borderRadius: 5, marginTop: 6, backgroundColor: co.access === 'private' ? c.meh : co.access === 'semi-private' ? c.gold : c.course }} />
      <Body size={14} style={{ flex: 1 }}><Body size={14} style={{ fontWeight: '600' }}>{a[0]}.</Body> {a[1]}</Body>
    </View>
  );
}
