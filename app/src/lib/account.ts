import { supabase } from './supabase';

// Removes every file this golfer uploaded, then the account itself (the database cascades the rest).
export async function deleteMyAccount(uid: string) {
  for (const bucket of ['course-photos', 'avatars']) {
    const { data } = await supabase.storage.from(bucket).list(uid, { limit: 1000 });
    const paths = (data ?? []).filter(f => f.name && f.id).map(f => `${uid}/${f.name}`);
    if (paths.length) await supabase.storage.from(bucket).remove(paths);
  }
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'local' });
}
