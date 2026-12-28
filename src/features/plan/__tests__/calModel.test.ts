import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { ProjectsRepo } from '@/features/projects/repo';

import {
  boardHeight,
  dayAt,
  drawLayers,
  layMonths,
  layPens,
  monthAt,
  scrollFor,
  strokePath,
} from '../calGrid';
import { CalModel, firstOf, hm, hoursText, I, monthOf, N, nextStep, turnHue } from '../calModel';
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
  plan.saveTimes({ ...NO_TIMES, a: [120, 120, 120, 120, 120, 60, 0] });
  const polimi = projects.create({ name: 'Polimi', position: 'last' })!;
  const reti = projects.create({ name: 'Reti', parent: polimi, position: 'last' })!;
  const basi = projects.create({ name: 'Basi', parent: polimi, position: 'last' })!;
  const english = projects.create({ name: 'English', position: 'last' })!;
  const model = (root: string | null = null) =>
    new CalModel(plan.calendar('2030-01-01', '2030-12-31'), root);
  const mark = (id: string, days: number[], add = true) => plan.mark(model().marks(id, days, add));
  return { db, projects, plan, polimi, reti, basi, english, model, mark };
}

describe('the days', () => {
  it('go to numbers and back', () => {
    expect(I(D(31) + 1)).toBe('2030-04-01');
    expect(I(firstOf(MARCH))).toBe('2030-03-01');
    expect(monthOf(firstOf(MARCH + 12))).toBe(MARCH + 12);
  });
  it('the minutes as they are written, and the steps of the buttons', () => {
    expect([hm(0), hm(45), hm(60), hm(135)]).toEqual(['0m', '45m', '1h', '2h 15m']);
    expect(hoursText(135)).toBe('2h');
    expect(nextStep(0, 1)).toBeGreaterThan(0);
    expect(nextStep(5, -1)).toBe(0);
    let m = 0;
    for (let i = 0; i < 8; i++) m = nextStep(m, 1);
    for (let i = 0; i < 8; i++) m = nextStep(m, -1);
    expect(m).toBe(0);
  });
});

describe('a stroke of the highlighter', () => {
  it('goes up to who is above, and the eraser clears who is inside', () => {
    const { polimi, reti, basi, english, model, mark } = setup();
    mark(reti, [D(5), D(6)]);
    mark(basi, [D(6)]);
    mark(english, [D(6)]);
    let m = model();
    expect([...m.highlighted(polimi)].sort()).toEqual([D(5), D(6)]);
    // clearing a part leaves the days of who is above
    mark(reti, [D(5), D(6)], false);
    m = model();
    expect([...m.highlighted(reti)]).toEqual([]);
    expect([...m.highlighted(polimi)].sort()).toEqual([D(5), D(6)]);
    // from the father: everything inside goes
    mark(polimi, [D(6)], false);
    m = model();
    expect([...m.highlighted(basi)]).toEqual([]);
    expect([...m.highlighted(english)]).toEqual([D(6)]);
    // nothing to change, nothing to save
    expect(m.marks(english, [D(6)], true)).toEqual([]);
    expect(m.marks(english, [D(9)], false)).toEqual([]);
  });

  it('what repeats is seen on its days without being highlighted', () => {
    const { plan, english, model } = setup();
    plan.saveRepeat(english, [30, 0, 0, 0, 0, 0, 0], '2030-03-20', null);
    const m = model();
    expect([...m.days(english, D(1), D(31))]).toEqual([D(4), D(11), D(18)]);
    expect(m.repeatsOn(english, D(11))).toBe(true);
    expect(m.minutesOn(english, D(11))).toBe(30);
  });
});

