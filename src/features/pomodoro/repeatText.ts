import type { TFunction } from 'i18next';

import type { ToDo } from '@/features/plan/repeat';

import { short, whichDays } from './pageLogic';

const names = new Map<string, string>();
/** The name of a day of the week, 0 = Monday (the first of January 2024 was one). */
export function dayName(i: number, lang: string, how: 'short' | 'long'): string {
  const key = `${i}${lang}${how}`;
  let n = names.get(key);
  if (n === undefined) {
    n = new Date(2024, 0, 1 + i, 12)
      .toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', { weekday: how })
      .replace('.', '');
    names.set(key, n);
  }
  return n;
}
/** «28 January», with the year when it is not this one */
export function dateName(iso: string, lang: string, today: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString(lang === 'it' ? 'it-IT' : 'en-GB', {
    day: 'numeric',
    month: 'long',
    ...(iso.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
}
function listed(days: number[], t: TFunction, lang: string): string {
  const l = days.map((i) => dayName(i, lang, days.length > 2 ? 'short' : 'long'));
  return l.length > 1
    ? t('pomodoro.pp_e', { a: l.slice(0, -1).join(', '), b: l[l.length - 1] })
    : (l[0] ?? '');
}
/** «every day», «Monday to Friday», «Saturday and Sunday» */
export function daysText(week: number[], t: TFunction, lang: string): string {
  const d = whichDays(week);
  return d === 'all'
    ? t('pomodoro.pp_ogni_giorno')
    : d === 'work'
      ? t('pomodoro.pp_feriali')
      : listed(d, t, lang);
}
/** «Every Monday, 50m» */
export function sentence(week: number[], minutes: string, t: TFunction, lang: string): string {
  const d = whichDays(week);
  return d === 'all'
    ? t('pomodoro.pp_ogni_g', { dur: minutes })
    : d === 'work'
      ? `${t('pomodoro.pp_feriali')}, ${minutes}`
      : t('pomodoro.pp_ogni', { giorni: listed(d, t, lang), dur: minutes });
}
/** Under the name of a row: «every day, 10 of 25 min», «on the calendar», «every day, done» */
export function toDoText(r: ToDo, t: TFunction, lang: string): string {
  const when = r.week ? daysText(r.week, t, lang) : t('pomodoro.pp_calendario');
  if (!r.left) return `${when}, ${t('pomodoro.pp_fatta')}`;
  if (!r.done) return when;
  const how =
    r.goal < 60
      ? t('pomodoro.pp_di_min', { d: r.done, g: r.goal })
      : t('pomodoro.pp_di', { d: short(r.done * 60), g: short(r.goal * 60) });
  return `${when}, ${how}`;
}
