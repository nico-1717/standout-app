import type { TFunction } from 'i18next';

import { ancestors, byId, type Project, type ProjectMap } from '@/features/projects/logic';

import { addDays, clock, hoursText, monday, type Filters, period, dayOf } from './historyLogic';
import type { Session } from './logic';

const GREY = '#8E8E93';
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How the history says days, weeks, projects and filters: the same sentences as the website's. */
export interface Words {
  t: TFunction;
  today: string;
  projects: Project[];
  byId: ProjectMap;
  date: (g: string, o: Intl.DateTimeFormatOptions) => string;
  /** «Sunday 27», with the month when it is not this one */
  day: (g: string) => string;
  /** «Sunday 27 December» */
  dayLong: (g: string) => string;
  /** «Sun» */
  dayShort: (g: string) => string;
  /** «S» */
  dayLetter: (g: string) => string;
  month: (g: string) => string;
  /** «December», with the year when it is not this one */
  monthName: (g: string) => string;
  /** «21 – 27»; the month only on the side that is not of `month`: «30 Nov – 6» */
  weekDays: (mon: string, month: string) => string;
  /** «21 – 27 December» */
  range: (a: string, b: string) => string;
  week: (mon: string) => string;
  /** «Today», «Yesterday» or null */
  near: (g: string) => string | null;
  sessions: (n: number) => string;
  name: (id: string | null) => string;
  color: (id: string | null) => string;
  /** «Polimi · Physics»: what is above a project */
  above: (id: string | null) => string;
  when: (f: Filters) => string;
  length: (f: Filters) => string;
  how: (f: Filters) => string;
  hours: (s: Session) => string;
  span: (start: number, length: number) => string;
}

const formats = new Map<string, Intl.DateTimeFormat>();
const written = new Map<string, string>();
/** Writing a date is slow on the phone, and the history writes the same ones again and again: they are kept. */
function dateText(g: string, loc: string, o: Intl.DateTimeFormatOptions): string {
  const how = loc + JSON.stringify(o);
  const key = g + how;
  let text = written.get(key);
  if (text === undefined) {
    let f = formats.get(how);
    if (!f) formats.set(how, (f = new Intl.DateTimeFormat(loc, o)));
    text = f.format(new Date(`${g}T12:00:00`));
    if (written.size > 4000) written.clear();
    written.set(key, text);
  }
  return text;
}

export function makeWords(t: TFunction, lang: string, today: string, projects: Project[]): Words {
  const all = byId(projects);
  const loc = lang.startsWith('it') ? 'it-IT' : 'en-GB';
  const date = (g: string, o: Intl.DateTimeFormatOptions) => dateText(g, loc, o);
  const month = (g: string) => date(g, { month: 'long' });
  const year = (g: string) => (g.slice(0, 4) !== today.slice(0, 4) ? ` ${g.slice(0, 4)}` : '');
  const weekdayName = (g: string) => cap(date(g, { weekday: 'long' }));
  const day = (g: string) =>
    `${weekdayName(g)} ${+g.slice(8)}${g.slice(0, 7) !== today.slice(0, 7) ? ` ${month(g)}${year(g)}` : ''}`;
  const range = (a: string, b: string) => {
    if (a === b) return day(a);
    if (a.slice(0, 7) === b.slice(0, 7))
      return `${+a.slice(8)} – ${+b.slice(8)} ${month(b)}${year(b)}`;
    const short = { day: 'numeric', month: 'short' } as const;
    return `${date(a, short)} – ${date(b, short)}${year(a) ? ` ${b.slice(0, 4)}` : ''}`;
  };
  return {
    t,
    today,
    projects,
    byId: all,
    date,
    day,
    dayLong: (g) => `${weekdayName(g)} ${+g.slice(8)} ${month(g)}${year(g)}`,
    dayShort: (g) => cap(date(g, { weekday: 'short' }).replace('.', '')),
    dayLetter: (g) => date(g, { weekday: 'narrow' }).toUpperCase(),
    month: (g) => cap(date(g, { month: 'long', year: 'numeric' })),
    monthName: (g) => `${cap(month(g))}${year(g)}`,
    weekDays: (mon, under) => {
      const side = (g: string) =>
        g.slice(0, 7) === under.slice(0, 7)
          ? `${+g.slice(8)}`
          : `${+g.slice(8)} ${cap(date(g, { month: 'short' }).replace('.', ''))}`;
      return `${side(mon)} – ${side(addDays(mon, 6))}`;
    },
    range,
    week: (m) => {
      const now = monday(today);
      if (m === now) return t('pomodoro.st_questa_sett');
      if (m === addDays(now, -7)) return t('pomodoro.st_scorsa_sett');
      return range(m, addDays(m, 6));
    },
    near: (g) =>
      g === today ? t('pomodoro.st_oggi') : g === addDays(today, -1) ? t('pomodoro.st_ieri') : null,
    sessions: (n) => (n === 1 ? t('pomodoro.st_1_sessione') : t('pomodoro.st_n_sessioni', { n })),
    name: (id) => (id ? all.get(id)?.name : null) ?? t('pomodoro.storico_nessun_progetto'),
    color: (id) => (id ? all.get(id)?.color : null) || GREY,
    above: (id) =>
      id && all.has(id)
        ? ancestors(all, id)
            .map((p) => p.name)
            .join(' · ')
        : '',
    when: (f) => {
      if (f.when === 'today') return t('pomodoro.st_oggi');
      if (f.when === 'week') return t('pomodoro.st_questa_sett');
      if (f.when === 'month') return t('pomodoro.st_questo_mese');
      const p = period(f, today);
      return p ? range(p[0], p[1]) : t('pomodoro.st_scegli_date');
    },
    length: (f) =>
      f.length === 'u30'
        ? t('pomodoro.st_meno30')
        : f.length === 'mid'
          ? t('pomodoro.st_30_60')
          : t('pomodoro.st_piu60'),
    how: (f) =>
      f.how === 'timer'
        ? t('pomodoro.st_timer')
        : f.how === 'stopwatch'
          ? t('pomodoro.st_crono')
          : f.how === 'cards'
            ? t('pomodoro.st_flash')
            : t('pomodoro.st_a_mano'),
    hours: hoursText,
    span: (start, length) => `${clock(start)} – ${clock(start + length)}`,
  };
}

/** «Today, 10:00 – 10:50» */
export const whenOf = (x: Words, s: Session, onlyStart = false) =>
  `${x.near(dayOf(s)) ?? x.day(dayOf(s))}, ${onlyStart ? s.start_time.slice(11, 16) : hoursText(s)}`;
