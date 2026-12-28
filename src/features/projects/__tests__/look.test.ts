import { fitName, hm, hoursLine, mix, nameColor, soften, tint, wave, weeksLine } from '../look';

const LINE =
  'M0 80C17.7 80 17.7 71.8 35.5 71.8C53.2 71.8 53.2 31 70.9 31C88.6 31 88.6 4 106.4 4C124.1 4 124.1 42.4 141.8 42.4C159.5 42.4 159.5 71.8 177.3 71.8C195 71.8 195 61.2 212.7 61.2C230.5 61.2 230.5 52.2 248.2 52.2C265.9 52.2 265.9 57.9 283.6 57.9C301.4 57.9 301.4 71 319.1 71C336.8 71 336.8 72.6 354.5 72.6C372.3 72.6 372.3 66.1 390 66.1';

/** The values come from the website's public/projects/colori.js: whoever changes one changes the other. */
describe('the colours of a project, as on the website', () => {
  test.each([
    ['#0A84FF', '#086cd1', '#02182e', '#cee6ff', '#053f79', '#3b9dff', '#086fd6'],
    ['#FFD60A', '#8f7806', '#1f1a01', '#fff7ce', '#534603', '#ffde3b', '#806b05'],
    ['#F3ECC8', '#7e7b68', '#1b1b17', '#fdfbf4', '#49473c', '#f5f0d3', '#7a7664'],
    ['#8E8E93', '#707074', '#181819', '#e8e8e9', '#414143', '#a5a5a9', '#77777b'],
    ['#AF52DE', '#9847c1', '#21102a', '#efdcf8', '#582970', '#bf75e5', '#9345ba'],
  ])('%s', (c, full, dark, light, ink, onDark, onLight) => {
    expect(tint(c)).toEqual({ full, dark, light, ink });
    expect(nameColor(c, true)).toBe(onDark);
    expect(nameColor(c, false)).toBe(onLight);
  });

  test('a mix, and a colour that is not one', () => {
    expect(mix('#0A84FF', '#000000', 0.5)).toBe('#054280');
    expect(tint('')).toEqual(tint('#8E8E93'));
  });
});

describe('the wave', () => {
  const weeks = [0, 0, 10, 40, 3, 0, 7, 9, 9, 0, 2, 5];
  test('the same line and the same point as on the website', () => {
    const w = wave(weeksLine(weeks), 390, 104, 20, 0.4);
    expect(w.y).toBeCloseTo(52.76, 2);
    expect(w.line).toBe(LINE);
    expect(w.area.startsWith(`${w.line}L390 104`)).toBe(true);
  });
  test('soft weeks; no time = a flat line at the bottom', () => {
    expect(soften([4, 0, 0])).toEqual([3, 1, 0]);
    const flat = wave(weeksLine(new Array<number>(12).fill(0)), 100, 36, 0, 0);
    expect(flat.y).toBe(32);
  });
  test('the hours of the sub-projects: every one in the middle of its piece, as high as its time', () => {
    // 1 anno, TOL, 2 anno, 3 anno
    const line = hoursLine([1602, 46, 818, 3.5]);
    expect(line.map(([x]) => x)).toEqual([0, 0.125, 0.375, 0.625, 0.875, 1]);
    expect(line[0]![1]).toBeCloseTo(0.6);
    // the same line and point as on the website
    const w = wave(line, 393, 146, 46, 0.5);
    expect(w.y).toBeCloseTo(71.191, 3);
    expect(w.line).toBe(
      'M0 40.8C24.6 40.8 24.6 4 49.1 4C98.3 4 98.3 93.4 147.4 93.4C196.5 93.4 196.5 49 245.6 49C294.8 49 294.8 95.8 343.9 95.8C368.4 95.8 368.4 95.9 393 95.9',
    );
    const top = (h: number) => 100 - 4 - h * 92;
    expect(wave(line, 400, 146, 46, 0.125).y).toBeCloseTo(top(1));
    expect(wave(line, 400, 146, 46, 0.375).y).toBeCloseTo(top(46 / 1602));
    expect(wave(line, 400, 146, 46, 0.625).y).toBeCloseTo(top(818 / 1602));
    // two of four done: the point is where the second piece ends, half way between its neighbours
    expect(wave(line, 400, 146, 46, 0.5).y).toBeCloseTo((top(46 / 1602) + top(818 / 1602)) / 2);
    expect(wave(line, 400, 146, 46, 1).y).toBeCloseTo(top((3.5 / 1602) * 0.6));
    expect(wave(hoursLine([0, 0]), 400, 146, 46, 0.5).y).toBe(96);
  });
});

test('a long name gets smaller until it fits, then goes on two lines', () => {
  expect(fitName(200, 300)).toEqual({ size: 54, long: false });
  expect(fitName(400, 300)).toEqual({ size: 40, long: false });
  expect(fitName(900, 300)).toEqual({ size: 34, long: true });
});

test('the time as on the website', () => {
  expect([hm(0), hm(30), hm(600), hm(7200), hm(8886240)]).toEqual([
    '0m',
    '<1m',
    '10m',
    '2h',
    '2468h 24m',
  ]);
});
