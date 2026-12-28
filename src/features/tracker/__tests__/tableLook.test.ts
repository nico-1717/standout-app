import { evaluate } from '../formula';
import { showCell, stretch, tableLook } from '../tableLook';

const look = (cells: Record<string, string>, cols: number, rows: number) =>
  tableLook(cells, evaluate(cells), cols, rows);

test('a first row of words is a heading; the total only where something adds up', () => {
  const l = look({ A1: 'Exam', B1: 'Mark', A2: 'Physics', B2: '28', A3: 'Maths', B3: '30' }, 2, 4);
  expect(l).toMatchObject({ head: true, last: 2, closed: false, sums: [false, true] });
});

test('a first row with a number is not a heading, and one row alone neither', () => {
  expect(look({ A1: 'x', B1: '3', A2: 'y', B2: '4' }, 2, 2).head).toBe(false);
  expect(look({ A1: 'x' }, 2, 1).head).toBe(false);
  expect(look({ A1: 'x' }, 2, 3).head).toBe(false);
});

test('a table that ends with a formula is closed: that is its last bold row', () => {
  const l = look(
    { A1: 'a', B1: 'n', A2: 'x', B2: '2', A3: 'y', B3: '4', A4: 'Average', B4: '=AVG(B2:B3)' },
    2,
    6,
  );
  expect(l).toMatchObject({ closed: true, last: 3 });
});

test('1, 2, 3… in the first column are the numbers of the rows, not something to add up', () => {
  expect(look({ A1: 'Day', B1: 'Done', A2: '1', B2: '5', A3: '2', B3: '6' }, 2, 3).sums).toEqual([
    false,
    true,
  ]);
  expect(look({ A1: '1', A2: '2', A3: '3' }, 1, 3).sums).toEqual([false]);
  expect(look({ A1: '2', A2: '3' }, 1, 3).sums).toEqual([true]);
});

test('two decimals, and columns as wide as they need, stretched to fill the page', () => {
  expect(showCell(24.6667)).toBe('24.67');
  expect(showCell(0.125)).toBe('0.125');
  const l = look({ A1: 'A long name of a subject', B1: '1' }, 2, 1);
  expect(l.widths).toEqual([224, 62]);
  expect(stretch([100, 50], 300)).toEqual([200, 100]);
  expect(stretch([200, 200], 300)).toEqual([200, 200]);
});
