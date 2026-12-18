export const TYPES = ['Links', 'Parkland', 'Heathland', 'Sandbelt', 'Sand hills', 'Clifftop', 'Desert', 'Mountain', 'Moorland', 'Woodland'] as const;
export type Band = 'loved' | 'fine' | 'disliked';
export const BANDS: { k: Band; label: string }[] = [
  { k: 'loved', label: 'Loved it' },
  { k: 'fine', label: 'It was fine' },
  { k: 'disliked', label: "Didn't like it" },
];
export type Course = { id: string; name: string; place: string | null; country: string | null; type: string; booking_url: string | null; verified?: boolean; region?: string | null; lat?: number | null; lon?: number | null; holes?: number | null; website?: string | null; type_locked?: boolean; access?: 'public' | 'resort' | 'semi-private' | 'private' | null };
export type Gem = { course_id: string; name: string; place: string | null; country: string | null; type: string; score: number; mean_score: number; golfers: number; median_fee: number | null; fee_reports: number; hidden: boolean; points_per_100: number | null };
export type PinScore = { user_id: string; course_id: string; band: Band; position: number; played_on: string | null; score: number; rank: number };
export type WorldRow = { course_id: string; name: string; place: string | null; country: string | null; type: string; score: number; golfers: number; world_rank: number };
export type Profile = { id: string; username: string; display_name: string | null; avatar_path?: string | null; bio?: string | null; home_course?: string | null; handicap?: number | null; created_at?: string };
export const nameOf = (p: { username: string; display_name: string | null } | null | undefined) => (p ? p.display_name || `@${p.username}` : 'A golfer');
export const where = (c: { place: string | null; country: string | null; region?: string | null }) =>
  [c.place, c.region && c.region !== c.place ? c.region : null, c.country].filter(Boolean).join(', ');
export const f1 = (x: number) => (Math.round(Number(x) * 10) / 10).toFixed(1);
export const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
export type Progress = { golfers: number; pins: number; qualifying_courses: number; min_golfers: number; launch_courses: number };
