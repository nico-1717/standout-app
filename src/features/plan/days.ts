/* The days of the plan: always texts YYYY-MM-DD, at noon (UTC), so a change of the clocks never moves a day. */

const DAY_MS = 86400000;
function ms(d: string): number {
  const [y, m, dd] = d.split('-').map(Number);
  return Date.UTC(y!, m! - 1, dd, 12);
}
export function addDays(d: string, n: number): string {
  const t = new Date(ms(d) + n * DAY_MS);
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}
/** 1 = Monday … 7 = Sunday */
export function dow(d: string): number {
  const w = new Date(ms(d)).getUTCDay();
  return w === 0 ? 7 : w;
}
export function mondayOf(d: string): string {
  return addDays(d, -(dow(d) - 1));
}
export function diffDays(a: string, b: string): number {
  return Math.round((ms(b) - ms(a)) / DAY_MS);
}
/** The last day of the month after the one of `d`. */
export function endOfNextMonth(d: string): string {
  const [y, m] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y!, m! + 1, 0, 12));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
}
