import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { ProjectsRepo } from '@/features/projects/repo';

import {
  boardHeight,
  dayAt,
  drawLayers,
  hourSteps,
  layMonths,
  layPens,
  layRoll,
  lightMoons,
  linesNear,
  monthAt,
  monthAtTop,
  partsOf,
  partStroke,
  placeOf,
  repeatMarks,
  restStrokes,
  rollFrom,
  scrollFor,
  shareDays,
  strokeHeight,
  strokePath,
  titleLines,
} from '../calGrid';
import { strokeOf } from '../cal/strokeOf';
import { weekFlags } from '../cal/WeekPager';
import type { CalEvent } from '../calendar';
import {
  dow,
  CalModel,
  firstOf,
  hm,
  hoursText,
  I,
  monthOf,
  N,
  nextStep,
  soundsLike,
  strokeColor,
  turnHue,
} from '../calModel';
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

describe('an important date', () => {
  it('finds the project its name says', () => {
    const l = ['Comunicazioni', 'Fisica 2', 'API', 'Exam', 'Fisica', '2 anno'].map((name) => ({
      id: name,
      name,
    }));
    expect(soundsLike("Comunicazioni's EXAM", l)).toEqual(['Comunicazioni']);
    expect(soundsLike('Orale di fisica', l)).toEqual(['Fisica', 'Fisica 2']);
    expect(soundsLike('API EXAM 2', l)).toEqual(['API']);
    expect(soundsLike('Dentist', l)).toEqual([]);
  });
  it('says how much a day is left before it, without the rest days', () => {
    const { plan, english, model } = setup();
    expect(model().dailyFor(english, D(10))).toBeNull();
    plan.ink([{ id: english, minutes: 600 }]);
    expect(model().dailyFor(english, D(9))).toEqual({ all: 600, day: 120 });
    expect(model().dailyFor(english, D(4))).toEqual({ all: 600, day: 0 });
  });
  it('the project that is open keeps its colour, the ones inside are turned', () => {
    const { polimi, reti, basi, model } = setup();
    const all = model();
    expect(all.pen(reti).color).not.toBe(all.pen(polimi).color);
    const inside = model(reti);
    expect(inside.pen(reti).color).toBe(inside.pen(reti).own);
    expect(inside.pen(basi).color).not.toBe(inside.pen(polimi).color);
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

  it('what repeats does not colour its days: a small line under each, grey until it is done', () => {
    const { db, plan, english, polimi, model } = setup();
    plan.saveRepeat(english, [30, 0, 30, 0, 0, 0, 0], '2030-03-20', null);
    const m = model();
    expect([...m.days(english, D(1), D(31))]).toEqual([]);
    expect(m.repeatsOn(english, D(11))).toBe(true);
    expect(m.minutesOn(english, D(11))).toBe(30);
    expect(m.repeating(null).map((p) => p.id)).toEqual([english]);
    expect(m.repeating(polimi)).toEqual([]);
    const pen = m.pen(english);
    expect([D(4), D(5), D(6), D(18), D(25)].map((d) => m.partDone(pen, d))).toEqual([
      0,
      null,
      0,
      0,
      null, // it is over
    ]);
    const q = layRoll(350, 1, MARCH, 420).lines[0]!.quads[0]!;
    const marks = repeatMarks(m, q, 1, null, new Set([D(6)]), true);
    // 4, 6, 11, 13, 18, 20: all to do, inside the stroke of their day
    expect(marks.map((x) => [x.part, x.on])).toEqual(
      [4, 6, 11, 13, 18, 20].map((d) => [0, d === 6]),
    );
    const row = Math.floor((3 + dow(D(1))) / 7);
    expect(marks[0]!.y).toBeLessThan(q.y + row * q.h + strokeHeight(q));
    expect(repeatMarks(m, q, 2, null, new Set(), true)).toEqual([]);

    // done for half today; a day gone by counts only if it was done in the week before
    const did = (day: string, seconds: number, n: number) =>
      db.run(
        `INSERT INTO pomodoro_sessions (uuid, project_uuid, mode, status, start_time, end_time, duration_seconds)
         VALUES (?, ?, 0, 'archiviato', ?, ?, ?)`,
        [`s${n}`, english, `${day} 08:00:00`, `${day} 08:30:00`, seconds],
      );
    did('2030-03-04', 900, 1);
    did('2030-02-25', 1800, 2);
    const after = model();
    const p = after.pen(english);
    const feb = (d: number) => D(1) - 29 + d;
    expect([D(4), feb(27), feb(25), feb(20)].map((d) => after.partDone(p, d))).toEqual([
      0.5,
      0,
      1,
      null,
    ]);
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

describe('the days marked by the old Plan page', () => {
  it('go away: a sub-project is never highlighted without who contains it', () => {
    const db = memoryDb();
    migrate(db);
    const projects = new ProjectsRepo(db);
    const plan = new PlanRepo(db, 7, () => new Date(2026, 11, 28, 10));
    const polimi = projects.create({ name: 'Polimi' })!;
    const year = projects.create({ name: '3 anno', parent: polimi })!;
    const reti = projects.create({ name: 'Reti', parent: year })!;
    const days = (id: string) => [...(plan.painted('2026-01-01').get(id) ?? [])].sort();
    plan.mark([
      { id: polimi, add: ['2027-01-04', '2027-01-05'], remove: [] },
      { id: year, add: ['2027-01-04'], remove: [] },
      { id: reti, add: ['2026-12-01', '2027-01-04', '2027-01-05'], remove: [] },
    ]);
    expect(plan.dropLeftovers()).toBe(true);
    expect(days(reti)).toEqual(['2027-01-04']);
    expect(days(polimi)).toHaveLength(2);
    expect(plan.dropLeftovers()).toBe(false);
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

  it('the line of a date leaves room for its flag, and that room is of its day', () => {
    const plain = layRoll(350, 1, MARCH, 420).lines[0]!;
    const roll = layRoll(350, 1, MARCH, 420, new Set([D(13), D(14)]));
    const l = roll.lines[0]!;
    const q = l.quads[0]!;
    const row = Math.floor((12 + dow(D(1))) / 7);
    expect(q.down!.slice(0, row).every((x) => x === 0)).toBe(true);
    expect(q.down![row]).toBeGreaterThanOrEqual(18);
    expect(q.down![q.rows - 1]).toBe(q.down![row]);
    expect(l.h - q.rows * q.h).toBeCloseTo(q.down![row]!);
    expect(plain.quads[0]!.down).toBeUndefined();
    const x = (dow(D(13)) + 0.5) * q.w;
    const start = q.y + row * q.h;
    expect(dayAt(l.quads, x, start + 2)).toBe(D(13)); // the flag
    expect(dayAt(l.quads, x, start + q.down![row]! + 5)).toBe(D(13)); // the number
    expect(dayAt(l.quads, x, start - 2)).toBe(D(6));
    // the other views have small flags, and no room
    expect(layRoll(350, 2, MARCH, 420, new Set([D(13)])).lines[0]!.quads[0]!.down).toBeUndefined();
  });

  it('a title is in two lines at most, and a long word is cut by itself', () => {
    expect(titleLines('Orale', 4.7)).toEqual(['Orale']);
    expect(titleLines('Piazza EXAM', 4.7)).toEqual(['Piazza', 'EXAM']);
    expect(titleLines('TOL - Test', 4.7)).toEqual(['TOL -', 'Test']);
    const [a, b] = titleLines('Comunicazioni EXAM', 4.7);
    expect(a).toMatch(/^Comuni?…$/);
    expect(b).toBe('EXAM');
    expect(titleLines('Orale di Fisica con il professore', 4.7)).toHaveLength(2);
  });

  it('a stroke is always the same for the same place, and different from the next', () => {
    expect(strokePath(100, 26, 3)).toBe(strokePath(100, 26, 3));
    expect(strokePath(100, 26, 3)).not.toBe(strokePath(100, 26, 4));
  });

  it('more projects on a day: from two hours up they are sheets, the others a small line', () => {
    const { plan, projects, english, polimi, model, mark } = setup();
    const gym = projects.create({ name: 'Gym', position: 'last' })!;
    mark(polimi, [D(5), D(6), D(7), D(8)]);
    mark(english, [D(5), D(6), D(7)]);
    mark(gym, [D(6)]);
    const on = (id: string, d: number, m: number) => plan.dayMinutes(id, I(d), m);
    on(polimi, D(5), 150);
    on(english, D(5), 120);
    on(polimi, D(6), 150);
    on(english, D(6), 119);
    on(gym, D(6), 30);
    on(polimi, D(7), 30);
    on(english, D(7), 60);
    const m = model();
    const days = (id: string) => m.days(id, D(1), D(31));
    const { big, little } = shareDays(m, days);
    expect(new Set(big.get(D(5)))).toEqual(new Set([polimi, english]));
    expect(big.get(D(6))).toEqual([polimi]);
    expect(new Set(little.get(D(6))!.map((x) => x.pen.id))).toEqual(new Set([english, gym]));
    expect(big.get(D(7))).toEqual([english]); // nobody gets to two hours: who has more
    expect(big.get(D(8))).toEqual([polimi]);
    const quads = layMonths(350, 1, MARCH, 300);
    const look = { dark: true, bg: '#000000' };
    const all = drawLayers(m, quads, null, days, look);
    // the pile of the 5 (two sheets and what keeps them apart), then 6, 7 and 8
    expect(all.strokes.filter((x) => x.color === '#000000')).toHaveLength(1);
    expect(all.strokes).toHaveLength(6);
    const lines = repeatMarks(m, quads[0]!, 1, null, all.lit, true, all.little);
    expect(lines).toHaveLength(3);
    expect(lines.every((x) => x.on && x.part === 0)).toBe(true);
    // a preview is as before
    expect(drawLayers(m, quads, null, days, look, false).little.size).toBe(0);
  });

  it('what repeats is in the pen, and the pen does not go under it', () => {
    const { plan, english, model } = setup();
    plan.saveTimes({ ...NO_TIMES, a: Array<number>(7).fill(120), until: '2030-03-13' });
    plan.saveRepeat(english, Array<number>(7).fill(30), null, null);
    const m = model();
    expect(m.left(english)).toBe(0);
    expect(m.inPen(english)).toBe(300);
    expect(m.spare()).toBe(1200 - 300);
    const more = m.fill(english, 480);
    expect(m.inPen(english, more)).toBe(480); // what repeats is inside its hours
    expect(m.spare(more)).toBe(1200 - 480);
    expect(m.inPen(english, m.fill(english, 240))).toBe(300);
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
    // put back, the pens around it stay, and it is as high as its brothers
    const back = layPens(m, null, null, 374, 0, reti);
    expect(keys(back)).toEqual([polimi, reti, basi]);
    expect(back.pens[1]!.y).toBe(back.pens[2]!.y);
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

describe('the rest days', () => {
  const REST = [D(6), D(7)];
  function resting() {
    const s = setup();
    s.mark(s.polimi, [D(5), D(6), D(7), D(8)]);
    s.plan.ink([{ id: s.polimi, minutes: 240 }]);
    s.plan.saveRepeat(s.english, [0, 30, 30, 0, 0, 0, 0], null, null);
    s.plan.saveFreeDays(REST.map((d) => [I(d), 0]));
    s.plan.redistribute();
    return s;
  }

  it('ask nothing: no highlight, no repeat, no hours, and the hours go to the other days', () => {
    const { plan, polimi, english, model } = resting();
    const m = model();
    expect([...m.rest].sort()).toEqual(REST);
    expect([...m.days(polimi, D(1), D(31))].sort()).toEqual([D(5), D(8)]);
    expect(m.days(english, D(1), D(10)).has(D(6))).toBe(false);
    expect(m.agenda(D(6))).toEqual([]);
    expect(m.freeOn(D(6))).toBe(0);
    expect(m.minutesOn(polimi, D(5)) + m.minutesOn(polimi, D(8))).toBe(
      m.left(polimi) - m.pen(polimi).short,
    );
    expect(plan.toDo(I(D(6)))).toEqual([]);
    // what was under them is still there, and comes back
    expect(plan.painted(I(D(1))).get(polimi)!.size).toBe(4);
    plan.saveFreeDays(REST.map((d) => [I(d), null]));
    plan.redistribute();
    expect([...model().days(polimi, D(1), D(31))].sort()).toEqual([D(5), D(6), D(7), D(8)]);
    expect(plan.toDo(I(D(6)))).toHaveLength(2);
  });

  it('each stroke on them: the pen skips them, the eraser takes the rest away and nothing else', () => {
    const m = resting().model();
    const days = new Set([D(5), D(6)]);
    const pen = strokeOf(m, { days, add: true });
    expect([[...pen.marks], [...pen.rest].sort()]).toEqual([[D(5)], REST]);
    const eraser = strokeOf(m, { days, add: false });
    expect([[...eraser.marks], [...eraser.rest]]).toEqual([[D(5)], [D(7)]]);
    // the days gone by cannot rest
    const rest = strokeOf(m, { days: new Set([D(3), D(4), D(5)]), add: true, rest: 'all' });
    expect([[...rest.marks], [...rest.rest].sort()]).toEqual([[], [D(4), D(5), ...REST]]);
    expect([...strokeOf(m, { days, add: false, rest: 'all' }).rest]).toEqual([D(7)]);
  });

  it('are strips with a moon where they end, next to the flag if there is one; no moon with twelve months', () => {
    const quads = layMonths(350, 1, MARCH, 300);
    const [a] = restStrokes(quads, 1, new Set(REST), new Set());
    const [b] = restStrokes(quads, 1, new Set(REST), new Set([D(7)]));
    expect(a!.moon!.x - b!.moon!.x).toBe(17);
    expect(a!.lines.split('M').length).toBeGreaterThan(8);
    // two lines of the month, two strips
    expect(restStrokes(quads, 1, new Set([D(10), D(11)]), new Set())).toHaveLength(2);
    expect(
      restStrokes(layMonths(350, 12, MARCH - 2, 600), 12, new Set(REST), new Set())[0]!.moon,
    ).toBeNull();
    expect(restStrokes(quads, 1, new Set(), new Set())).toEqual([]);
  });
});

describe('the months one under the other', () => {
  it('one a line, all with the same height of the days, the first as high as it fits', () => {
    const r = layRoll(350, 1, MARCH, 300);
    expect(r.lines).toHaveLength(60);
    expect(new Set(r.lines.map((l) => l.quads[0]!.h))).toEqual(new Set([60]));
    // the first has its name at the top of the page, the others over them
    expect(r.lines.map((l) => l.name).slice(0, 3)).toEqual([false, true, true]);
    expect(r.lines[1]!.y).toBe(r.lines[0]!.h + 58);
    expect(r.lines.map((l) => !!l.quads[0]!.later).slice(0, 2)).toEqual([false, true]);
    expect(r.height).toBe(r.lines[59]!.y + r.lines[59]!.h);
  });

  it('the name at the top is the one of the month that got there', () => {
    const r = layRoll(350, 1, MARCH, 300);
    const april = placeOf(r, MARCH + 1);
    expect(monthAtTop(r, -200)).toBe(MARCH);
    expect(monthAtTop(r, april - 40)).toBe(MARCH);
    expect(monthAtTop(r, april)).toBe(MARCH + 1);
    // only the lines around the screen are drawn
    expect(linesNear(r, -200, 800)).toEqual([0, 2]);
    const [a, b] = linesNear(r, placeOf(r, MARCH + 20), 800);
    expect([a, b]).toEqual([19, 23]);
  });

  it('two, four and twelve go on too: a line of months each, the year only over its January', () => {
    const two = layRoll(350, 2, MARCH, 500);
    expect(two.lines.slice(0, 3).map((l) => [l.first - MARCH, l.months])).toEqual([
      [0, 1],
      [1, 1],
      [2, 1],
    ]);
    const four = layRoll(350, 4, MARCH, 500);
    expect(four.lines.slice(0, 3).map((l) => [l.first - MARCH, l.months])).toEqual([
      [0, 2],
      [2, 2],
      [4, 2],
    ]);
    expect(four.lines[2]!.quads[0]!.y).toBe(four.lines[0]!.quads[0]!.y);
    const year = MARCH - 2;
    const all = layRoll(350, 12, year, 600);
    expect(all.lines.slice(0, 5).map((l) => l.name)).toEqual([false, false, false, false, true]);
    expect(monthAtTop(all, placeOf(all, year + 6))).toBe(year);
    expect(monthAtTop(all, placeOf(all, year + 12))).toBe(year + 12);
  });

  it('starts from today, or from the month looked at if it is before', () => {
    expect(rollFrom(1, MARCH + 5, MARCH)).toBe(MARCH);
    expect(rollFrom(1, MARCH - 3, MARCH)).toBe(MARCH - 3);
    expect(rollFrom(1, MARCH + 200, MARCH)).toBe(MARCH + 200);
    // with four the month looked at is at the start of a line
    expect(rollFrom(4, MARCH + 1, MARCH)).toBe(MARCH - 1);
    expect(rollFrom(12, MARCH, MARCH)).toBe(MARCH - 2);
  });
});

describe('the hours of the highlighted days', () => {
  it('without ink a project has the time the others leave on that day', () => {
    const x = setup();
    x.mark(x.polimi, [D(4), D(5), D(9), D(10)]);
    // English every day for twenty minutes
    x.plan.saveRepeat(x.english, [20, 20, 20, 20, 20, 20, 20], null, null);
    const m = x.model();
    // Tuesday has two hours, Saturday one, Sunday nothing
    expect(m.hoursOn(x.polimi, D(5))).toBe(100);
    expect(m.hoursOn(x.polimi, D(9))).toBe(40);
    expect(m.hoursOn(x.polimi, D(10))).toBe(0);
    expect(m.repeatShares().map((s) => s.pen.name)).toEqual(['English']);
  });

  it('two projects highlighted on the same day share its free time', () => {
    const x = setup();
    x.mark(x.reti, [D(5), D(6)]);
    x.mark(x.basi, [D(5)]);
    const m = x.model();
    expect([m.hoursOn(x.reti, D(5)), m.hoursOn(x.basi, D(5))]).toEqual([60, 60]);
    // the one they are in has it all
    expect(m.hoursOn(x.polimi, D(5))).toBe(120);
    expect(m.hoursOn(x.reti, D(6))).toBe(120);
    // a third one, outside Polimi: half to it and half to Polimi, that shares its own
    x.mark(x.english, [D(5)]);
    const n = x.model();
    expect([x.polimi, x.english, x.reti, x.basi].map((id) => n.hoursOn(id, D(5)))).toEqual([
      60, 60, 30, 30,
    ]);
  });

  it('the highlighted days fill the pens of the parts with all their time, whatever hours were given by hand', () => {
    const x = setup();
    x.mark(x.reti, [D(5), D(6)]);
    x.mark(x.basi, [D(6), D(7), D(8)]);
    x.plan.ink([{ id: x.polimi, minutes: 360 }]);
    x.plan.redistribute();
    const m = x.model();
    const pen = (id: string) => m.inPen(id);
    expect(pen(x.polimi)).toBe(m.daysToCome(x.polimi).reduce((n, d) => n + m.freeOn(d), 0));
    expect(pen(x.reti)).toBeGreaterThan(0);
    expect(pen(x.reti) + pen(x.basi)).toBeCloseTo(pen(x.polimi), 5);
    expect(m.toGive(x.polimi)).toBeCloseTo(0, 5);
    // the pen says what its days say
    const days = m.daysToCome(x.reti).reduce((n, d) => n + m.hoursOn(x.reti, d), 0);
    expect(pen(x.reti)).toBeCloseTo(days, 5);
  });

  it('a main project without ink takes the free time of its days, and the bottle has less', () => {
    const x = setup();
    const before = x.model().spare();
    x.mark(x.english, [D(5), D(6)]);
    const m = x.model();
    expect(m.inPen(x.english)).toBe(240);
    expect(m.spare()).toBe(before - 240);
    // hours by hand do not change it: its days say how much it has
    x.plan.ink([{ id: x.english, minutes: 60 }]);
    x.plan.redistribute();
    expect(x.model().inPen(x.english)).toBe(240);
  });

  it('doing more than planned today never makes it «too many»', () => {
    const did = (x: ReturnType<typeof setup>, id: string, minutes: number) =>
      x.db.run(
        `INSERT INTO pomodoro_sessions (uuid, project_uuid, mode, status, start_time, end_time, duration_seconds)
         VALUES (?, ?, 0, 'completato', '2030-03-04 08:00:00', '2030-03-04 09:00:00', ?)`,
        [`${id}-${minutes}`, id, minutes * 60],
      );
    const day = () => {
      const x = setup();
      const podcast = x.projects.create({ name: 'Podcast', parent: x.english, position: 'last' })!;
      const words = x.projects.create({ name: 'Words', parent: x.english, position: 'last' })!;
      for (const id of [podcast, words]) x.plan.saveRepeat(id, Array(7).fill(20), null, null);
      x.mark(x.reti, [D(4), D(5)]);
      x.plan.saveTimes({ ...x.plan.settings().times, until: '2030-03-05' });
      return { ...x, podcast, words };
    };
    // two hours a day: 40m repeat, the rest is of Reti
    let x = day();
    expect([x.model().inPen(x.reti), x.model().spare()]).toEqual([160, 0]);
    // 9 minutes more of what repeats: Reti has less left, and nothing is too much
    did(x, x.podcast, 29);
    expect([x.model().inPen(x.reti), x.model().spare()]).toEqual([151, 0]);
    // 9 minutes more of Reti
    x = day();
    did(x, x.reti, 89);
    expect([x.model().inPen(x.reti), x.model().spare()]).toEqual([80, 0]);
    // something that was not planned
    x = day();
    did(x, x.english, 30);
    expect([x.model().inPen(x.reti), x.model().spare()]).toEqual([130, 0]);
    // two who share the day, and one took from the other
    x = day();
    const other = x.projects.create({ name: 'Altro', position: 'last' })!;
    x.mark(other, [D(4)]);
    did(x, x.reti, 60);
    expect([x.model().inPen(x.reti), x.model().inPen(other), x.model().spare()]).toEqual([
      80, 20, 0,
    ]);
    // inside a project the same: 7 minutes of a part, or of the project itself, are taken from what is left to its parts
    for (const [who, minutes, left] of [
      ['reti', 7, [153, 73, 80]],
      ['polimi', 45, [115, 57.5, 57.5]],
      ['reti', 170, [0, 0, 0]],
    ] as const) {
      const y = setup();
      y.mark(y.reti, [D(4)]);
      y.mark(y.basi, [D(4)]);
      y.plan.saveTimes({ ...y.plan.settings().times, a: Array(7).fill(160), until: '2030-03-04' });
      did(y, y[who], minutes);
      const m = y.model();
      expect([m.toGive(y.polimi), m.spare()]).toEqual([0, 0]);
      expect([y.polimi, y.reti, y.basi].map((id) => m.fromDays(id))).toEqual(left);
    }
  });

  it('counts only the days to come that are not of rest', () => {
    const x = setup();
    x.mark(x.polimi, [D(1), D(4), D(5)]);
    expect(x.model().daysToCome(x.polimi)).toEqual([D(4), D(5)]);
  });

  it('draws each day as tall as its hours, and leaves the numbers of the others', () => {
    const x = setup();
    x.mark(x.polimi, [D(5), D(9)]);
    const m = x.model();
    const quads = layMonths(350, 1, MARCH, 300);
    const layers = drawLayers(
      m,
      quads,
      x.polimi,
      (id) => m.highlighted(id),
      { dark: true, bg: '#000000' },
      true,
      true,
    );
    expect(layers.strokes).toEqual([]);
    const steps = hourSteps(
      quads,
      layers.mine!,
      (d) => m.hoursOn(x.polimi, d),
      new Map([[D(9), 1]]),
    );
    expect(steps.map((s) => [s.n, s.minutes])).toEqual([
      [5, 120],
      [9, 60],
    ]);
    // the one under a flag stays as tall as a stroke
    expect(steps[1]!.h).toBe(strokeHeight(quads[0]!));
    // they stand on the same line as the strokes
    const of = (s: (typeof steps)[number]) => s.y + s.h - strokeHeight(quads[0]!) - 1;
    expect(of(steps[0]!)).toBeCloseTo(of(steps[1]!), 5);
  });
});

describe('the parts of a project on the calendar', () => {
  it('each day has the colour of the part that is used the most, a shared day has two', () => {
    const x = setup();
    x.mark(x.reti, [D(5), D(6)]);
    x.mark(x.basi, [D(6), D(7)]);
    x.mark(x.polimi, [D(8)]);
    const m = x.model();
    const days = (id: string) => m.highlighted(id);
    expect(partsOf(m, x.polimi, D(5), 4, days)).toEqual([
      { from: 0, id: x.reti },
      { from: 1.5, id: x.basi },
      { from: 3, id: x.polimi },
    ]);
    // English has no parts: it is itself
    x.mark(x.english, [D(5)]);
    const n = x.model();
    expect(partsOf(n, x.english, D(5), 1, (id) => n.highlighted(id))).toEqual([
      { from: 0, id: x.english },
    ]);
  });

  it('the corner is turned with the colour of the project', () => {
    const parts = [
      { x: 0, color: '#111111' },
      { x: 70, color: '#222222' },
    ];
    const plain = partStroke(100, 36, 3, { x: 0, y: 0 }, parts, null);
    expect(plain.map((s) => s.color)).toEqual(['#111111', '#222222']);
    expect(plain[0]!.d).toBe(strokePath(100, 36, 3));
    const turned = partStroke(100, 36, 3, { x: 0, y: 0 }, parts, '#0A84FF');
    expect(turned.at(-1)!.color).toBe('#0A84FF');
    expect(turned.filter((s) => s.line)).toHaveLength(2);
    expect(turned[0]!.d).not.toBe(plain[0]!.d);
  });
});

describe('the other way of resting: only what repeats', () => {
  const setLight = () => {
    const x = setup();
    x.plan.saveRepeat(x.english, [20, 20, 20, 20, 20, 20, 20], null, null);
    x.mark(x.polimi, [D(5), D(6)]);
    x.plan.saveLight([['2030-03-05', true]]);
    x.plan.redistribute();
    return x;
  };

  it('that day has nothing that repeats, and its time goes to the others', () => {
    const x = setLight();
    const m = x.model();
    expect([m.repeatsOn(x.english, D(5)), m.repeatsOn(x.english, D(6))]).toEqual([false, true]);
    expect([m.hoursOn(x.polimi, D(5)), m.hoursOn(x.polimi, D(6))]).toEqual([120, 100]);
    expect(m.partDone(m.pen(x.english), D(5))).toBeNull();
    expect(m.data.plan.get('2030-03-05')?.has(x.english) ?? false).toBe(false);
    // nothing to do for it, and the other days are as before
    expect(x.plan.toDo('2030-03-05').map((r) => r.project)).not.toContain(x.english);
    expect(x.plan.toDo('2030-03-06').map((r) => r.project)).toContain(x.english);
  });

  it('a small moon is there in place of the lines', () => {
    const x = setLight();
    const m = x.model();
    const q = layMonths(350, 1, MARCH, 300)[0]!;
    const marks = repeatMarks(m, q, 1, null, new Set(), true);
    const moons = lightMoons(m, q, 1, m.light, m.rest, new Set([D(5)]), marks);
    expect(moons).toHaveLength(1);
    // no line in the column and in the row of the moon
    const near = marks.filter(
      (l) => Math.abs(l.x - moons[0]!.x) < 20 && Math.abs(l.y - moons[0]!.y) < 12,
    );
    expect(near).toEqual([]);
    // on a day of complete rest the big moon is enough
    expect(lightMoons(m, q, 1, m.light, new Set([D(5)]), new Set(), marks)).toEqual([]);
  });

  it('a day rests in one way only', () => {
    const x = setLight();
    const m = x.model();
    const full = strokeOf(m, { days: new Set([D(5)]), add: true, rest: 'all' });
    expect([full.rest.has(D(5)), full.light.has(D(5))]).toEqual([true, false]);
    const back = strokeOf(m, { days: new Set([D(5)]), add: false, rest: 'repeats' });
    expect([back.rest.size, back.light.size]).toEqual([0, 0]);
    // the eraser of everybody takes the moon away too, the one of a project does not
    const wipe = { days: new Set([D(5)]), add: false };
    expect(strokeOf(m, wipe).light.size).toBe(0);
    expect(strokeOf(m, wipe, x.polimi).light.size).toBe(1);
  });
});

describe('what comes next', () => {
  it('the parts in order, each with its days, its hours and what is done', () => {
    const x = setup();
    x.mark(x.basi, [D(12), D(13)]);
    x.mark(x.reti, [D(2), D(4), D(5), D(6)]);
    // more than a week later it is another step
    x.mark(x.reti, [D(25)]);
    const m = x.model();
    expect(m.nextSteps().map((s) => [s.id, s.from, s.to, s.days, s.left])).toEqual([
      [x.reti, D(4), D(6), 3, 360],
      [x.basi, D(12), D(13), 2, 240],
      [x.reti, D(25), D(25), 1, 120],
    ]);
    // inside a project only its own
    x.mark(x.english, [D(7)]);
    expect(x.model().nextSteps()).toHaveLength(4);
    expect(x.model(x.polimi).nextSteps()).toHaveLength(3);
    // how much of it is before a date, for the part and for who contains it
    const steps = m.nextSteps();
    expect(m.plannedBefore(x.basi, D(13), steps)).toBe(120);
    expect(m.plannedBefore(x.polimi, D(13), steps)).toBe(480);
    expect(m.plannedBefore(x.english, D(13), steps)).toBe(0);
  });

  it('who has ink and no days is said apart, once', () => {
    const x = setup();
    x.plan.ink([
      { id: x.polimi, minutes: 600 },
      { id: x.reti, minutes: 300 },
      { id: x.english, minutes: 300 },
    ]);
    expect(
      x
        .model()
        .withoutDays()
        .map((p) => p.name),
    ).toEqual(['Polimi', 'English']);
    x.mark(x.basi, [D(12)]);
    expect(
      x
        .model()
        .withoutDays()
        .map((p) => p.name),
    ).toEqual(['Reti', 'English']);
  });
});

describe('the days of the pen taken', () => {
  it('have the colours of the parts furthest inside, and in the corner the part they are in', () => {
    const x = setup();
    x.mark(x.reti, [D(5), D(6)]);
    x.mark(x.basi, [D(7), D(8)]);
    x.mark(x.polimi, [D(10)]);
    const m = x.model();
    const quads = layMonths(350, 1, MARCH, 300);
    const days = (id: string) => m.highlighted(id);
    const draw = (id: string) =>
      drawLayers(m, quads, id, days, { dark: true, bg: '#000000' }).strokes;
    const color = (id: string) => m.pen(id).color;
    const list = draw(x.polimi).filter((s) => s.line === undefined);
    // two parts: two strokes, each with its corner; there is nothing between them and the pen, so it has the colour of the pen
    expect(list.map((s) => s.color)).toEqual([
      strokeColor(color(x.reti)),
      color(x.polimi),
      strokeColor(color(x.basi)),
      color(x.polimi),
      strokeColor(color(x.polimi)),
    ]);
    // a part without parts is one plain stroke
    expect(draw(x.reti).filter((s) => s.color === strokeColor(color(x.reti)))).toHaveLength(1);
  });
});

describe('the time of a day', () => {
  const see = (m: CalModel, d: number) => {
    const { total, parts } = m.dayTime(d, (id) => m.highlighted(id));
    return [total, parts.map((p) => [p.id, p.minutes])];
  };
  it('is of the parts highlighted, of what repeats, and free', () => {
    const x = setup();
    x.plan.saveRepeat(x.english, [30, 30, 30, 30, 30, 30, 30], null, null);
    x.mark(x.reti, [D(5)]);
    x.plan.redistribute();
    const m = x.model();
    // once each: not for who is above too
    expect(see(m, D(5))).toEqual([
      120,
      [
        [x.reti, 90],
        [x.english, 30],
      ],
    ]);
    expect(see(m, D(6))).toEqual([
      120,
      [
        [null, 90],
        [x.english, 30],
      ],
    ]);
    // Sunday there is no time
    expect(m.dayTime(D(10), (id) => m.highlighted(id)).total).toBe(0);
  });
  it('what a project has not given to its parts is free', () => {
    const x = setup();
    x.mark(x.reti, [D(5)]);
    const id = x.reti;
    x.plan.saveTimes({ ...x.model().times, s: { [id]: { [I(D(5))]: 750 } } });
    expect(see(x.model(), D(5))).toEqual([
      120,
      [
        [id, 90],
        [null, 30],
      ],
    ]);
  });
  it('the hours of a project are seen on the part that has the day, and change there', () => {
    const x = setup();
    x.mark(x.reti, [D(5), D(6)]);
    x.mark(x.basi, [D(6)]);
    x.plan.ink([{ id: x.polimi, minutes: 240 }]);
    x.plan.redistribute();
    let m = x.model();
    // not of who is above
    expect(m.agenda(D(5))).toEqual([{ id: x.reti, minutes: 120 }]);
    expect(m.agenda(D(6)).map((a) => a.minutes)).toEqual([60, 60]);
    // the day is full; the other one gives the minutes
    expect(m.sharesFor(x.reti, D(5), 125)).toBeNull();
    x.plan.saveTimes({ ...m.times, s: m.sharesFor(x.reti, D(6), 90)! });
    m = x.model();
    expect(m.agenda(D(6))).toEqual([
      { id: x.reti, minutes: 90 },
      { id: x.basi, minutes: 30 },
    ]);
    // less: what is left is of nobody
    x.plan.saveTimes({ ...m.times, s: m.sharesFor(x.reti, D(5), 45)! });
    m = x.model();
    expect(m.agenda(D(5))).toEqual([{ id: x.reti, minutes: 45 }]);
    expect(m.hoursOn(x.reti, D(6))).toBeCloseTo(90);
  });
  it('the main projects share the free time of a day', () => {
    const x = setup();
    x.mark(x.english, [D(5)]);
    let m = x.model();
    x.plan.saveTimes({ ...m.times, s: m.sharesFor(x.english, D(5), 30)! });
    m = x.model();
    expect(m.agenda(D(5))).toEqual([{ id: x.english, minutes: 30 }]);
  });
  it('what repeats has its own colour, however far inside it is', () => {
    const x = setup();
    const deep = x.projects.create({ name: 'Deep', parent: x.reti, position: 'last' })!;
    const again = x.projects.create({ name: 'Again', parent: deep, position: 'last' })!;
    x.plan.saveRepeat(again, [20, 20, 20, 20, 20, 20, 20], null, null);
    const m = x.model();
    expect(m.pen(again).own).toBe(m.pen(x.polimi).own);
    expect(m.pen(again).color).toBe(m.pen(again).own);
    // and a pen inside a pen is not turned twice
    expect(m.pen(x.reti).color).toBe(turnHue(m.pen(x.reti).own, -24));
    expect(m.pen(deep).color).toBe(turnHue(m.pen(deep).own, 26));
  });
});

describe('the dates of a week', () => {
  const event = (title: string, from: number, to: number, high: boolean, project: string | null) =>
    ({ id: title, title, from: I(D(from)), to: I(D(to)), high, project }) as unknown as CalEvent;
  it('one that has already started is on the first day, the others on theirs; the most important first', () => {
    const { model, projects, reti } = setup();
    projects.update(reti, { due_date: I(D(13)), target_date: I(D(18)) });
    const m = model();
    m.data.events.push(
      event('Trip', 9, 12, false, null),
      event('Lab', 13, 13, false, null),
      event('Exam', 17, 17, true, reti),
      event('After', 18, 18, true, null),
      event('Before', 9, 10, true, null),
    );
    const week = weekFlags(m.datesIn(D(11), D(17)), D(11));
    expect(week.map((l) => l.map((x) => x.title))).toEqual([
      ['Trip'],
      [],
      ['Reti', 'Lab'],
      [],
      [],
      [],
      ['Exam'],
    ]);
  });
});
