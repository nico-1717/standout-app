import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { firstOf } from '../calModel';

const up = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const cache = new Map<string, Intl.DateTimeFormat>();
/** A formatter is slow to make and the calendar writes many dates: each one is made once. */
function write(locale: string, n: number, o: Intl.DateTimeFormatOptions): string {
  const key = `${locale}|${JSON.stringify(o)}`;
  let f = cache.get(key);
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat(locale, { ...o, timeZone: 'UTC' })));
  return f.format(new Date(n * 864e5));
}

/** How the days and the months are written on the calendar (days are numbers since 1970). */
export function useCalWords(today: number) {
  const { i18n } = useTranslation();
  const lang = i18n.language || 'en';
  return useMemo(() => {
    const locale = lang === 'en' ? 'en-GB' : lang;
    const w = (n: number, o: Intl.DateTimeFormatOptions) => write(locale, n, o);
    const year = (n: number) => new Date(n * 864e5).getUTCFullYear();
    return {
      write: w,
      /** «January», «Jan» */
      month: (m: number, short?: boolean) =>
        up(w(firstOf(m), { month: short ? 'short' : 'long' }).replace('.', '')),
      /** «28 January», with the year if it is far */
      date: (n: number) =>
        w(n, {
          day: 'numeric',
          month: 'long',
          ...(year(n) === year(today) || Math.abs(n - today) < 300 ? {} : { year: 'numeric' }),
        }),
      /** «Mon», 0 = Monday (5 January 1970 was one) */
      weekday: (i: number, long?: boolean) =>
        up(w(4 + i, { weekday: long ? 'long' : 'short' }).replace('.', '')),
      /** «Wednesday 30» */
      day: (n: number) => up(w(n, { weekday: 'long', day: 'numeric' })),
      number: (n: number) => new Date(n * 864e5).getUTCDate(),
      up,
    };
  }, [lang, today]);
}
export type CalWords = ReturnType<typeof useCalWords>;
