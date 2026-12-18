import { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { supabase } from '../lib/supabase';
import { useColors } from '../lib/theme';

// Top 100 stars next to a golfer's name: one star for more than 50 of the Top 100 played, two for all of them.
// Lookups are batched: every name on screen asks once, together.
const cache = new Map<string, number>();
const waiting = new Set<string>();
const subs = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
function want(id: string) {
  if (cache.has(id) || waiting.has(id)) return;
  waiting.add(id);
  if (timer) return;
  timer = setTimeout(async () => {
    const ids = [...waiting]; waiting.clear(); timer = null;
    const { data } = await supabase.rpc('top100_stars', { p_users: ids }).then(r => r, () => ({ data: null }));
    for (const id of ids) cache.set(id, 0);
    for (const r of (data ?? []) as { user_id: string; level: number }[]) cache.set(r.user_id, r.level);
    subs.forEach(f => f());
  }, 40);
}
export const starTitle = (level: number) => (level >= 2 ? 'Played the whole Top 100' : level === 1 ? 'Played more than 50 of the Top 100' : '');

export function useStarLevel(userId?: string | null) {
  const [, bump] = useState(0);
  useEffect(() => {
    if (!userId) return;
    const f = () => bump(n => n + 1);
    subs.add(f); want(userId);
    return () => { subs.delete(f); };
  }, [userId]);
  return userId ? cache.get(userId) ?? 0 : 0;
}

export function Stars({ userId, size = 13, color }: { userId?: string | null; size?: number; color?: string }) {
  const c = useColors();
  const level = useStarLevel(userId);
  if (!level) return null;
  return <Text accessibilityLabel={starTitle(level)} style={{ color: color ?? c.gold, fontSize: size, marginLeft: 3 }}>{level >= 2 ? '★★' : '★'}</Text>;
}
