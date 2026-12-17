import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { supabase } from './supabase';

const BUCKET = 'avatars';
export const avatarUrl = (path?: string | null) => (path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : null);

/**
 * Pick a photo, crop it to a centred square (the phone's own crop screen first, where it has one),
 * shrink it to 400px and make it this golfer's profile photo. Returns the new path, or null if cancelled.
 */
export async function pickAvatar(uid: string, oldPath?: string | null): Promise<string | null> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (res.canceled || !res.assets[0]) return null;
  const a = res.assets[0];
  const side = Math.min(a.width || 0, a.height || 0);
  const ctx = ImageManipulator.manipulate(a.uri);
  if (side && a.width !== a.height) ctx.crop({ originX: Math.round((a.width - side) / 2), originY: Math.round((a.height - side) / 2), width: side, height: side });
  if (!side || side > 400) ctx.resize({ width: 400, height: 400 });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ compress: 0.85, format: SaveFormat.JPEG });
  const body = await (await fetch(out.uri)).arrayBuffer();
  const path = `${uid}/${Date.now().toString(36)}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg' });
  if (up.error) throw up.error;
  const { error } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', uid);
  if (error) { await supabase.storage.from(BUCKET).remove([path]); throw error; }
  if (oldPath) supabase.storage.from(BUCKET).remove([oldPath]).then(() => {}, () => {});
  return path;
}

export async function removeAvatar(uid: string, oldPath?: string | null) {
  const { error } = await supabase.from('profiles').update({ avatar_path: null }).eq('id', uid);
  if (error) throw error;
  if (oldPath) await supabase.storage.from(BUCKET).remove([oldPath]);
}
