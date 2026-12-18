const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "2025-06-14" → "14 June 2025"; with a precision of 'month', "June 2025"; of 'year', "2025". */
export const longDate = (iso: string | null | undefined, precision?: string | null) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  if (precision === 'year') return y ? String(y) : '';
  if (precision === 'month') return y && m ? `${MONTHS[m - 1]} ${y}` : '';
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : '';
};
export const MONTH_NAMES = MONTHS;
export const todayIso = () => { const t = new Date(); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
export const toIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromIso = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1, 12); };
