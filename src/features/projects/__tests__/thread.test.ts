import { branchEnds, threadOf } from '../thread';

// 0 ─ 1 ─ 2
//   └ 1
// 0
const depths = [0, 1, 2, 1, 0];

test('without «Add to…» the thread stops at the last child', () => {
  const t = threadOf(depths, false);
  expect(t[0]).toEqual([]);
  expect(t[1]).toEqual([{ level: 0, father: 0, through: true }]);
  // the grandchild: the line of the grandfather passes by, its own father's line ends here
  expect(t[2]).toEqual([
    { level: 0, father: 0, through: true },
    { level: 1, father: 1, through: false },
  ]);
  expect(t[3]).toEqual([{ level: 0, father: 0, through: false }]);
  expect(t[4]).toEqual([]);
});

test('with «Add to…» at the end of every branch the thread goes on until there', () => {
  const t = threadOf(depths, true);
  expect(t.flat().every((l) => l.through)).toBe(true);
  expect(t[2]).toHaveLength(2);
});

test('where the thin lines between two branches are', () => {
  expect([...branchEnds(depths)]).toEqual([3, 4]);
  expect([...branchEnds([])]).toEqual([]);
});
