import { supabase } from './supabase';

export type Group = { id: string; name: string; description: string | null; is_private: boolean; created_by: string; created_at: string; members?: number };
export type GroupRow = { course_id: string; score: number; mean_score: number; golfers: number; members: number; group_rank: number };

export async function myGroups(uid: string): Promise<Group[]> {
  const { data: mem, error } = await supabase.from('group_members').select('group_id').eq('user_id', uid);
  if (error) throw error;
  const ids = (mem ?? []).map(m => m.group_id as string);
  if (!ids.length) return [];
  const [{ data: gs }, { data: all }] = await Promise.all([
    supabase.from('groups').select('id,name,description,is_private,created_by,created_at').in('id', ids),
    supabase.from('group_members').select('group_id').in('group_id', ids),
  ]);
  const n = new Map<string, number>();
  (all ?? []).forEach(r => n.set(r.group_id, (n.get(r.group_id) ?? 0) + 1));
  return ((gs ?? []) as Group[]).map(g => ({ ...g, members: n.get(g.id) ?? 1 })).sort((a, b) => a.name.localeCompare(b.name));
}
export async function findGroups(q: string): Promise<Group[]> {
  const t = q.trim().replace(/[%,()*\\]/g, '');
  if (t.length < 2) return [];
  const { data, error } = await supabase.from('groups').select('id,name,description,is_private,created_by,created_at').eq('is_private', false).ilike('name', `%${t}%`).limit(20);
  if (error) throw error;
  return data as Group[];
}
export const createGroup = async (name: string, description: string, isPrivate: boolean) => {
  const { data, error } = await supabase.rpc('create_group', { p_name: name, p_description: description, p_private: isPrivate });
  if (error) throw error;
  return data as string;
};
export const joinByCode = async (code: string) => {
  const { data, error } = await supabase.rpc('join_group', { p_code: code });
  if (error) throw new Error(error.code === 'P0002' ? 'No group has that code. Check it and try again.'
    : error.code === '54000' ? 'Too many wrong codes. Try again in an hour.' : error.message);
  if (!data) throw new Error('No group has that code. Check it and try again.');
  return data as string;
};
export const joinPublic = async (id: string) => {
  const { data, error } = await supabase.rpc('join_group', { p_group: id });
  if (error) throw error;
  return data as string;
};

// Codes are 10 characters, shown as ABCDE-FGHJK so they are easy to read out.
export const cleanCode = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
export const showCode = (code: string | null) => { const s = cleanCode(code ?? ''); return s.length > 5 ? `${s.slice(0, 5)}-${s.slice(5)}` : s; };
