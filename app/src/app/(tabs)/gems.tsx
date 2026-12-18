import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { CourseRow } from '../../components/rows';
import { Screen } from '../../components/screen';
import { SkeletonRows } from '../../components/skeleton';
import { Body, Card, Chip, Serif, Title } from '../../components/ui';
import { useStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { serif, serifItalic, useColors } from '../../lib/theme';
import { f1, plural, type Gem } from '../../lib/types';

type Kind = 'few' | 'value';

export default function Gems() {
  const c = useColors();
  const { course, mine, reload } = useStore();
  const [kind, setKind] = useState<Kind>('few');
  const [gems, setGems] = useState<Gem[] | null>(null);
  const [cfg, setCfg] = useState({ min: 3, max: 30 });
  const [err, setErr] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [g, k] = await Promise.all([
      supabase.from('hidden_gems').select('*').limit(1000),
      supabase.from('ranking_config').select('*').maybeSingle(),
    ]);
    if (g.error) { setErr("Hidden gems aren't switched on yet."); setGems([]); return; }
    setErr(''); setGems(g.data as Gem[]);
    if (k.data?.gems_min_golfers) setCfg({ min: k.data.gems_min_golfers, max: k.data.gems_max_golfers });
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const mineMap = new Map(mine.map(r => [r.course_id, r]));
  const rows = (gems ?? []).filter(g => (kind === 'few' ? g.hidden : g.points_per_100 != null))
    .sort((a, b) => kind === 'few' ? b.score - a.score : (b.points_per_100 ?? 0) - (a.points_per_100 ?? 0)).slice(0, 50);

  return (
    <Screen refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await Promise.all([reload(), load()]); setRefreshing(false); }}>
      <Card style={{ gap: 8 }}>
        <Title size={36} style={{ textAlign: 'center' }}>Hidden gems</Title>
        <Body muted style={{ textAlign: 'center', maxWidth: 600, alignSelf: 'center' }}>
          {kind === 'few'
            ? `Courses golfers rate highly that few have played: at least ${cfg.min} golfers, but no more than ${cfg.max}. Scored the same fair way as the Top 100.`
            : 'The most score for your money, from the green fees golfers paid.'}
        </Body>
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', marginVertical: 8 }}>
          <Chip label="Loved by the few" on={kind === 'few'} onPress={() => setKind('few')} />
          <Chip label="Best value" on={kind === 'value'} onPress={() => setKind('value')} />
        </View>
        {gems === null ? <SkeletonRows n={5} />
          : rows.length ? rows.map((g, i) => {
            const m = mineMap.get(g.course_id);
            const note = [plural(g.golfers, 'golfer'), m ? `your #${m.rank}` : null].filter(Boolean).join(' · ');
            const row = <CourseRow key={g.course_id} pos={i + 1} co={course(g.course_id)} note={note} right={
              <View style={{ alignItems: 'flex-end' }}>
                <Body style={{ fontFamily: serif, fontSize: 24 }}>{f1(g.score)}</Body>
                {kind === 'value' && g.median_fee != null ? <Body muted size={13}>£{g.median_fee} a round</Body> : null}
              </View>} />;
            // Gems you've played are picked out in green.
            return m ? <View key={g.course_id} style={{ backgroundColor: c.good, borderRadius: 14, paddingHorizontal: 8 }}>{row}</View> : row;
          }) : (
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 20 }}>
              <Body muted style={{ fontFamily: serifItalic, fontSize: 17 }}>{err || 'Coming soon'}</Body>
              <Body muted style={{ textAlign: 'center', maxWidth: 480 }}>
                {kind === 'few'
                  ? `A course appears here once ${cfg.min} golfers have pinned it. Pin the quiet courses you love to put them on the map.`
                  : 'Add the green fee you paid when you pin a course. Once a few golfers have, the best value courses show here.'}
              </Body>
            </View>
          )}
      </Card>
      <YourGems gems={gems} max={cfg.max} />
    </Screen>
  );
}

/**
 * Your uncovered gems: courses you've played and loved that few golfers on pinned have. Once hidden
 * gems are live these are the gems on that list you've played; until then, your loved courses that
 * no more than the gem limit of golfers have pinned.
 */
function YourGems({ gems, max }: { gems: Gem[] | null; max: number }) {
  const c = useColors();
  const { mine, course, session } = useStore();
  const [counts, setCounts] = useState<Map<string, number> | null>(null);
  const loved = useMemo(() => mine.filter(r => Number(r.score) >= 6.8), [mine]);
  useEffect(() => {
    if (!session || !loved.length) return setCounts(new Map());
    supabase.rpc('course_golfer_counts', { p_ids: loved.map(r => r.course_id).slice(0, 200) }).then(({ data, error }) =>
      setCounts(error ? new Map() : new Map(((data ?? []) as { course_id: string; golfers: number }[]).map(r => [r.course_id, r.golfers]))), () => setCounts(new Map()));
  }, [session, loved]);
  if (!session || !mine.length || gems === null || counts === null) return null;
  const onList = new Map(gems.filter(g => g.hidden).map(g => [g.course_id, g]));
  const rows = (onList.size ? mine.filter(r => onList.has(r.course_id)) : loved.filter(r => (counts.get(r.course_id) ?? 1) <= max))
    .sort((a, b) => Number(b.score) - Number(a.score)).slice(0, 10);
  return (
    <Card style={{ gap: 4 }}>
      <Serif size={22}>Your uncovered gems</Serif>
      <Body muted size={14} style={{ marginBottom: 4 }}>Courses you've played and loved that few golfers on pinned have found.</Body>
      {rows.length ? rows.map(r => {
        const n = onList.get(r.course_id)?.golfers ?? counts.get(r.course_id) ?? 1;
        return (
          <View key={r.course_id} style={{ backgroundColor: c.good, borderRadius: 14, paddingHorizontal: 8, marginTop: 4 }}>
            <CourseRow co={course(r.course_id)} note={n <= 1 ? 'only you on pinned' : `${plural(n, 'golfer')} on pinned`} right={<Body style={{ fontFamily: serif, fontSize: 22, color: c.goodInk }}>{f1(r.score)}</Body>} />
          </View>
        );
      }) : <Body muted size={14} style={{ paddingVertical: 6 }}>None yet. Pin the quiet courses you love and they'll show up here.</Body>}
    </Card>
  );
}
