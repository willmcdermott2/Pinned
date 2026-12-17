import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { CourseRow } from '../../components/rows';
import { Screen } from '../../components/screen';
import { SkeletonRows } from '../../components/skeleton';
import { Body, Card, Chip, Title } from '../../components/ui';
import { useStore } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { serif, serifItalic } from '../../lib/theme';
import { f1, plural, type Gem } from '../../lib/types';

type Kind = 'few' | 'value';

export default function Gems() {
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
            : 'The most score for your money, from green fees golfers report when they pin. Only courses rated above the average make the list.'}
        </Body>
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', marginVertical: 8 }}>
          <Chip label="Loved by the few" on={kind === 'few'} onPress={() => setKind('few')} />
          <Chip label="Best value" on={kind === 'value'} onPress={() => setKind('value')} />
        </View>
        {gems === null ? <SkeletonRows n={5} />
          : rows.length ? rows.map((g, i) => {
            const m = mineMap.get(g.course_id);
            const note = [plural(g.golfers, 'golfer'), m ? `your #${m.rank}` : null].filter(Boolean).join(' · ');
            return <CourseRow key={g.course_id} pos={i + 1} co={course(g.course_id)} note={note} right={
              <View style={{ alignItems: 'flex-end' }}>
                <Body style={{ fontFamily: serif, fontSize: 24 }}>{f1(g.score)}</Body>
                {kind === 'value' && g.median_fee != null ? <Body muted size={13}>£{g.median_fee} a round</Body> : null}
              </View>} />;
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
    </Screen>
  );
}
