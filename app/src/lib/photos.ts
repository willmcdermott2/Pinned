import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File, Paths } from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { Platform } from 'react-native';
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

/** Uploads several picked photos one after another; reports progress as (done, total). Returns how many failed. */
export async function uploadMany(uid: string, courseId: string, assets: { uri: string; width: number; height: number }[], caption: string, visibility: Visibility, onProgress?: (done: number, total: number) => void) {
  let failed = 0;
  for (let i = 0; i < assets.length; i++) {
    try { await uploadPhoto(uid, courseId, assets[i].uri, assets[i].width, assets[i].height, caption, visibility); }
    catch { failed++; }
    onProgress?.(i + 1, assets.length);
  }
  return failed;
}

/** Copies someone else's photo (one you can see) into your own gallery as a new file you own. */
export async function copyPhoto(uid: string, p: Photo, visibility: Visibility) {
  if (!p.url) throw new Error('Photo link expired. Pull to refresh and try again.');
  const body = await (await fetch(p.url)).arrayBuffer();
  const path = `${uid}/${Math.random().toString(36).slice(2) + Date.now().toString(36)}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg' });
  if (up.error) throw up.error;
  const { error } = await supabase.from('photos').insert({ course_id: p.course_id, storage_path: path, caption: p.caption, visibility });
  if (error) { await supabase.storage.from(BUCKET).remove([path]); throw error; }
}

/** Saves a photo to the phone's camera roll (on the web, downloads it). */
export async function saveToDevice(p: Photo) {
  if (!p.url) throw new Error('Photo link expired. Pull to refresh and try again.');
  if (Platform.OS === 'web') {
    const blob = await (await fetch(p.url)).blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `pinned-${p.id.slice(0, 8)}.jpg`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return;
  }
  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (!perm.granted) throw new Error('pinned needs permission to add photos. You can allow it in Settings.');
  const file = await File.downloadFileAsync(p.url, new File(Paths.cache, `pinned-${p.id.slice(0, 8)}-${Date.now()}.jpg`));
  await MediaLibrary.Asset.create(file.uri);
  try { file.delete(); } catch { /* the cache is cleared by the system anyway */ }
}

// ---------- comments on photos ----------
export type PhotoComment = { id: string; photo_id: string; user_id: string; body: string; created_at: string; by?: { username: string; display_name: string | null } };
export async function listPhotoComments(photoId: string): Promise<PhotoComment[]> {
  const { data, error } = await supabase.from('photo_comments').select('*').eq('photo_id', photoId).order('created_at');
  if (error) throw error;
  const list = (data ?? []) as PhotoComment[];
  if (!list.length) return list;
  const { data: people } = await supabase.from('profiles').select('id,username,display_name').in('id', [...new Set(list.map(c => c.user_id))]);
  const m = new Map((people ?? []).map(p => [p.id, p]));
  return list.map(c => ({ ...c, by: m.get(c.user_id) }));
}
export async function addPhotoComment(photoId: string, body: string) {
  const { error } = await supabase.from('photo_comments').insert({ photo_id: photoId, body: body.trim() });
  if (error) throw error;
}
export async function deletePhotoComment(id: string) {
  const { error } = await supabase.from('photo_comments').delete().eq('id', id);
  if (error) throw error;
}
