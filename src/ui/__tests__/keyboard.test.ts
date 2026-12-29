import { scrollFor } from '../keyboard';

const page = { top: 100, tall: 700, start: 100 };

test('a field over the keyboard does not move the page', () => {
  expect(scrollFor({ y: 200, h: 48 }, page, 500)).toBeNull();
  expect(scrollFor({ y: 430, h: 48 }, page, 500)).toBeNull();
});

test('a field under it goes just above, from where the page already is', () => {
  expect(scrollFor({ y: 500, h: 48 }, page, 500)).toBe(66);
  expect(scrollFor({ y: 500, h: 48 }, { ...page, start: -200 }, 500)).toBe(366);
});

test('a page that ends before the keyboard is what counts', () => {
  expect(scrollFor({ y: 380, h: 48 }, { ...page, tall: 300 }, 500)).toBe(46);
});

test('of a long text the beginning stays in sight', () => {
  expect(scrollFor({ y: 160, h: 900 }, page, 500)).toBe(52);
});
