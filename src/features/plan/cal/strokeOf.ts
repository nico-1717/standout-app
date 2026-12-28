import type { CalModel } from '../calModel';

export interface StrokeDraft {
  days: ReadonlySet<number>;
  add: boolean;
  /** it is the Rest pen: `add` puts the rest, or takes it away */
  rest?: boolean;
}

/** What a stroke does: which days it highlights or clears, and which rest days are left after it. */
export function strokeOf(model: CalModel, s: StrokeDraft) {
  const rest = new Set(model.rest);
  const marks = new Set<number>();
  for (const d of s.days) {
    if (s.rest) {
      if (d < model.today) continue;
      if (s.add) rest.add(d);
      else rest.delete(d);
      // the eraser on a rest day takes away the rest only, so what was under it is back; the other pens skip it
    } else if (rest.has(d)) {
      if (!s.add && d >= model.today) rest.delete(d);
    } else marks.add(d);
  }
  return { rest, marks };
}
