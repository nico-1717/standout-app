import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { ProjectsRepo } from '@/features/projects/repo';

import { CalModel, N } from '../calModel';
import { PlanRepo } from '../repo';
import {
  canTake,
  evenly,
  freeIn,
  glassesOf,
  heldBy,
  lineOf,
  mostFor,
  pour,
  pull,
  roomOf,
  widen,
  stack,
  writeGlasses,
  type Glass,
} from '../share';
import { NO_TIMES, readTimes, writeTimes } from '../time';

const all = () => true;
const NO: ReadonlySet<number> = new Set();
/** [day, total, pes, api] */
const G = (...l: [number, number, number, number][]): Glass[] =>
  l.map(([d, total, p, a]) => ({
    d,
    total,
    own: new Map([...(p ? [['pes', p] as const] : []), ...(a ? [['api', a] as const] : [])]),
  }));
const see = (l: Glass[]) => l.map((g) => [g.own.get('pes') ?? 0, g.own.get('api') ?? 0]);
const KIDS = ['pes', 'api'];

describe('sharing the days', () => {
  const turns = G(
    [4, 180, 180, 0],
    [5, 60, 0, 60],
    [6, 90, 90, 0],
    [7, 180, 0, 180],
    [8, 240, 240, 0],
  );

  it('a pen stops when its days are full, and takes more only from the days picked', () => {
    expect(heldBy(turns, 'api')).toBe(240);
    expect(mostFor(turns, 'api', NO, all)).toBe(240);
    expect(pull(turns, 'api', 600, NO, all)).toEqual(turns);
    const picks = new Set([4, 8]);
    expect(mostFor(turns, 'api', picks, all)).toBe(240 + 180 + 240);
    // the same from each
    expect(see(pull(turns, 'api', 240 + 180, picks, all))).toEqual([
      [90, 90],
      [0, 60],
      [90, 0],
      [0, 180],
      [150, 90],
    ]);
    // a small day gives all it has, the other one the rest
    const more = pull(turns, 'api', 240 + 400, picks, all);
    expect(see(more)[0]).toEqual([0, 180]);
    expect(see(more)[4]).toEqual([20, 220]);
  });

  it('a pen pulled down gives back the days near the others; the other one takes them without picking', () => {
    const row = G([4, 180, 180, 0], [5, 60, 60, 0], [6, 120, 120, 0], [7, 60, 0, 60]);
    const less = pull(row, 'pes', 360 - 150, NO, all);
    expect(see(less)).toEqual([
      [180, 0],
      [30, 0],
      [0, 0],
      [0, 60],
    ]);
    expect(less.map(freeIn)).toEqual([0, 30, 120, 0]);
    expect(mostFor(less, 'api', NO, all)).toBe(210);
    expect(see(pull(less, 'api', 180, NO, all))).toEqual([
      [180, 0],
      [30, 0],
      [0, 120],
      [0, 60],
    ]);
  });

  it('nobody takes a day after its end', () => {
    const can = (id: string, d: number) => id !== 'api' || d < 8;
    expect(mostFor(turns, 'api', new Set([8]), can)).toBe(240);
    expect(lineOf(turns[4]!, KIDS, null, can)).toEqual({ low: 'pes', other: null });
  });

  it('the line in a glass: the second is under it, and the other has the rest', () => {
    for (const g of turns) expect(lineOf(g, KIDS, null, all)).toEqual({ low: 'api', other: 'pes' });
    const l = pour(turns, 8, 180, { low: 'api', other: 'pes' });
    expect(see(l)[4]).toEqual([60, 180]);
    expect(see(pour(l, 8, 0, { low: 'api', other: 'pes' }))[4]).toEqual([240, 0]);
    // with three, the pen in use comes in from the bottom and takes from both
    const three = [...KIDS, 'com'];
    expect(stack(three, 'pes')).toEqual(['api', 'com', 'pes']);
    const line = lineOf(l[4]!, three, 'com', all)!;
    expect(line).toEqual({ low: 'com', other: null });
    expect(pour(l, 8, 120, line)[4]!.own).toEqual(
      new Map([
        ['pes', 30],
        ['api', 90],
        ['com', 120],
      ]),
    );
  });

  it('evenly', () => {
    const l = evenly(turns, KIDS, all);
    expect(heldBy(l, 'pes')).toBeCloseTo(375);
    expect(heldBy(l, 'api')).toBeCloseTo(375);
  });
});

/* ---------------- on the calendar ---------------- */

