import { useEffect } from 'react';
import { acceptInvite, clearPendingInvite, pendingInvite } from '../lib/invites';
import { useStore } from '../lib/store';

/** Once someone who opened an invite link has signed up and in, makes them friends with the inviter. */
export function InviteCatcher() {
  const { session, reloadSocial } = useStore();
  const uid = session?.user.id;
  useEffect(() => {
    if (!uid) return;
    pendingInvite().then(async code => {
      if (!code) return;
      try { await acceptInvite(code); await clearPendingInvite(); reloadSocial(); } catch { /* try again next launch */ }
    });
  }, [uid]);
  return null;
}
