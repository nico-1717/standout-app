import { rowsOf, rowY, type Quad } from './calGrid';
import { dow, firstOf, lengthOf, strokeColor, type CalModel } from './calModel';

/**
 * The time of every day (the clock near the tank): each day is a glass as tall as its free time, or as what was done on a day gone by.
 * Inside, from the bottom, there is what repeats, striped, and then the projects, each one as tall as its hours. The number of the day is
 * under it, always on the same line. (vetri() on the website)
 */

/** the room under a glass: the number of the day, and some air */
export const GLASS_FOOT = 32;
/** how much a glass leans, for each point it is tall */
const LEAN = 0.11;
/** a rest day among the glasses */
export const REST_H = 34;
/** what a flag takes over a glass */
const FLAG_ROOM = 27;

/** The time that fills a glass: the longest day of the usual week. */
export const fullTime = (m: CalModel) => Math.max(180, ...(m.times.a ?? m.usual()));
/** How tall a glass can be: an hour has to have room for its number. */
export const glassHeight = (full: number) =>
  Math.round(Math.max(62, Math.min(112, (full / 60) * 12.4)));

/** How tall the glass of a day is; 0 = there is none. */
export function heightOf(m: CalModel, d: number, tall: number, full: number): number {
  if (d >= m.today && m.rest.has(d)) return REST_H;
  const minutes =
    d < m.today ? m.doneOn(d) : Math.max(m.freeOn(d), d === m.today ? m.doneOn(d) : 0);
  return minutes < 1 ? 0 : Math.max(4, Math.min(1, minutes / full) * tall);
}

/** The room that each week of these months needs over its numbers: the empty ones take almost nothing. (altezze() on the website) */
export function weekHeights(
  m: CalModel,
  first: number,
  months: number,
  dated: ReadonlySet<number>,
): number[][] {
  const full = fullTime(m);
  const tall = glassHeight(full);
  return Array.from({ length: months }, (_, i) => {
    const month = first + i;
    const p = firstOf(month);
    const out = Array.from({ length: rowsOf(month) }, () => 6);
    for (let k = 0; k < lengthOf(month); k++) {
      const w = Math.floor((k + dow(p)) / 7);
      const h = heightOf(m, p + k, tall, full) + (dated.has(p + k) ? FLAG_ROOM : 0);
      out[w] = Math.max(out[w]!, Math.round(h));
    }
    return out;
  });
}

/** Who is over whom, the same on every day: what repeats (the longest at the bottom), then the projects as in the list, then what is free. */
export function inGlass<T extends { id: string | null }>(m: CalModel, parts: T[]): T[] {
  const place = new Map<string, number>();
  const visit = (id: string) => {
    place.set(id, place.size + 1);
    m.children(id).forEach(visit);
  };
  m.children(null).forEach(visit);
  const key = (p: T) => {
    if (!p.id) return 1e9;
    const { week } = m.pen(p.id);
    return week ? -week.reduce((a, b) => a + b, 0) : place.get(p.id)!;
  };
  return [...parts].sort(
    (a, b) => key(a) - key(b) || (place.get(a.id ?? '') ?? 0) - (place.get(b.id ?? '') ?? 0),
  );
}

export interface GlassLayer {
  id: string | null;
  minutes: number;
  /** what repeats is striped */
  striped: boolean;
  color: string;
  d: string;
  thick: number;
  /** the middle of it, and how big its number is; 0 = there is no room */
  x: number;
  y: number;
  size: number;
}
export interface DayGlass {
  day: number;
  /** the line it stands on */
  base: number;
  h: number;
  box: string;
  layers: GlassLayer[];
}

const piece = (x: number, base: number, w: number, a: number, b: number) =>
  `M${(x + b * LEAN).toFixed(1)} ${(base - b).toFixed(1)}H${(x + w + b * LEAN).toFixed(1)}L${(x + w + a * LEAN).toFixed(1)} ${(base - a).toFixed(1)}H${(x + a * LEAN).toFixed(1)}Z`;

/** where a day stands: the left of its glass, how wide it is, and its line */
const placeIn = (q: Quad, d: number) => {
  const i = d - firstOf(q.month) + dow(firstOf(q.month));
  return {
    x: q.x + (i % 7) * q.w + 2,
    w: q.w - 4 - LEAN * q.glass!,
    base: rowY(q, Math.floor(i / 7)) + q.glass!,
  };
};

export function dayGlasses(
  m: CalModel,
  quads: Quad[],
  time: ReadonlyMap<number, { total: number; parts: { id: string | null; minutes: number }[] }>,
): DayGlass[] {
  const full = fullTime(m);
  const out: DayGlass[] = [];
  for (const q of quads) {
    if (!q.glass) continue;
    for (let day = firstOf(q.month); day < firstOf(q.month + 1); day++) {
      const t = time.get(day);
      if (!t) continue;
      const { x, w, base } = placeIn(q, day);
      const h = heightOf(m, day, q.glass, full);
      const each = h / t.total;
      const layers: GlassLayer[] = [];
      let a = 0;
      for (const p of inGlass(m, t.parts)) {
        const tall = p.minutes * each;
        const pen = p.id ? m.pen(p.id) : null;
        const thin = tall <= 2.6;
        layers.push({
          id: p.id,
          minutes: p.minutes,
          striped: !!pen?.week,
          color: pen ? strokeColor(pen.color) : '',
          d: !pen
            ? ''
            : thin
              ? piece(x + 2, base, w - 4, a + 0.6, a + 1.6)
              : piece(x + 2.2, base, w - 4.4, a + (a ? 1.7 : 0.8), a + tall - 0.8),
          thick: thin ? 1 : 1.4,
          x: x + w / 2 + (a + tall / 2) * LEAN,
          y: base - a - tall / 2,
          size: tall < 11.4 || Math.round(p.minutes / 5) < 1 ? 0 : tall >= 16 ? 13 : 11,
        });
        a += tall;
      }
      out.push({ day, base, h, box: piece(x + 1, base, w - 2, 0, h), layers });
    }
  }
  return out;
}

/** The stripes of what repeats, over its layers: to be cut on them. */
export function stripes(l: { x: number; y: number }[], w: number, tall: number): string {
  const run = tall * 0.78;
  let d = '';
  for (const { x, y } of l)
    for (let at = x - w / 2 - run; at < x + w / 2; at += 7.6)
      d += `M${at.toFixed(1)} ${(y + tall / 2).toFixed(1)}l${run.toFixed(1)} ${(-tall).toFixed(1)}`;
  return d;
}

export interface GlassRest {
  d: string;
  lines: string;
  moon: { x: number; y: number };
}
/** The rest days among the glasses: one at a time, on the same line. */
export function glassRests(quads: Quad[], rest: ReadonlySet<number>): GlassRest[] {
  return quads.flatMap((q) => {
    if (!q.glass) return [];
    const first = firstOf(q.month);
    return [...rest]
      .filter((d) => d >= first && d < first + lengthOf(q.month))
      .map((d) => {
        const { x, w, base } = placeIn(q, d);
        let lines = '';
        for (let at = x - REST_H; at < x + w + 6; at += 7 * Math.SQRT2)
          lines += `M${at.toFixed(1)} ${base.toFixed(1)}l${REST_H} ${-REST_H}`;
        return {
          d: piece(x + 1, base, w - 2, 0, REST_H),
          lines,
          moon: { x: x + w / 2 + (REST_H * LEAN) / 2 - 9.5, y: base - REST_H + 7.5 },
        };
      });
  });
}
