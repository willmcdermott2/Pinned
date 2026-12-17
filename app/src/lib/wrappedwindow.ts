import { useEffect, useState } from 'react';
import { supabase } from './supabase';

let cached: string | null = null;
const today = () => { const n = new Date(); return `${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };

/** Wrapped is open from the Wrapped day (14 December unless changed in app_settings) to 31 December. */
export function useWrappedOpen(): { open: boolean; from: string } {
  const [from, setFrom] = useState(cached ?? '12-14');
  useEffect(() => {
    if (cached) return;
    supabase.from('app_settings').select('value').eq('key', 'wrapped_from').maybeSingle().then(({ data }) => {
      if (/^\d\d-\d\d$/.test(data?.value ?? '')) { cached = data!.value as string; setFrom(data!.value as string); }
    }, () => {});
  }, []);
  const t = today();
  return { open: t >= from && t <= '12-31', from };
}
