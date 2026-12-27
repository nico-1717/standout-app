import {
  contrast,
  exact,
  hour,
  minutesTo,
  nextGoal,
  short,
  shortMinutes,
  tints,
  todayLine,
  turn,
  untilTimes,
} from '../pageLogic';

const at = (h: number, m = 0) => new Date(2026, 11, 27, h, m).getTime();

test('small texts can be read on the page of any colour', () => {
  for (const c of [
    '#FF9500',
    '#0A84FF',
    '#34C759',
    '#FFFDE0',
    '#FFFFFF',
    '#000000',
    '#FFCC00',
    null,
    'red',
  ]) {
    const t = tints(c);
    expect(contrast(t.soft, t.a)).toBeGreaterThanOrEqual(3.99);
    expect(contrast('#ffffff', t.ink)).toBeGreaterThan(7);
  }
});

test('lengths in short', () => {
  expect([40, 1500, 5700, 7200].map(short)).toEqual(['40s', '25m', '1h 35m', '2h']);
  expect([0, 59, 119].map(shortMinutes)).toEqual(['0m', '0m', '1m']);
  expect([396, 360, 4000].map(exact)).toEqual(['6m 36s', '6m', '1h 6m']);
});

test('«until»: round times, never less than ten minutes away', () => {
  expect(untilTimes(at(14, 53)).map((x) => [hour(x.ms), x.min])).toEqual([
    ['15:15', 22],
    ['15:30', 37],
    ['15:45', 52],
    ['16:15', 82],
  ]);
  expect(untilTimes(at(14, 50))[0]!.min).toBe(10);
  expect(minutesTo(at(14), at(15))).toBe(1);
});

test('today’s line: from 8 to 22, wider when needed', () => {
  const l = todayLine([{ ms: at(15), secs: 3600, color: '#f00' }], at(15));
  expect(l.now).toBeCloseTo(50);
  expect(l.blocks[0]!.x).toBeCloseTo(50);
  expect(l.blocks[0]!.w).toBeCloseTo(100 / 14);
  const early = todayLine([{ ms: at(6), secs: 3600, color: '#f00' }], at(15));
  expect(early.blocks[0]!.x).toBe(0);
});

test('the ring: past the top it is another hour, back from the start it stops at one minute', () => {
  expect(turn(59, 354, 6)).toBe(61);
  expect(turn(61, 6, 354)).toBe(59);
  expect(turn(3, 18, 300)).toBe(1);
});

test('the goal goes by half hours', () => {
  expect([
    nextGoal(120, 1),
    nextGoal(100, 1),
    nextGoal(100, -1),
    nextGoal(0, -1),
    nextGoal(720, 1),
  ]).toEqual([150, 120, 90, 0, 720]);
});
