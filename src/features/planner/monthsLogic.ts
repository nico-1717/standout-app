import { addDaysIso, daysInMonth, mondayOf, monthOf, yearOf } from './dates';
import type { EventView } from './events';

/** Quanti mesi si vedono insieme, come nel calendario dei progetti. */
export type MonthsSeen = 1 | 2 | 4 | 12;
export const MONTHS_SEEN: readonly MonthsSeen[] = [1, 2, 4, 12];
export const asMonthsSeen = (v: string | null): MonthsSeen =>
  MONTHS_SEEN.find((n) => String(n) === v) ?? 1;

/** I mesi si contano dall'anno zero: così avanti e indietro sono somme. */
export const monthIndex = (iso: string): number => yearOf(iso) * 12 + monthOf(iso) - 1;
export const firstDay = (index: number): string =>
  `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
export const lastDay = (index: number): string => {
  const first = firstDay(index);
  return addDaysIso(first, daysInMonth(first) - 1);
};

/** Le settimane di un mese: solo i giorni suoi, il resto è vuoto. */
export function weeksOf(index: number): { monday: string; days: (string | null)[] }[] {
  const first = firstDay(index);
  const last = lastDay(index);
  const out: { monday: string; days: (string | null)[] }[] = [];
  for (let monday = mondayOf(first); monday <= last; monday = addDaysIso(monday, 7))
    out.push({
      monday,
      days: Array.from({ length: 7 }, (_, i) => {
        const d = addDaysIso(monday, i);
        return d >= first && d <= last ? d : null;
      }),
    });
  return out;
}

export type RollItem =
  { kind: 'name'; key: string; month: number } | { kind: 'months'; key: string; months: number[] };

/** Cinque anni indietro e dieci avanti: più in là si va dal calendarietto. */
const BACK = 5;
const AHEAD = 10;

/** Le cose che scorrono, dall'alto in basso; `around` è il mese da tenere in cima a un gruppo (con 4 insieme). */
export function rollItems(per: MonthsSeen, around: number): RollItem[] {
  const year = Math.floor(around / 12);
  const out: RollItem[] = [];
  if (per === 12) {
    for (let y = year - BACK; y <= year + AHEAD; y++)
      out.push(
        { kind: 'name', key: `y${y}`, month: y * 12 },
        { kind: 'months', key: `g${y}`, months: Array.from({ length: 12 }, (_, i) => y * 12 + i) },
      );
    return out;
  }
  const step = per === 4 ? 2 : 1;
  for (let m = around - BACK * 12; m <= around + AHEAD * 12; m += step) {
    if (per === 1) out.push({ kind: 'name', key: `n${m}`, month: m });
    out.push({ kind: 'months', key: `g${m}`, months: step === 2 ? [m, m + 1] : [m] });
  }
  return out;
}

/** Dove comincia ogni cosa che scorre; in fondo, l'altezza di tutto. */
export function offsetsOf(items: RollItem[], heightOf: (i: RollItem) => number): number[] {
  const out = [0];
  for (const i of items) out.push(out[out.length - 1]! + heightOf(i));
  return out;
}

/** Quale cosa sta in cima quando la pagina è scesa di `y`. */
export function itemAt(offsets: number[], y: number): number {
  let lo = 0;
  let hi = Math.max(0, offsets.length - 2);
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (offsets[mid]! <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export const firstMonthOf = (i: RollItem): number => (i.kind === 'name' ? i.month : i.months[0]!);

const CHUNK = 6;

/** Gli eventi mese per mese, letti a gruppi di sei mesi la prima volta che servono. */
export class MonthEvents {
  private readonly chunks = new Map<number, EventView[]>();
  private readonly months = new Map<number, EventView[]>();
  constructor(private readonly load: (from: string, to: string) => EventView[]) {}

  of(index: number): EventView[] {
    const kept = this.months.get(index);
    if (kept) return kept;
    const c = Math.floor(index / CHUNK);
    let all = this.chunks.get(c);
    if (!all) {
      all = this.load(firstDay(c * CHUNK), lastDay(c * CHUNK + CHUNK - 1));
      this.chunks.set(c, all);
    }
    const from = firstDay(index);
    const to = lastDay(index);
    const mine = all.filter((e) => e.date <= to && e.endDate >= from);
    this.months.set(index, mine);
    return mine;
  }
}

/** I giorni di un mese che hanno qualcosa scritto nel diario, letti una volta per mese. */
export class DiaryDays {
  private readonly months = new Map<string, Record<string, boolean>>();
  constructor(
    private readonly read: (
      month: string,
    ) => Record<string, { has_text: unknown; has_lists: unknown }>,
  ) {}

  /** `month` è «2026-12» */
  of = (month: string): Record<string, boolean> => {
    const kept = this.months.get(month);
    if (kept) return kept;
    const out: Record<string, boolean> = {};
    for (const [d, v] of Object.entries(this.read(month)))
      if (v.has_text || v.has_lists) out[d] = true;
    this.months.set(month, out);
    return out;
  };
}
