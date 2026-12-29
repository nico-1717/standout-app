import { addDaysIso, daysBetween, mondayOf } from './dates';
import type { EventView } from './events';
import { eventLook, isBirthday, isProjectDate, type DayIconName } from './looks';
import type { PlannerTheme } from './plannerTheme';
import type { Calendar, PlannerRepo } from './repo';

/** Le forme del foglio di un evento del calendario: un evento, un compleanno, un viaggio, la data di un progetto. */
export type EventKind = 'event' | 'birthday' | 'trip' | 'date';
export const KINDS: readonly EventKind[] = ['event', 'birthday', 'trip', 'date'];

/** Di che tipo è un evento che c'è già: come si vede nel calendario. */
export function kindOf(ev: EventView, calendars: Calendar[], pt: PlannerTheme): EventKind {
  if (isProjectDate(ev)) return 'date';
  if (!ev.allDay && !ev.multiday) return 'event';
  const { look, icon } = eventLook(ev, { pt, categories: [], calendars });
  if (look === 'birthday') return 'birthday';
  // le feste (con la stella o un disegno loro) non sono un viaggio
  return look === 'day' && isAway(icon) ? 'trip' : 'event';
}

/* ---------------- compleanno ---------------- */

export interface Gift {
  text: string;
  done: boolean;
}
export interface BirthdayNotes {
  /** l'anno di nascita, se si sa */
  born: number | null;
  gifts: Gift[];
  /** quello che c'era scritto a mano */
  rest: string;
}

const BORN = /^🎂 (\d{4})$/u;
const GIFT = /^([☐☑]) (.+)$/u;

/** L'anno di nascita e le idee regalo stanno nelle note, una per riga, così si leggono anche sul sito. */
export function readBirthday(notes: string): BirthdayNotes {
  const out: BirthdayNotes = { born: null, gifts: [], rest: '' };
  const rest: string[] = [];
  for (const line of notes.split('\n')) {
    const born = BORN.exec(line.trim());
    const gift = GIFT.exec(line.trim());
    if (born) out.born = Number(born[1]);
    else if (gift) out.gifts.push({ text: gift[2]!, done: gift[1] === '☑' });
    else rest.push(line);
  }
  return { ...out, rest: rest.join('\n').trim() };
}

export const writeBirthday = (b: BirthdayNotes): string =>
  [
    b.born ? `🎂 ${b.born}` : '',
    ...b.gifts.filter((g) => g.text.trim()).map((g) => `${g.done ? '☑' : '☐'} ${g.text.trim()}`),
    b.rest,
  ]
    .filter(Boolean)
    .join('\n');

/** Quanti anni compie quel giorno; niente se l'anno non torna. */
export function ageOn(born: number | null, date: string): number | null {
  if (!born || born < 1880) return null;
  const n = Number(date.slice(0, 4)) - born;
  return n > 0 && n < 130 ? n : null;
}

/** Sul foglio c'è solo il nome; nel calendario il titolo intero, che si capisce anche sul sito e in Google. */
export const birthdayTitle = (name: string, whole: (name: string) => string): string => {
  const n = name.trim();
  return !n || isBirthday({ title: n, allDay: true, multiday: false }) ? n : whole(n);
};

/* ---------------- viaggio ---------------- */

/** I tre viaggi di sempre: se il loro calendario non c'è ancora nasce quando si salva il primo. */
export interface TripKind {
  /** l'uuid del calendario, o `new:` e il suo tipo */
  id: string;
  name: string;
  icon: DayIconName;
  color: string;
}
const AWAY_ICONS: DayIconName[] = ['case', 'plane', 'brief', 'sun', 'heart', 'home'];
const isAway = (icon: DayIconName | null | undefined) => !icon || AWAY_ICONS.includes(icon);
export const NEW_TRIPS = [
  { icon: 'case', name: 'planner.tipo_vacanza', color: '#B890F0' },
  { icon: 'brief', name: 'planner.tipo_lavoro', color: '#F7B267' },
  { icon: 'home', name: 'planner.tipo_famiglia', color: '#62CDA4' },
] as const;