describe('the ink', () => {
  it('the bottle is the time there is less the hours given; pouring out of a father shrinks its parts', () => {
    const { plan, polimi, reti, basi, model } = setup();
    plan.saveTimes({
      ...NO_TIMES,
      a: [120, 120, 120, 120, 120, 60, 0],
      until: '2030-03-10',
    });
    plan.ink([
      { id: polimi, minutes: 600 },
      { id: reti, minutes: 400 },
      { id: basi, minutes: 200 },
    ]);
    const m = model();
    expect(m.allTime()).toBe(660);
    expect(m.used()).toBe(600);
    expect(m.spare()).toBe(60);
    const less = m.pour(polimi, 300);
    expect(less.get(polimi)).toBe(300);
    expect(less.get(reti)! + less.get(basi)!).toBeLessThanOrEqual(300);
    expect(less.get(reti)! / less.get(basi)!).toBeCloseTo(2, 1);
    expect(m.spare(less)).toBe(360);
  });
  it('one week can have its own hours, and one day too', () => {
    const { plan, model } = setup();
    plan.saveTimes({
      ...NO_TIMES,
      a: Array<number>(7).fill(60),
      m: { '2030-03': Array<number>(7).fill(90) },
      w: { '2030-03-11': Array<number>(7).fill(30) },
    });
    plan.saveFree('2030-03-12', 0);
    const m = model();
    expect([m.freeOn(D(5)), m.freeOn(D(11)), m.freeOn(D(12)), m.freeOn(D(31) + 1)]).toEqual([
      90, 30, 0, 60,
    ]);
  });
});

describe('where everything goes', () => {
  it.each([1, 2, 4, 12] as const)('%d months: every day is found under its own point', (view) => {
    const quads = layMonths(350, view, view === 12 ? MARCH - 2 : MARCH, 420);
    expect(quads).toHaveLength(view);
    const seen = new Set<number>();
    for (let y = 1; y < boardHeight(quads); y += 5)
      for (let x = 1; x < 350; x += 5) {
        const d = dayAt(quads, x, y);
        if (d !== null) seen.add(d);
      }
    const from = firstOf(quads[0]!.month);
    const to = firstOf(quads[0]!.month + view);
    expect(seen.size).toBe(to - from);
    expect(dayAt(quads, -5, 10)).toBeNull();
    const q = quads[quads.length - 1]!;
    expect(monthAt(quads, q.x + 10, q.y + 10)).toBe(q.month);
  });

  it('a stroke is always the same for the same place, and different from the next', () => {
    expect(strokePath(100, 26, 3)).toBe(strokePath(100, 26, 3));
    expect(strokePath(100, 26, 3)).not.toBe(strokePath(100, 26, 4));
  });

  it('the pen taken is full, the others are pale', () => {
    const { english, polimi, model, mark } = setup();
    mark(english, [D(5), D(6), D(7)]);
    mark(polimi, [D(20)]);
    const m = model();
    const quads = layMonths(350, 1, MARCH, 300);
    const days = (id: string) => m.days(id, D(1), D(31));
    const look = { dark: true, bg: '#000000' };
    const all = drawLayers(m, quads, null, days, look);
    expect(all.strokes).toHaveLength(2);
    expect(all.lit.size).toBe(4);
    const one = drawLayers(m, quads, english, days, look);
    expect(one.strokes).toHaveLength(2);
    expect([...one.lit].sort()).toEqual([D(5), D(6), D(7)]);
  });

  it('the pens: the roots, then a pen with its parts and its brothers; in a project only that one', () => {
    const { polimi, reti, basi, english, model } = setup();
    const keys = (t: ReturnType<typeof layPens>) => t.pens.map((p) => p.key);
    const m = model();
    expect(keys(layPens(m, null, null, 374, 0))).toEqual([polimi, english]);
    expect(keys(layPens(m, polimi, 'pen', 374, 0))).toEqual(['*all', polimi, reti, basi, english]);
    expect(keys(layPens(m, reti, 'pen', 374, 0))).toEqual([polimi, reti, basi]);
    const inside = model(polimi);
    expect(keys(layPens(inside, polimi, null, 374, 0))).toEqual([polimi, reti, basi]);
    // the pen in hand is higher
    const up = layPens(m, polimi, 'pen', 374, 0).pens.find((p) => p.key === polimi)!;
    const down = layPens(m, polimi, null, 374, 0).pens.find((p) => p.key === polimi)!;
    expect(up.y).toBeLessThan(down.y);
    // the row scrolls so that the pen taken is seen with its parts
    const t = { pens: [], tools: [], seen: 200, full: 600, from: 300, to: 420 };
    expect(scrollFor(t, 0, 'x')).toBe(226);
    expect(scrollFor(t, 500, 'x')).toBe(266);
    expect(scrollFor(t, 500, null)).toBe(0);
  });

  it('a part with the colour of its father is turned a little', () => {
    expect(turnHue('#0a84ff', 26)).not.toBe('#0a84ff');
    expect(turnHue('#0a84ff', 26)).toMatch(/^#[0-9a-f]{6}$/i);
  });
});
