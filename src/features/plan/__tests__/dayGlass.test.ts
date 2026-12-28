import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { ProjectsRepo } from '@/features/projects/repo';

import { dayAt, layRoll, rowY, samePlace } from '../calGrid';
import { CalModel, I, monthOf, N } from '../calModel';
import {
  dayGlasses,
  fullTime,
  GLASS_FOOT,
  glassHeight,
  glassRests,
  heightOf,
  inGlass,
  REST_H,
  weekHeights,
} from '../dayGlass';
import { PlanRepo } from '../repo';
import { NO_TIMES } from '../time';

const TODAY = new Date(2030, 2, 4, 10, 0, 0); // Monday 4 March 2030
const D = (n: number) => N(`2030-03-${String(n).padStart(2, '0')}`);
const MARCH = monthOf(D(1));

function setup() {
  const db = memoryDb();
  migrate(db);
  const projects = new ProjectsRepo(db);
  const plan = new PlanRepo(db, 7, () => TODAY);
  plan.saveTimes({ ...NO_TIMES, a: [240, 240, 240, 240, 360, 360, 0] });
  const add = (name: string) => projects.create({ name, position: 'last' })!;
  const pes = add('PeS');
  const api = add('API');
  const video = add('Netflix');
  const code = add('LeetCode');
  plan.saveRepeat(video, Array<number>(7).fill(20), null, null);
  plan.saveRepeat(code, Array<number>(7).fill(60), null, null);
  const mark = (id: string, days: number[]) =>
    plan.mark([{ id, add: days.map((d) => I(D(d))), remove: [] }]);
  mark(pes, [5, 8]);
  mark(api, [8]);
  plan.saveFreeDays([[I(D(6)), 0]]);
  const m = new CalModel(plan.calendar('2030-01-01', '2030-12-31'), null);
  const tall = glassHeight(fullTime(m));
  const roll = (dated: number[] = [], glasses = true) => {
    const s = new Set(dated.map(D));
    return layRoll(
      350,
      1,
      MARCH,
      300,
      s,
      glasses ? { tall, foot: GLASS_FOOT, weeks: weekHeights(m, MARCH, 60, s) } : null,
    );
  };
  return { m, tall, roll, pes, api, video, code };
}

describe('the time of every day', () => {
  it('is a glass as tall as the free time, with everybody inside', () => {
    const { m, tall, roll, pes, api, video, code } = setup();
    expect([fullTime(m), tall]).toEqual([360, 74]);
    const quads = roll().lines[0]!.quads;
    const time = new Map([5, 7, 8].map((d) => [D(d), m.dayTime(D(d), (id) => m.highlighted(id))]));
    const [five, seven, eight] = dayGlasses(m, quads, time);
    // six hours fill it, four are two thirds of it
    expect(eight!.h).toBeCloseTo(74);
    expect(five!.h).toBeCloseTo((74 * 240) / 360);
    // from the bottom: what repeats, the longest first, and then the projects as in the list
    expect(eight!.layers.map((l) => [l.id, l.minutes, l.striped])).toEqual([
      [code, 60, true],
      [video, 20, true],
      [pes, 140, false],
      [api, 140, false],
    ]);
    // twenty minutes are too thin for a number
    expect(eight!.layers.map((l) => l.size)).toEqual([11, 0, 13, 13]);
    // a day nobody took: the rest is free, on top
    expect(seven!.layers.at(-1)).toMatchObject({ id: null, minutes: 160 });
    // all on the same line
    expect(new Set([five, seven, eight].map((g) => g!.base)).size).toBe(1);
    expect(inGlass(m, [{ id: null }, { id: api }, { id: video }]).map((p) => p.id)).toEqual([
      video,
      api,
      null,
    ]);
  });

  it('leaves to each week the room of its tallest day, and a tap finds its day', () => {
    const { m, tall, roll } = setup();
    const w = weekHeights(m, MARCH, 1, new Set([D(13)]))[0]!;
    // the days gone by have nothing; a flag needs its room
    expect(w).toEqual([6, 74, 76, 74, 74]);
    expect(heightOf(m, D(6), tall, 360)).toBe(REST_H);
    const q = roll([13]).lines[0]!.quads[0]!;
    const base = (r: number) => rowY(q, r) + q.glass!;
    expect(base(0)).toBe(6);
    expect(base(1) - base(0)).toBe(74 + GLASS_FOOT);
    expect(base(2) - base(1)).toBe(76 + GLASS_FOOT);
    // on the glass, and on the number under it
    for (const y of [base(1) - 70, base(1) - 5, base(1) + 15]) expect(dayAt([q], 60, y)).toBe(D(5));
    expect(dayAt([q], 60, base(1) + 40)).toBe(D(12));
    expect(glassRests([q], new Set([D(6)]))).toHaveLength(1);
  });

  it('keeps the week at the top when it is turned on and off', () => {
    const { roll } = setup();
    const on = roll();
    const off = roll([], false);
    const top = (r: typeof on, row: number) => {
      const q = r.lines[0]!.quads[0]!;
      return rowY(q, row);
    };
    expect(samePlace(off, on, -40)).toBe(-40);
    // the third week, and back
    const at = samePlace(off, on, top(off, 2) + 3);
    expect(at).toBe(top(on, 1) + on.lines[0]!.quads[0]!.h - 4);
    expect(samePlace(on, off, at)).toBe(top(off, 2) - 4);
    // the start of a month
    expect(samePlace(off, on, off.lines[3]!.y)).toBe(on.lines[3]!.y);
    expect(samePlace(on, off, on.lines[3]!.y)).toBe(off.lines[3]!.y);
  });
});
