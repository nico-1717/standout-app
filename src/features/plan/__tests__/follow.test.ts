import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { ProjectsRepo } from '@/features/projects/repo';

import { drawLayers, layRoll } from '../calGrid';
import { CalModel, I, monthOf, N } from '../calModel';
import { dayGlasses, fullTime, GLASS_FOOT, glassHeight, heightOf, weekHeights } from '../dayGlass';
import { balance, followOf, hasFollow, verdict } from '../follow';
import { PlanRepo } from '../repo';
import { NO_TIMES } from '../time';

const TODAY = new Date(2030, 2, 20, 12, 0, 0); // Wednesday 20 March 2030
const D = (n: number) => N(`2030-03-${String(n).padStart(2, '0')}`);
const MARCH = monthOf(D(1));

function setup() {
  const db = memoryDb();
  migrate(db);
  const projects = new ProjectsRepo(db);
  const plan = new PlanRepo(db, 7, () => TODAY);
  plan.saveTimes({ ...NO_TIMES, a: Array<number>(7).fill(240), until: '2030-03-20' });
  const polimi = projects.create({ name: 'Polimi', position: 'last' })!;
  const reti = projects.create({ name: 'Reti', parent: polimi, position: 'last' })!;
  const notes = projects.create({ name: 'Notes', parent: reti, position: 'last' })!;
  const code = projects.create({ name: 'LeetCode', position: 'last' })!;
  const app = projects.create({ name: 'App', position: 'last' })!;
  plan.saveRepeat(code, Array<number>(7).fill(60), null, null);
  let n = 0;
  const asked = (day: number, id: string, minutes: number) =>
    db.run(
      `INSERT INTO plan_days (uuid, project_uuid, day, kind, minutes, source) VALUES (?, ?, ?, 'study', ?, 'auto')`,
      [`p${++n}`, id, I(D(day)), minutes],
    );
  const did = (day: number, id: string, minutes: number) =>
    db.run(
      `INSERT INTO pomodoro_sessions (uuid, project_uuid, mode, status, start_time, end_time, duration_seconds)
       VALUES (?, ?, 0, 'completato', ?, ?, ?)`,
      [`s${++n}`, id, `${I(D(day))} 08:00:00`, `${I(D(day))} 09:00:00`, minutes * 60],
    );
  const mark = (id: string, days: number[]) =>
    plan.mark(
      new CalModel(plan.calendar('2030-01-01', '2030-12-31'), null).marks(id, days.map(D), true),
    );
  const model = () => new CalModel(plan.calendar('2029-12-01', '2030-12-31'), null);
  return { polimi, reti, notes, code, app, asked, did, mark, model };
}

describe('what was done of the plan of a day', () => {
  it('goes to the project, to the one above it or to what is inside; the rest was not planned', () => {
    const x = setup();
    x.asked(18, x.reti, 120);
    x.asked(18, x.code, 60);
    x.did(18, x.notes, 50);
    x.did(18, x.polimi, 100);
    x.did(18, x.app, 45);
    const { asked, did, other } = x.model().dayDone(D(18));
    expect(asked).toEqual([
      { id: x.reti, minutes: 120, done: 120, over: 30 },
      { id: x.code, minutes: 60, done: 0, over: 0 },
    ]);
    // the lines of the window of that day: all that was done, then what was not planned
    const rows = x.model().dayRows(D(18));
    expect(rows.slice(0, 2)).toEqual([
      { id: x.reti, plan: 120, done: 150 },
      { id: x.code, plan: 60, done: 0 },
    ]);
    expect(rows.slice(2).every((r) => r.plan === 0 && r.done > 0)).toBe(true);
    expect(did.reduce((n, p) => n + p.minutes, 0)).toBe(150);
    expect(other).toEqual([{ id: x.app, minutes: 45 }]);
  });

  it('what repeats inside a project wants its own time', () => {
    const x = setup();
    x.asked(18, x.code, 60);
    x.did(18, x.polimi, 90);
    expect(x.model().dayDone(D(18)).other).toEqual([{ id: x.polimi, minutes: 90 }]);
  });

  it('the ink of a highlighted day rises as much as was done, of the days to come it is full', () => {
    const x = setup();
    x.mark(x.reti, [14, 15, 16, 20, 21]);
    x.asked(14, x.reti, 120);
    x.asked(15, x.reti, 120);
    x.asked(15, x.code, 60);
    x.asked(16, x.reti, 120);
    x.did(14, x.reti, 130);
    x.did(15, x.reti, 60);
    x.did(15, x.code, 60);
    const m = x.model();
    expect([14, 15, 16].map((d) => m.partOfPlan([x.polimi], D(d)))).toEqual([1, 0.5, 0]);
    const quads = layRoll(350, 1, MARCH, 300, new Set()).lines[0]!.quads;
    const draw = (sel: string | null, sheets = true) =>
      drawLayers(m, quads, sel, (id) => m.highlighted(id), { dark: true, bg: '#000000' }, sheets);
    for (const sel of [null, x.reti]) {
      const { veil, pale } = draw(sel);
      // half of the 15th, all of the 16th and of today: the 14th is done, tomorrow has to come
      expect(veil!.match(/M/g)).toHaveLength(3);
      expect([...pale!]).toEqual([D(15), D(16), D(20)]);
    }
    expect(draw(null, false).veil).toBeUndefined();
  });
});