const TODAY = new Date(2030, 2, 4, 10, 0, 0); // Monday 4 March 2030
const D = (n: number) => N(`2030-03-${String(n).padStart(2, '0')}`);
function setup() {
  const db = memoryDb();
  migrate(db);
  const projects = new ProjectsRepo(db);
  const plan = new PlanRepo(db, 7, () => TODAY);
  plan.saveTimes({ ...NO_TIMES, a: [120, 120, 120, 120, 120, 60, 0], until: '2030-03-31' });
  const anno = projects.create({ name: '2 anno', position: 'last' })!;
  const pes = projects.create({ name: 'PeS', parent: anno, position: 'last' })!;
  const api = projects.create({ name: 'API', parent: anno, position: 'last' })!;
  const model = () => new CalModel(plan.calendar('2030-01-01', '2030-12-31'), null);
  const mark = (id: string, days: number[]) => plan.mark(model().marks(id, days, true));
  const save = (l: Glass[]) => {
    const m = model();
    const w = writeGlasses(m, anno, l);
    plan.mark(w.marks);
    plan.ink(w.hours);
    plan.saveTimes({ ...m.times, s: w.shares });
    plan.redistribute();
  };
  mark(pes, [D(5), D(7)]);
  mark(api, [D(6), D(8)]);
  const glasses = (m: CalModel) => glassesOf(m, anno);
  return { plan, anno, pes, api, model, mark, save, glasses };
}

describe('the days shared, on the calendar', () => {
  it('are the time of the days, and stay as they were left', () => {
    const { anno, pes, api, model, save, glasses } = setup();
    let m = model();
    const l = glasses(m);
    expect(l.map((g) => [g.d, g.total])).toEqual([5, 6, 7, 8].map((n) => [D(n), 120]));
    expect(m.inPen(api)).toBe(240);

    save(pour(l, D(7), 90, lineOf(l[2]!, m.children(anno), null, canTake(m))!));
    m = model();
    expect(m.hoursOn(api, D(7))).toBeCloseTo(90);
    expect(m.hoursOn(pes, D(7))).toBeCloseTo(30);
    expect(m.inPen(api)).toBeCloseTo(330);
    expect(m.inPen(pes)).toBeCloseTo(150);
    expect(m.toGive(anno)).toBeCloseTo(0);
    expect(m.highlighted(api).has(D(7))).toBe(true);

    // the whole day passes: it is no longer highlighted for the other
    save(pour(glasses(m), D(7), 120, { low: api, other: pes }));
    m = model();
    expect(m.highlighted(pes).has(D(7))).toBe(false);
    expect(m.times.s).toEqual({});
    expect(m.inPen(api)).toBeCloseTo(360);
  });

  it('time that nobody has is still to give', () => {
    const { anno, pes, model, save, glasses } = setup();
    let m = model();
    save(pull(glasses(m), pes, 60, NO, canTake(m)));
    m = model();
    expect(m.inPen(pes)).toBeCloseTo(60);
    expect(m.toGive(anno)).toBeCloseTo(180);
    expect(
      glasses(m)
        .map(freeIn)
        .reduce((a, b) => a + b),
    ).toBeCloseTo(180);
  });

  it('hours given by hand become the time of their days', () => {
    const { plan, pes, api, model, save, glasses } = setup();
    // more than its days hold, or less: the days say how much there is
    plan.ink([
      { id: api, minutes: 600 },
      { id: pes, minutes: 100 },
    ]);
    plan.redistribute();
    let m = model();
    const l = glasses(m);
    expect(l.map((g) => g.total)).toEqual([120, 120, 120, 120]);
    expect(heldBy(l, api)).toBe(240);
    expect(heldBy(l, pes)).toBe(240);
    save(pull(l, pes, 200, NO, canTake(m)));
    m = model();
    expect(m.pen(api).hours).toBe(0);
    expect(m.pen(pes).hours).toBe(0);
    expect(m.inPen(api)).toBeCloseTo(240);
    expect(m.inPen(pes)).toBeCloseTo(200, 0);
  });

  it('the hours of the project itself are shared by its parts, day by day', () => {
    const { plan, anno, pes, api, model, save, glasses } = setup();
    plan.ink([{ id: anno, minutes: 240 }]);
    plan.redistribute();
    let m = model();
    const l = glasses(m);
    const time = l.reduce((n, g) => n + g.total, 0);
    // all the time of its four days, not the 4 hours given by hand
    expect(time).toBe(480);
    save(pull(l, api, heldBy(l, api) + 30, new Set([D(5)]), canTake(m)));
    m = model();
    expect(m.inPen(anno)).toBeCloseTo(480, 0);
    expect(m.inPen(api)).toBeCloseTo(270, 0);
    expect(m.inPen(pes)).toBeCloseTo(210, 0);
  });

  it('with hours both to the project and to its parts, the time is the one it would have without them', () => {
    const { plan, anno, api, model, save, glasses } = setup();
    plan.ink([
      { id: anno, minutes: 480 },
      { id: api, minutes: 400 },
    ]);
    plan.redistribute();
    let m = model();
    const l = glasses(m);
    expect(l.map((g) => g.total)).toEqual([120, 120, 120, 120]);
    save(pour(l, D(5), 60, lineOf(l[0]!, m.children(anno), null, canTake(m))!));
    m = model();
    // what is seen before a change is what is seen after it
    expect(glasses(m).map((g) => g.total)).toEqual([120, 120, 120, 120]);
    expect(m.hoursOn(api, D(5))).toBeCloseTo(60);
  });

  it('hours by hand to one part leave the other one its days', () => {
    const { plan, anno, pes, api, model, save, glasses } = setup();
    plan.ink([
      { id: anno, minutes: 480 },
      { id: api, minutes: 400 },
    ]);
    plan.redistribute();
    const l = glasses(model());
    expect(heldBy(l, api)).toBeCloseTo(240);
    expect(heldBy(l, pes)).toBeCloseTo(240);
    save(l);
    expect([...model().highlighted(pes)]).toEqual([D(5), D(7)]);
    expect(model().inPen(pes)).toBeCloseTo(240);
  });

  it('a day highlighted for another one too is shared evenly again', () => {
    const { anno, pes, api, model, mark, save, glasses } = setup();
    let m = model();
    save(pour(glasses(m), D(7), 90, { low: api, other: pes }));
    save(pour(glasses(model()), D(5), 30, { low: api, other: pes }));
    m = model();
    expect(Object.keys(m.times.s)).toHaveLength(2);
    const { plan } = { plan: m };
    expect(plan.hoursOn(api, D(5))).toBeCloseTo(30);
    mark(anno, [D(9)]);
    expect(model().hoursOn(api, D(5))).toBeCloseTo(30);
  });
});