export function tripKinds(calendars: Calendar[], t: (k: string) => string): TripKind[] {
  const real = calendars
    .filter((c) => c.look === 'day' && c.role === null && isAway(c.icon))
    .map((c) => ({
      id: c.uuid,
      name: c.name,
      icon: c.icon ?? 'case',
      color: c.color ?? NEW_TRIPS.find((n) => n.icon === c.icon)?.color ?? NEW_TRIPS[0].color,
    }));
  const missing = NEW_TRIPS.filter((n) => !real.some((c) => c.icon === n.icon)).map((n) => ({
    ...n,
    id: `new:${n.icon}`,
    name: t(n.name),
  }));
  return [...real, ...missing];
}

/** Il calendario scelto; se era uno di quelli da creare, nasce adesso con il suo aspetto. */
export function tripCalendar(repo: PlannerRepo, kind: TripKind): string {
  if (!kind.id.startsWith('new:')) return kind.id;
  const uuid = repo.addCalendar(kind.name, kind.color);
  repo.setCalendarStyle(uuid, { look: 'day', icon: kind.icon });
  return uuid;
}
export function birthdayCalendar(repo: PlannerRepo, name: string): string {
  const found = repo.realCalendars().find((c) => c.look === 'birthday');
  if (found) return found.uuid;
  const uuid = repo.addCalendar(name, null);
  repo.setCalendarStyle(uuid, { look: 'birthday', icon: 'cake' });
  return uuid;
}

export const daysOf = (from: string, to: string): string[] =>
  Array.from({ length: Math.max(0, daysBetween(from, to)) + 1 }, (_, i) => addDaysIso(from, i));

/** Le settimane da mostrare per scegliere i giorni di un viaggio: da quella dell'inizio, almeno quattro, fino alla fine. */
export function tripWeeks(from: string, to: string): string[][] {
  const monday = mondayOf(from);
  const n = Math.max(4, Math.min(8, Math.floor(daysBetween(monday, to) / 7) + 1));
  return Array.from({ length: n }, (_, w) =>
    Array.from({ length: 7 }, (_x, d) => addDaysIso(monday, w * 7 + d)),
  );
}

/** Un tocco sceglie la fine (o un inizio più indietro), quello dopo ricomincia da quel giorno. */
export function pickRange(
  range: { from: string; to: string; next: 'from' | 'to' },
  day: string,
): { from: string; to: string; next: 'from' | 'to' } {
  if (range.next === 'to' && day >= range.from) return { ...range, to: day, next: 'from' };
  return { from: day, to: day, next: 'to' };
}

/* ---------------- data di un progetto ---------------- */

export type DateSort = 'exam' | 'delivery' | 'meeting' | 'other';
export const DATE_SORTS: { id: DateSort; key: string }[] = [
  { id: 'exam', key: 'planner.data_esame' },
  { id: 'delivery', key: 'planner.data_consegna' },
  { id: 'meeting', key: 'planner.data_riunione' },
  { id: 'other', key: 'planner.data_altro' },
];
const SORTS: [RegExp, DateSort][] = [
  [/\b(exam|esame|test|quiz|midterm|appello|orale|scritto)\b/i, 'exam'],
  [
    /\b(delivery|deadline|due|submission|consegna|scadenza|presentation|presentazione)\b/i,
    'delivery',
  ],
  [/\b(meeting|call|review|riunione|incontro|colloquio|ricevimento)\b/i, 'meeting'],
];
/** Che data è lo dice il titolo. */
export const sortOf = (title: string): DateSort =>
  SORTS.find(([re]) => re.test(title))?.[1] ?? 'other';

/* ---------------- avvisi ---------------- */

/** Gli avvisi che si accendono con un tocco, in minuti prima; di tutto il giorno si contano dalle 9 di mattina. */
export const remindChoices = (allDay: boolean): number[] => [allDay ? 0 : 60, 1440, 10080];

/** Dai minuti scelti a quello che si salva: il primo nell'evento (vale anche sul sito), gli altri su questo telefono. */
export function splitReminders(minutes: number[]): {
  notify: 'none' | 'at_time' | 'h1' | 'd1' | 'custom';
  notifyMin: number;
  more: number[];
} {
  const [first, ...more] = [...new Set(minutes)].sort((a, b) => a - b);
  if (first === undefined) return { notify: 'none', notifyMin: 0, more: [] };
  const notify = first === 0 ? 'at_time' : first === 60 ? 'h1' : first === 1440 ? 'd1' : 'custom';
  return { notify, notifyMin: first, more };
}
