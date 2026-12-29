import { dow, type CalModel } from './calModel';

/** the last days that are looked at; «usually» = the last three months, day of the week by day of the week */
export type FollowSpan = '7' | '30' | '90';

/** A day (or, usually, a day of the week): what was planned, what was done of it, and the time that was not planned. In minutes. */
export interface FollowDay {
  /** the day; 0-6 = a day of the week */
  day: number;
  asked: number;
  did: number;
  other: number;
}
export interface Follow {
  days: FollowDay[];
  /** the days with a plan, and the ones where it was all done */
  planned: number;
  full: number;
  /** how much was done for each minute planned */
  ratio: number;
  /** a day, on average */
  asked: number;
  did: number;
  /** what was not planned, the longest first */
  others: { id: string; minutes: number }[];
  other: number;
}

const sum = (l: { minutes: number }[]) => l.reduce((n, p) => n + p.minutes, 0);

/** How the plan was followed, up to yesterday: today is not over. (segue() on the website) */
export function followOf(m: CalModel, span: FollowSpan): Follow {
  const n = Number(span);
  const all: FollowDay[] = [];
  const others = new Map<string, number>();
  for (let day = m.today - n; day < m.today; day++) {
    const { asked, did, other } = m.dayDone(day);
    all.push({ day, asked: sum(asked), did: sum(did), other: sum(other) });
    for (const p of other) others.set(p.id, (others.get(p.id) ?? 0) + p.minutes);
  }
  const planned = all.filter((d) => d.asked >= 1);
  const asked = planned.reduce((a, d) => a + d.asked, 0);
  const did = planned.reduce((a, d) => a + d.did, 0);
  const days =
    span === '90'
      ? [0, 1, 2, 3, 4, 5, 6].map((i) => {
          const l = planned.filter((d) => dow(d.day) === i);
          const mean = (k: 'asked' | 'did' | 'other') =>
            l.length ? l.reduce((a, d) => a + d[k], 0) / l.length : 0;
          return { day: i, asked: mean('asked'), did: mean('did'), other: mean('other') };
        })
      : all;
  return {
    days,
    planned: planned.length,
    full: planned.filter((d) => done(d)).length,
    ratio: asked ? did / asked : 0,
    asked: planned.length ? asked / planned.length : 0,
    did: planned.length ? did / planned.length : 0,
    others: [...others]
      .map(([id, minutes]) => ({ id, minutes }))
      .sort((a, b) => b.minutes - a.minutes),
    other: [...others.values()].reduce((a, b) => a + b, 0),
  };
}
/** All done; a few minutes less do not count. */
export const done = (d: { asked: number; did: number }) => d.did >= d.asked * 0.95;

/** Where one is between «too careful» (0) and «too much» (1); in the middle the plan is right. */
export const balance = (ratio: number) =>
  Math.max(0.04, Math.min(0.96, ratio >= 1 ? 0.5 - (ratio - 1) * 1.1 : 0.5 + (1 - ratio) * 0.9));

/** The words for it: 1 = far too much … 3 = right … 5 = far too little. */
export const verdict = (ratio: number): 1 | 2 | 3 | 4 | 5 =>
  ratio < 0.6 ? 1 : ratio < 0.9 ? 2 : ratio <= 1.1 ? 3 : ratio <= 1.35 ? 4 : 5;

/** Whether there is something to show: a day with a plan, in the last three months. */
export const hasFollow = (m: CalModel) => {
  for (let d = m.today - 90; d < m.today; d++) if (m.dayDone(d).asked.length) return true;
  return false;
};
