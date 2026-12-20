import type { Level } from './levels';

/**
 * «Due today» (the website's fc_dovute.php, 20/12/2026): a card comes back when the days of its level have passed
 * since its last answer. The harder the card, the sooner it comes back. New cards (never answered) are not a review
 * and are never due. If this changes, change FC_DOVUTE_GIORNI on the website too.
 */
export const DUE_DAYS: Partial<Record<Level, number>> = {
  difficilissima: 1,
  difficile: 1,
  insidiosa: 1,
  da_imparare: 1,
  in_ripresa: 2,
  sembra_facile: 3,
  facile: 5,
  quasi: 7,
  la_sai: 14,
};

/** «YYYY-MM-DD» of a local date. */
export function dayOf(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Whether a card at `level`, last answered on `lastDay` («YYYY-MM-DD»), is due on `today`. */
export function isDue(level: Level, lastDay: string, today: string): boolean {
  const days = DUE_DAYS[level];
  if (days === undefined) return false;
  const [y, m, d] = lastDay.split('-').map(Number);
  if (!y || !m || !d) return false;
  return dayOf(new Date(y, m - 1, d + days)) <= today;
}
