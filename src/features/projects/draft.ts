import { MAX_LEVEL, MAX_PARTS, type OutlinePart } from './outline';
import type { Project } from './logic';

/**
 * The «New project» page before it is saved: the project and its parts, one per line, each with its level.
 * Only rules, no screen: the same as the website's nuovo.js.
 */
export interface Times {
  /** minutes a day */
  day: number;
  /** minutes in all */
  all: number;
}

export interface NewPart extends Times {
  name: string;
  level: number;
  /** null = the colour of who is above */
  color: string | null;
  date: string | null;
  note: string;
}
export interface Part extends NewPart {
  id: number;
}

export type WorkKind = 'exam' | 'daily' | 'due' | 'free';
export const WORK_KINDS: readonly WorkKind[] = ['exam', 'daily', 'due', 'free'];
/** null = not said yet */
/** a deck, or a whole language (`lang`: it is the language's id) */
/** `move`: it is of another project, and he said to move it here */
export type DeckChoice =
  'new' | 'none' | { uuid: string; name: string; lang?: boolean; move?: boolean } | null;

export interface Draft extends Times {
  parent: string | null;
  /** the colour it has when none is chosen */
  base: string;
  name: string;
  color: string | null;
  kind: WorkKind;
  date: string | null;
  deck: DeckChoice;
  parts: Part[];
}

let last = 0;
export function newPart(p: Partial<NewPart> = {}): Part {
  return {
    id: ++last,
    name: p.name ?? '',
    level: p.level ?? 1,
    color: p.color ?? null,
    date: p.date ?? null,
    day: p.day ?? 0,
    all: p.all ?? 0,
    note: p.note ?? '',
  };
}

export const newDraft = (o: {
  parent: string | null;
  name: string;
  base: string;
  color: string | null;
}): Draft => ({
  ...o,
  kind: 'free',
  date: null,
  day: 0,
  all: 0,
  deck: null,
  parts: [newPart()],
});

export const colorOf = (d: Draft) => d.color ?? d.base;

/** The colour of a part: its own, or the one of the nearest part above that has one, or the project's. */
export function partColor(d: Draft, i: number): string {
  const p = d.parts[i]!;
  if (p.color) return p.color;
  let level = p.level;
  for (let k = i - 1; k >= 0; k--) {
    const up = d.parts[k]!;
    if (up.level >= level) continue;
    if (up.color) return up.color;
    level = up.level;
  }
  return colorOf(d);
}

/** An exam brings its own deck, if nothing else is said. */
export const deckOf = (d: Draft): Exclude<DeckChoice, null> =>
  d.deck ?? (d.kind === 'exam' && !d.parent ? 'new' : 'none');

/** Only an exam and a work «by a date» have a date. */
export const withDate = (d: Draft) => d.kind === 'exam' || d.kind === 'due';

export const isBlank = (parts: Part[]) => parts.length === 1 && !parts[0]!.name.trim();

export const somethingWritten = (d: Draft) =>
  !!d.name.trim() || d.parts.some((p) => !!p.name.trim());

/** Nobody can be two levels further in than who comes before. */
export function settle(parts: Part[]): Part[] {
  let up = 0;
  return parts.map((p) => {
    const level = Math.max(1, Math.min(p.level, up + 1));
    up = level;
    return level === p.level ? p : { ...p, level };
  });
}

export function canGoIn(parts: Part[], id: number): boolean {
  const i = parts.findIndex((p) => p.id === id);
  return i > 0 && parts[i]!.level <= parts[i - 1]!.level && parts[i]!.level < MAX_LEVEL;
}

/** One level in (1) or out (-1); a part takes along the ones it has inside. */
export function shift(parts: Part[], id: number, by: 1 | -1): Part[] {
  const i = parts.findIndex((p) => p.id === id);
  if (i < 0 || (by > 0 ? !canGoIn(parts, id) : parts[i]!.level < 2)) return parts;
  const from = parts[i]!.level;
  let end = i + 1;
  while (end < parts.length && parts[end]!.level > from) end++;
  return settle(
    parts.map((p, k) =>
      k < i || k >= end ? p : { ...p, level: Math.max(1, Math.min(MAX_LEVEL, p.level + by)) },
    ),
  );
}

export interface Move {
  parts: Part[];
  /** where one goes on writing: a part, 0 = the name of the project */
  at: number;
}

/** «Return» on a part: another one after it, or one level out if it is empty. */
export function enter(parts: Part[], id: number): Move {
  const i = parts.findIndex((p) => p.id === id);
  const p = parts[i];
  if (!p) return { parts, at: id };
  if (!p.name.trim()) return { parts: shift(parts, id, -1), at: id };
  if (parts.length >= MAX_PARTS) return { parts, at: id };
  const next = parts[i + 1];
  const fresh = newPart({ level: next && next.level > p.level ? p.level + 1 : p.level });
  return { parts: [...parts.slice(0, i + 1), fresh, ...parts.slice(i + 1)], at: fresh.id };
}