describe('the glasses of the days gone by, and of today', () => {
  const glasses = (m: CalModel, days: number[]) => {
    const tall = glassHeight(fullTime(m));
    const quads = layRoll(350, 1, MARCH, 300, new Set(), {
      tall,
      foot: GLASS_FOOT,
      weeks: weekHeights(m, MARCH, 60, new Set()),
    }).lines[0]!.quads;
    const time = new Map(days.map((d) => [D(d), m.dayTime(D(d), (id) => m.highlighted(id))]));
    return { tall, all: dayGlasses(m, quads, time) };
  };

  it('the glass is the plan; what was not planned is over its edge', () => {
    const x = setup();
    x.asked(18, x.reti, 120);
    x.did(18, x.reti, 60);
    x.did(18, x.app, 60);
    x.did(17, x.app, 60);
    x.asked(16, x.reti, 120);
    const m = x.model();
    const { tall, all } = glasses(m, [16, 17, 18]);
    const [empty, free, half] = all;
    const hour = tall / 4;
    expect(half!.h).toBeCloseTo(3 * hour + 3);
    expect(heightOf(m, D(18), tall, 240)).toBeCloseTo(half!.h);
    expect(half!.layers.map((l) => [l.id, l.minutes, !!l.veil])).toEqual([
      [x.reti, 60, false],
      [x.app, 60, true],
    ]);
    // it starts over the edge, not over what was done
    expect(half!.base - half!.layers[1]!.y).toBeCloseTo(2.5 * hour + 3);
    // nothing was planned: only what was done, in its colour
    expect([free!.box, free!.layers[0]!.veil]).toEqual(['', null]);
    // nothing was done: the glass is empty
    expect([empty!.box.length > 0, empty!.layers]).toEqual([true, []]);
  });

  it('today the plan is pale, and says what is still to do', () => {
    const x = setup();
    x.mark(x.reti, [20]);
    x.did(20, x.reti, 60);
    x.did(20, x.code, 60);
    const [today] = glasses(x.model(), [20]).all;
    const by = new Map(today!.layers.map((l) => [l.id, l]));
    expect(by.get(x.code)).toMatchObject({ left: 0, veil: null, line: '' });
    expect(by.get(x.reti)).toMatchObject({ minutes: 180, left: 120, pale: true });
    expect(by.get(x.reti)!.line).not.toBe('');
  });
});

describe('how the plan is followed', () => {
  it('up to yesterday: the days, how much, and what was out of the plan', () => {
    const x = setup();
    expect(hasFollow(x.model())).toBe(false);
    for (const [d, a, b] of [
      [13, 100, 100],
      [14, 100, 0],
      [18, 200, 250],
      [19, 100, 50],
    ] as const) {
      x.asked(d, x.reti, a);
      if (b) x.did(d, x.reti, b);
    }
    x.did(19, x.app, 30);
    // today is not over, and the 12th is out of the last week
    x.did(20, x.reti, 500);
    x.asked(12, x.reti, 300);
    const m = x.model();
    expect(hasFollow(m)).toBe(true);
    const week = followOf(m, '7');
    expect(week.days.map((d) => d.day)).toEqual([13, 14, 15, 16, 17, 18, 19].map(D));
    expect(week).toMatchObject({ planned: 4, full: 2, ratio: 0.8, asked: 125, did: 100 });
    expect([week.other, week.others]).toEqual([30, [{ id: x.app, minutes: 30 }]]);
    expect(followOf(m, '30')).toMatchObject({ planned: 5, full: 2 });
    // usually: Tuesdays (12 and 19) are 300 and 100 asked, 0 and 50 done
    expect(followOf(m, '90').days[1]).toEqual({ day: 1, asked: 200, did: 25, other: 15 });
  });

  it('says if one asks too much or too little of oneself', () => {
    expect([0.3, 0.8, 1, 1.2, 2].map(verdict)).toEqual([1, 2, 3, 4, 5]);
    expect(balance(1)).toBe(0.5);
    expect(balance(0.8)).toBeCloseTo(0.68);
    expect([balance(0), balance(9)]).toEqual([0.96, 0.04]);
  });
});
