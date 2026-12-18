import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { emptySocial, getSeen, loadSocial, setSeen, type Social } from './social';
import { supabase } from './supabase';
import type { Course, PinScore, Profile, Progress, WorldRow } from './types';

type Store = {
  ready: boolean;
  error: string | null;
  session: Session | null;
  profile: Profile | null;
  courses: Map<string, Course>;
  mine: PinScore[];
  world: WorldRow[];
  progress: Progress | null;
  launched: boolean;
  course: (id: string) => Course;
  reload: () => Promise<void>;
  addCourse: (c: Course) => void;
  social: Social;
  bucket: string[];
  hero: (courseId: string) => string | null;
  /** Credit line for a licensed hero photo (e.g. "Jane Doe, CC BY-SA 4.0"), or null for the owner's own. */
  heroCredit: (courseId: string) => string | null;
  toggleBucket: (courseId: string) => Promise<void>;
  reloadSocial: () => Promise<void>;
  unread: number;
  markSeen: () => void;
};
// The API returns at most 1000 rows a request, so courses come in pages.
const BASE = 'id,name,place,country,type,booking_url,verified';
async function loadCourses(): Promise<{ data: Course[] | null; error: any }> {
  const page = (cols: string, i: number, count = false) => supabase.from('courses').select(cols, count ? { count: 'estimated' } : undefined).order('id').range(i * 1000, i * 1000 + 999);
  // Newer columns are tried first; an older database without them still loads.
  let first: Awaited<ReturnType<typeof page>> | null = null, cols = BASE;
  for (const c of [`${BASE},lat,lon,holes,website,region,type_locked,access`, `${BASE},lat,lon,holes,website,region,type_locked`, `${BASE},lat,lon,holes,website,region`, `${BASE},lat,lon,holes,website`, BASE]) {
    first = await page(c, 0, true); cols = c;
    if (!first.error) break;
  }
  // About 27,000 courses worldwide: fetch the rest of the pages eight at a time.
  const pages = [first!];
  const total = Math.min(first!.count ?? 0, 100000);
  let i = 1;
  while (pages[pages.length - 1].data?.length === 1000 && i < 100) {
    const n = Math.max(1, Math.min(8, Math.ceil((total - i * 1000) / 1000)));
    const more = await Promise.all(Array.from({ length: n }, (_, k) => page(cols, i + k)));
    pages.push(...more); i += n;
    if (more.some(m => m.error || (m.data?.length ?? 0) < 1000)) break;
  }
  const err = pages.find(p => p.error)?.error;
  if (err) return { data: null, error: err };
  const all = pages.flatMap(p => (p.data ?? []) as unknown as Course[]);
  return { data: all.sort((a, b) => a.name.localeCompare(b.name)), error: null };
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

// hold: while the opening animation plays, wait before the heavy first load so the animation stays smooth.
export function StoreProvider({ children, hold = false, onReady }: { children: ReactNode; hold?: boolean; onReady?: () => void }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [courses, setCourses] = useState(new Map<string, Course>());
  const [mine, setMine] = useState<PinScore[]>([]);
  const [world, setWorld] = useState<WorldRow[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [social, setSocial] = useState<Social>(emptySocial);
  const [seen, setSeenAt] = useState('');
  const [bucket, setBucket] = useState<string[]>([]);
  const [heroes, setHeroes] = useState<Map<string, string>>(new Map());
  const [ownHeroes, setOwnHeroes] = useState<Set<string>>(new Set());
  const [heroCredits, setHeroCredits] = useState<Map<string, string>>(new Map());
  // Course hero photos: files named <course id>.jpg in the public course-heroes bucket.
  useEffect(() => {
    supabase.storage.from('course-heroes').list('', { limit: 1000, sortBy: { column: 'name', order: 'asc' } }).then(({ data }) => {
      const m = new Map<string, string>();
      for (const f of data ?? []) {
        const id = f.name.replace(/\.(jpe?g|png|webp)$/i, '').toLowerCase();
        if (id !== f.name) m.set(id, supabase.storage.from('course-heroes').getPublicUrl(f.name).data.publicUrl + (f.updated_at ? `?v=${Date.parse(f.updated_at)}` : ''));
      }
      setHeroes(prev => { const n = new Map(prev); for (const [k, v] of m) n.set(k, v); return n; });
      setOwnHeroes(new Set(m.keys()));
    }, () => {});
    // Licensed photos (Wikimedia Commons etc.) fill in where the bucket has none; the bucket wins.
    supabase.from('course_hero_photos').select('course_id,url,credit,licence').then(({ data }) => {
      const m = new Map<string, string>();
      for (const r of data ?? []) m.set(r.course_id, `${r.credit}, ${r.licence}`);
      setHeroCredits(m);
      setHeroes(prev => { const n = new Map(prev); for (const r of data ?? []) if (!n.has(r.course_id)) n.set(r.course_id, r.url); return n; });
    }, () => {});
  }, []);
  const uid = session?.user.id ?? null;

  useEffect(() => { getSeen().then(setSeenAt).catch(() => {}); }, []);
  const reloadSocial = useCallback(async () => {
    if (!uid) return setSocial(emptySocial);
    try { setSocial(await loadSocial(uid)); } catch { /* friends need the latest database update; keep the rest working */ }
  }, [uid]);
  useEffect(() => { reloadSocial(); }, [reloadSocial]);
  const loadBucket = useCallback(async () => {
    if (!uid) return setBucket([]);
    const { data, error } = await supabase.from('bucket_list').select('course_id').eq('user_id', uid).order('added_at', { ascending: false });
    if (!error) setBucket((data ?? []).map(r => r.course_id as string));
  }, [uid]);
  useEffect(() => { loadBucket(); }, [loadBucket]);
  const toggleBucket = useCallback(async (courseId: string) => {
    if (!uid) return;
    const on = bucket.includes(courseId);
    setBucket(b => (on ? b.filter(x => x !== courseId) : [courseId, ...b]));
    const { error } = on
      ? await supabase.from('bucket_list').delete().eq('user_id', uid).eq('course_id', courseId)
      : await supabase.from('bucket_list').insert({ course_id: courseId });
    if (error) { await loadBucket(); throw error; }
  }, [uid, bucket, loadBucket]);
  const unread = social.notices.filter(n => n.at > seen).length;
  const markSeen = useCallback(() => {
    const at = social.notices[0]?.at;
    if (at && at > seen) { setSeenAt(at); setSeen(at).catch(() => {}); }
  }, [social, seen]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSession(data.session); setAuthChecked(true); }, () => setAuthChecked(true));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const reload = useCallback(async () => {
    try {
      const [c, w, m, p, g] = await Promise.all([
        loadCourses(),
        supabase.from('world_rankings').select('*').order('world_rank').limit(2000),
        uid ? supabase.from('pin_scores').select('*').eq('user_id', uid).order('rank') : Promise.resolve({ data: [], error: null }),
        uid ? supabase.from('profiles').select('*').eq('id', uid).maybeSingle() : Promise.resolve({ data: null, error: null }),
        supabase.from('ranking_progress').select('*').maybeSingle(),
      ]);
      const err = c.error || m.error || p.error;
      if (err) throw err;
      setCourses(new Map((c.data as Course[]).map(x => [x.id, x])));
      setWorld((w.data ?? []) as WorldRow[]);
      setMine(m.data as PinScore[]);
      setProfile(p.data as Profile | null);
      setProgress(g.data as Progress | null);
      setError(null);
    } catch (e: any) {
      setError(e?.message ?? 'Could not reach pinned.');
    } finally {
      setReady(true);
    }
  }, [uid]);

  // Load once the saved sign-in is known (not twice, signed out then in) and the intro has drawn.
  useEffect(() => { if (authChecked && !hold) reload(); }, [reload, authChecked, hold]);
  useEffect(() => { if (ready) onReady?.(); }, [ready]);
  const reloadAll = useCallback(async () => { await Promise.all([reload(), reloadSocial(), loadBucket()]); }, [reload, reloadSocial, loadBucket]);

  const value = useMemo<Store>(() => ({
    ready, error, session, profile, courses, mine, world, progress, reload: reloadAll, social, bucket, toggleBucket, hero: id => heroes.get(id) ?? null, heroCredit: id => ownHeroes.has(id) ? null : heroCredits.get(id) ?? null, reloadSocial, unread, markSeen,
    launched: !!progress && progress.qualifying_courses >= progress.launch_courses,
    course: id => courses.get(id) ?? { id, name: 'Unknown course', place: '', country: '', type: 'Other', booking_url: null },
    addCourse: c => setCourses(prev => new Map(prev).set(c.id, c)),
  }), [ready, error, session, profile, courses, mine, world, progress, reloadAll, social, bucket, toggleBucket, heroes, ownHeroes, heroCredits, reloadSocial, unread, markSeen]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