/** «Delete» on an empty part: one level out, and at the first level it goes away. */
export function erase(parts: Part[], id: number): Move {
  const i = parts.findIndex((p) => p.id === id);
  const p = parts[i];
  if (!p || p.name) return { parts, at: id };
  const next = parts[i + 1];
  if (p.level > 1 && !(next && next.level > p.level))
    return { parts: shift(parts, id, -1), at: id };
  if (parts.length === 1) return { parts, at: 0 };
  const rest = settle(parts.filter((x) => x.id !== id));
  return { parts: rest, at: rest[Math.max(0, i - 1)]!.id };
}

/** «Another part»: the empty one at the bottom, or a new one at the level of the last. */
export function append(parts: Part[]): Move {
  const end = parts[parts.length - 1]!;
  if (!end.name.trim() || parts.length >= MAX_PARTS) return { parts, at: end.id };
  const fresh = newPart({ level: end.level });
  return { parts: [...parts, fresh], at: fresh.id };
}

/** Copied, pasted or read parts go after the one being written (or at the bottom); an empty line gives them its place. */
export function insert(parts: Part[], list: Partial<NewPart>[], cur: number): Move {
  const here = parts.findIndex((p) => p.id === cur);
  let at = here < 0 ? parts.length - 1 : here;
  const base = here >= 0 && parts[here]!.name.trim() ? parts[here]!.level : 1;
  const fresh = list.map((x) => newPart({ ...x, level: (x.level ?? 1) + base - 1 }));
  const out = [...parts];
  if (at >= 0 && !out[at]!.name.trim()) out.splice(at, 1);
  else at++;
  out.splice(at, 0, ...fresh);
  return { parts: settle(out.slice(0, MAX_PARTS)), at: fresh[0]?.id ?? cur };
}

/* ---------------- a list with ticks ---------------- */

/** Ticks a part or takes it away, with the ones inside; a part taken brings back the ones above it. */
export function tick(parts: { level: number }[], on: boolean[], i: number): boolean[] {
  const out = [...on];
  const want = !on[i];
  let level = parts[i]!.level;
  out[i] = want;
  for (let k = i + 1; k < parts.length && parts[k]!.level > level; k++) out[k] = want;
  if (want)
    for (let k = i - 1; k >= 0 && level > 1; k--)
      if (parts[k]!.level < level) {
        out[k] = true;
        level = parts[k]!.level;
      }
  return out;
}

const at12 = (d: string) => Date.parse(`${d}T12:00:00Z`);
export const daysFrom = (a: string, b: string) => Math.round((at12(b) - at12(a)) / 864e5);
export const moveDay = (d: string, n: number) =>
  new Date(at12(d) + n * 864e5).toISOString().slice(0, 10);

export interface CopyRules {
  times: boolean;
  dates: boolean;
  notes: boolean;
  /** the dates move together, by so many days */
  days: number;
}

/** The parts of another project as they enter the new one. */
export const copied = (p: NewPart, r: CopyRules): NewPart => ({
  ...p,
  day: r.times ? p.day : 0,
  all: r.times ? p.all : 0,
  date: r.dates && p.date ? moveDay(p.date, r.days) : null,
  note: r.notes ? p.note : '',
});

/** Two projects to copy from first: the brothers that have the most parts. */
export function similar(all: Project[], parent: string | null): string[] {
  const kids = new Map<string, number>();
  for (const p of all)
    if (p.parent_uuid) kids.set(p.parent_uuid, (kids.get(p.parent_uuid) ?? 0) + 1);
  return all
    .filter((p) => p.parent_uuid === parent && p.uuid !== parent && kids.has(p.uuid))
    .sort((a, b) => kids.get(b.uuid)! - kids.get(a.uuid)!)
    .slice(0, 2)
    .map((p) => p.uuid);
}

export const fromOutline = (l: OutlinePart[]): NewPart[] =>
  l.map((x) => ({ ...x, color: null, note: '' }));

/** «1h 30m», «45m» */
export function minutes(m: number): string {
  const h = Math.floor(m / 60);
  const x = m % 60;
  return h ? `${h}h${x ? ` ${x}m` : ''}` : `${x}m`;
}

/** The minutes one step further: 5 a day, half an hour (then an hour) in all. */
export function step(which: 'day' | 'all', now: number, by: 1 | -1): number {
  const s = which === 'day' ? 5 : now + (by < 0 ? -1 : 0) < 120 ? 30 : 60;
  return Math.max(0, Math.min(which === 'day' ? 600 : 600000, now + by * s));
}
