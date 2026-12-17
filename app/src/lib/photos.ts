import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { supabase } from './supabase';

export type Visibility = 'public' | 'friends' | 'private';
export type Photo = { id: string; user_id: string; course_id: string; storage_path: string; caption: string | null; visibility: Visibility; created_at: string; url?: string; by?: string };
const BUCKET = 'course-photos';

// Reads visible photos (the database's rules decide what this person may see),
// then signs short-lived links and looks up who posted each one.
export async function listPhotos(opts: { courseId?: string; userId?: string; userIds?: string[]; limit?: number } = {}): Promise<Photo[]> {
  let q = supabase.from('photos').select('*').order('created_at', { ascending: false }).limit(opts.limit ?? 60);
  if (opts.courseId) q = q.eq('course_id', opts.courseId);
  if (opts.userId) q = q.eq('user_id', opts.userId);
  if (opts.userIds) q = q.in('user_id', opts.userIds.length ? opts.userIds : ['00000000-0000-0000-0000-000000000000']);
  const { data, error } = await q;
  if (error) throw error;
  const list = (data ?? []) as Photo[];
  if (!list.length) return list;
  const [{ data: signed }, { data: people }] = await Promise.all([
    supabase.storage.from(BUCKET).createSignedUrls(list.map(p => p.storage_path), 60 * 60),
    supabase.from('profiles').select('id,username,display_name,avatar_path').in('id', [...new Set(list.map(p => p.user_id))]),
  ]);
  const urls = new Map((signed ?? []).map(s => [s.path, s.signedUrl]));
  const names = new Map((people ?? []).map(p => [p.id, p.display_name || `@${p.username}`]));
  return list.map(p => ({ ...p, url: urls.get(p.storage_path) ?? undefined, by: names.get(p.user_id) }));
}

// Shrinks to at most 2000px on the long side and saves as JPEG before upload.
export async function uploadPhoto(uid: string, courseId: string, uri: string, width: number, height: number, caption: string, visibility: Visibility) {
  const long = Math.max(width || 0, height || 0);
  const ctx = ImageManipulator.manipulate(uri);
  if (long > 2000) ctx.resize(width >= height ? { width: 2000 } : { height: 2000 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
  const body = await (await fetch(out.uri)).arrayBuffer();
  const rand = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const path = `${uid}/${rand}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg' });
  if (up.error) throw up.error;
  const { error } = await supabase.from('photos').insert({ course_id: courseId, storage_path: path, caption: caption.trim() || null, visibility });
  if (error) { await supabase.storage.from(BUCKET).remove([path]); throw error; }
}

export async function deletePhoto(p: Photo) {
  const { error } = await supabase.from('photos').delete().eq('id', p.id);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([p.storage_path]);
}
