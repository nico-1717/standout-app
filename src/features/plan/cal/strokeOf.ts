import type { CalModel } from '../calModel';

/** What the Rest pen puts to rest: everything, or only what repeats. */
export type RestOf = 'all' | 'repeats';

export interface StrokeDraft {
  days: ReadonlySet<number>;
  add: boolean;
  /** it is the Rest pen: `add` puts the rest, or takes it away */
  rest?: RestOf | false;
}

/** What a stroke does: which days it highlights or clears, and which rest days are left after it. A day rests in one way only. */
export function strokeOf(model: CalModel, s: StrokeDraft, sel: string | null = null) {
  const rest = new Set(model.rest);
  const light = new Set(model.light);
  const marks = new Set<number>();
  for (const d of s.days) {
    if (s.rest) {
      if (d < model.today) continue;
      const [to, from] = s.rest === 'all' ? [rest, light] : [light, rest];
      if (s.add) {
        to.add(d);
        from.delete(d);
      } else to.delete(d);
      // the eraser on a rest day takes away the rest only, so what was under it is back; the other pens skip it
    } else if (rest.has(d)) {
      if (!s.add && d >= model.today) rest.delete(d);
    } else {
      marks.add(d);
      // the eraser of everybody takes the small moon away too
      if (!s.add && !sel && d >= model.today) light.delete(d);
    }
  }
  return { rest, light, marks };
}
