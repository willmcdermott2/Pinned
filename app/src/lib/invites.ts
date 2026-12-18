import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from './supabase';

const SITE = 'https://pinned-opal-three.vercel.app';
const PENDING = 'pinned.pendingInvite';
const codes = new Map<string, string>();  // by username, so a different sign-in gets its own

/**
 * Your invite link. It carries your private invite code, so whoever opens it and signs in becomes
 * your friend straight away. Without the code (older database) it's a plain link to your page.
 */
export async function inviteLink(username: string) {
  const base = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.origin : SITE;
  if (!codes.has(username)) {
    const { data, error } = await supabase.rpc('my_invite_code');
    if (!error && typeof data === 'string') codes.set(username, data);
  }
  const code = codes.get(username);
  return `${base}/golfer/${username}${code ? `?invite=${code}` : ''}`;
}

export const cleanInvite = (code: string) => code.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
/** Opened an invite before having an account: kept until they've signed up. */
export const savePendingInvite = (code: string) => AsyncStorage.setItem(PENDING, cleanInvite(code)).catch(() => {});
export const pendingInvite = async () => (await AsyncStorage.getItem(PENDING).catch(() => null)) || null;
export const clearPendingInvite = () => AsyncStorage.removeItem(PENDING).catch(() => {});

/** Makes you friends with whoever sent the invite. Returns their username, or null. */
export async function acceptInvite(code: string): Promise<string | null> {
  const { data, error } = await supabase.rpc('accept_invite', { p_code: cleanInvite(code) });
  if (error) throw error;
  return (data as string | null) ?? null;
}
