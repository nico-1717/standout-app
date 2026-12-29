import { addDaysIso, dayOfMonth, monthOf } from './dates';
import type { EventView } from './events';
import { minutesOf } from './model';

type T = (key: string, o?: Record<string, unknown>) => string;

/** «oggi», «domani» o «25 Dic», come si dice una data accanto a un nome. */
export function whenShort(iso: string, today: string, t: T): string {
  if (iso === today) return t('comune.oggi').toLowerCase();
  if (iso === addDaysIso(today, 1)) return t('comune.domani').toLowerCase();
  return `${dayOfMonth(iso)} ${t(`planner.mese_${monthOf(iso)}`).slice(0, 3)}`;
}

/** Il prossimo evento di ogni gruppo (di solito un calendario): uno già cominciato e non finito vale adesso. */
export function nextOf<K>(events: EventView[], today: string, group: (e: EventView) => K | null) {
  const out = new Map<K, EventView>();
  for (const e of [...events].sort(
    (a, b) => a.date.localeCompare(b.date) || minutesOf(a.start) - minutesOf(b.start),
  )) {
    const k = group(e);
    if (k !== null && e.endDate >= today && !out.has(k)) out.set(k, e);
  }
  return out;
}

/** I minuti di ogni categoria: contano gli eventi con un'ora, non quelli di tutto il giorno. */
export function minutesByCategory(events: EventView[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of events) {
    if (!e.categoryUuid || e.allDay || e.multiday) continue;
    const m = Math.max(0, minutesOf(e.end) - minutesOf(e.start));
    out.set(e.categoryUuid, (out.get(e.categoryUuid) ?? 0) + m);
  }
  return out;
}

/** Parole troppo comuni per dire di che cosa parla un titolo. */
const COMMON = new Set(
  'con del della dei delle per una uno nel nella alla the and with for from your alle dal dalla that this new'.split(
    ' ',
  ),
);

/** Le parole che tornano nei titoli di una categoria e che nessuna categoria ha ancora: si propongono con un tocco. */
export function wordsToAdd(titles: string[], taken: ReadonlySet<string>, max = 4): string[] {
  const seen = new Map<string, number>();
  for (const title of titles) {
    const words = new Set(
      title
        .toLowerCase()
        .split(/[\s.,:;!?()/+&'’"–-]+/)
        .filter((w) => w.length > 2 && !/\d/.test(w) && !COMMON.has(w)),
    );
    for (const w of words) if (!taken.has(w)) seen.set(w, (seen.get(w) ?? 0) + 1);
  }
  return [...seen]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([w]) => w);
}
