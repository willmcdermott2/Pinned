import type { Session } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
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
};
const Ctx = createContext<Store | null>(null);
export const useStore = () => useContext(Ctx)!;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [courses, setCourses] = useState(new Map<string, Course>());
  const [mine, setMine] = useState<PinScore[]>([]);
  const [world, setWorld] = useState<WorldRow[]>([]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const uid = session?.user.id ?? null;

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const reload = useCallback(async () => {
    try {
      const [c, w, m, p, g] = await Promise.all([
        supabase.from('courses').select('id,name,place,country,type,booking_url').order('name').limit(5000),
        supabase.from('world_rankings').select('*').order('world_rank').limit(2000),
        uid ? supabase.from('pin_scores').select('*').eq('user_id', uid).order('rank') : Promise.resolve({ data: [], error: null }),
        uid ? supabase.from('profiles').select('id,username,display_name').eq('id', uid).maybeSingle() : Promise.resolve({ data: null, error: null }),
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

  useEffect(() => { reload(); }, [reload]);

  const value = useMemo<Store>(() => ({
    ready, error, session, profile, courses, mine, world, progress, reload,
    launched: !!progress && progress.qualifying_courses >= progress.launch_courses,
    course: id => courses.get(id) ?? { id, name: 'Unknown course', place: '', country: '', type: 'Other', booking_url: null },
    addCourse: c => setCourses(prev => new Map(prev).set(c.id, c)),
  }), [ready, error, session, profile, courses, mine, world, progress, reload]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
