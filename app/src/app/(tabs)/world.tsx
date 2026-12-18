import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Screen } from '../../components/screen';
import { CourseFeedList } from '../../components/coursefeed';
import { Body, Button, Card, Chip, Pill, Serif, Title } from '../../components/ui';
import { useStore } from '../../lib/store';
import { matchScore } from '../../lib/search';
import { serif, serifItalic, useColors } from '../../lib/theme';
import { f1, plural, TYPES, where } from '../../lib/types';

export default function World() {
  const c = useColors();
  const { world, mine, reload, launched, progress, session } = useStore();
  const [type, setType] = useState('All');
  const [q, setQ] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const myRank = new Map(mine.map(r => [r.course_id, r.rank]));
  const rows = (type === 'All' ? world : world.filter(r => r.type === type)).slice(0, 100).map((r, i) => ({ ...r, pos: i + 1 }));
  const shown = q.trim() ? rows.filter(r => matchScore({ ...r, id: r.course_id, booking_url: null }, q) > 0) : rows;

  const refresh = async () => { setRefreshing(true); await reload(); setRefreshing(false); };
  if (!session) return (
    <Screen>
      <Card style={{ gap: 12, alignItems: 'center', paddingVertical: 32 }}>
        <Title size={40} style={{ textAlign: 'center' }}>Top 100, decided by golfers</Title>
        <Body muted style={{ textAlign: 'center', maxWidth: 520 }}>The ranking is for golfers on pinned. Create a free account to see it, and pin the courses you've played to have your say.</Body>
        <Button title="Create an account" onPress={() => router.push('/auth?mode=signup')} />
        <Body size={15} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/auth')}>I already have one</Body>
      </Card>
    </Screen>
  );
  if (!launched) {
    const p = progress;
    const bars: [string, number, number][] = p ? [
      ['Courses with enough golfers', p.qualifying_courses, p.launch_courses],
    ] : [];
    return (
      <Screen refreshing={refreshing} onRefresh={refresh}>
        <Card style={{ gap: 12, alignItems: 'center', paddingVertical: 32 }}>
          <Body muted style={{ fontFamily: serifItalic, fontSize: 17 }}>Coming soon</Body>
          <Title size={40} style={{ textAlign: 'center' }}>Top 100, decided by you</Title>
          <Body muted style={{ textAlign: 'center', maxWidth: 560 }}>The Top 100, ranked by the golfers who've played them. It goes live once {p?.launch_courses ?? 100} courses each have {p?.min_golfers ?? 10} golfers behind them.</Body>
          {p ? <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginTop: 8 }}>
            {[[p.golfers, 'golfers'], [p.pins, 'courses pinned']].map(([n, l]) => (
              <View key={String(l)} style={{ backgroundColor: c.bg, borderRadius: 18, paddingVertical: 12, paddingHorizontal: 22, alignItems: 'center' }}><Title size={30}>{n}</Title><Body muted size={13}>{l}</Body></View>
            ))}
          </View> : null}
          {bars.map(([l, n, t]) => (
            <View key={l} style={{ width: '100%', maxWidth: 520, gap: 6 }}>
              <Body size={14}>{l}: {n} of {t}</Body>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: c.soft }}><View style={{ height: 8, borderRadius: 4, backgroundColor: c.accent, width: `${Math.min(100, (n / t) * 100)}%` }} /></View>
            </View>
          ))}
        </Card>
        <FeedBelow />
        <Pressable onPress={() => router.push('/gems')} accessibilityRole="button" style={({ pressed }) => ({ paddingVertical: 14, paddingHorizontal: 18, borderRadius: 18, borderWidth: 1, borderColor: c.line, opacity: pressed ? 0.7 : 1 })}>
          <Body size={15}><Body size={15} style={{ fontFamily: serifItalic, fontSize: 17 }}>Hidden gems</Body>  ·  courses golfers love that few have played ›</Body>
        </Pressable>
      </Screen>
    );
  }
  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await reload(); setRefreshing(false); }}>
      <Card style={{ gap: 8 }}>
        <Title size={40} style={{ textAlign: 'center' }}>{type === 'All' ? 'Top 100, decided by you' : `Top 100 ${type}, decided by you`}</Title>
        <Body muted style={{ textAlign: 'center', maxWidth: 620, alignSelf: 'center' }}>
          Ranked like IMDb: a course needs at least {progress?.min_golfers ?? 10} golfers to qualify, and its score is weighted toward the overall average until plenty of golfers have played it, so a handful of raves can't buy a place.
        </Body>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginVertical: 8 }}>
          {['All', ...TYPES].map(t => <Chip key={t} label={t} on={t === type} onPress={() => setType(t)} />)}
        </View>
        <TextInput value={q} onChangeText={setQ} placeholder="Find a course on the board" placeholderTextColor={c.mut} accessibilityLabel="Find a course on the board"
          style={{ minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 999, paddingHorizontal: 18, fontSize: 16, color: c.ink, backgroundColor: c.bg }} />
        {shown.length ? shown.map(r => (
          <Pressable key={r.course_id} onPress={() => router.push(`/course/${r.course_id}`)} accessibilityRole="button"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: c.line, opacity: pressed ? 0.7 : 1 })}>
            <Body style={{ fontFamily: serif, fontSize: 24, width: 36, textAlign: 'center', color: c.mut }}>{r.pos}</Body>
            <View style={{ flex: 1, gap: 3 }}>
              <Serif numberOfLines={2}>{r.name}</Serif>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Pill label={r.type} /><Body muted size={14}>{where(r)}{myRank.has(r.course_id) ? ` · your #${myRank.get(r.course_id)}` : ''}</Body>
              </View>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Body style={{ fontFamily: serif, fontSize: 26 }}>{f1(r.score)}</Body>
              <Body muted size={13}>{plural(r.golfers, 'golfer')}</Body>
            </View>
          </Pressable>
        )) : <Body muted style={{ textAlign: 'center', paddingVertical: 24 }}>{world.length ? 'No courses match.' : "No courses on the board yet. Pin the ones you've played to put the first names up."}</Body>}
      </Card>
      <FeedBelow />
      <Pressable onPress={() => router.push('/gems')} accessibilityRole="button" style={({ pressed }) => ({ paddingVertical: 14, paddingHorizontal: 18, borderRadius: 18, borderWidth: 1, borderColor: c.line, opacity: pressed ? 0.7 : 1 })}>
        <Body size={15}><Body size={15} style={{ fontFamily: serifItalic, fontSize: 17 }}>Hidden gems</Body>  ·  courses golfers love that few have played ›</Body>
      </Pressable>
    </Screen>
  );
}

// The course feed under the ranking: movers and news from clubs.
function FeedBelow() {
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Title size={28}>Course feed</Title>
        <Body size={14} style={{ textDecorationLine: 'underline' }} onPress={() => router.push('/course-feed')}>Open ›</Body>
      </View>
      <CourseFeedList />
    </View>
  );
}