describe('the main pens', () => {
  it('a pen with days gives a little of each one back, and takes it again; no day is lost', () => {
    const { anno, pes, api, model, plan } = setup();
    const save = (l: Glass[]) => {
      const m = model();
      const w = writeGlasses(m, null, l);
      plan.mark(w.marks);
      plan.ink(w.hours);
      plan.saveTimes({ ...m.times, s: w.shares });
      plan.redistribute();
    };
    const all = glassesOf(model(), null);
    expect(heldBy(all, anno)).toBe(480);
    expect(roomOf(all, anno)).toEqual([20, 480]);
    const free = model().spare();
    save(widen(all, anno, 240));
    let m = model();
    expect(m.inPen(anno)).toBeCloseTo(240, 0);
    expect(m.spare()).toBeCloseTo(free + 240, 0);
    expect(m.inPen(pes)).toBeCloseTo(120, 0);
    expect(m.inPen(api)).toBeCloseTo(120, 0);
    save(widen(glassesOf(m, null), anno, 0));
    m = model();
    expect(m.daysToCome(anno)).toHaveLength(4);
    save(widen(glassesOf(m, null), anno, 9999));
    m = model();
    expect(m.inPen(anno)).toBeCloseTo(480, 0);
    expect(m.times.s).toEqual({});
  });

  it('the blocks written are what the calendar shows', () => {
    const { plan, pes, api, model } = setup();
    plan.ink([{ id: api, minutes: 130 }]);
    plan.redistribute();
    expect(model().hoursOn(api, D(8))).toBe(120);
    expect(plan.toDo('2030-03-08').map((x) => [x.project, x.goal])).toEqual([[api, 120]]);
    expect(plan.toDo('2030-03-07').map((x) => [x.project, x.goal])).toEqual([[pes, 120]]);
  });
});

describe('how the shares are written', () => {
  const id = '0190b0c0-0000-7000-8000-000000000001';
  it('only what is right stays, and it goes and comes back', () => {
    const t = readTimes({
      s: { [id]: { '2030-03-05': 250, '2030-02-31': 5, x: 1 }, no: { '2030-03-05': 1 } },
    });
    expect(t.s).toEqual({ [id]: { '2030-03-05': 250 } });
    expect(readTimes(writeTimes(t))).toEqual(t);
    expect(writeTimes({ ...NO_TIMES, s: {} })).toBeNull();
  });
});
