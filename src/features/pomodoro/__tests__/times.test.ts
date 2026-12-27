import { justDone, moveEnd, moveStart, setLength, shortTime, spanOf } from '../times';

const d = { day: '2030-01-05', from: '14:00', to: '14:50', project: null };

test('the times move like in a calendar', () => {
  expect(moveStart(d, '16:30')).toMatchObject({ from: '16:30', to: '17:20' });
  expect(moveStart(d, '23:40')).toMatchObject({ from: '23:40', to: '00:30' });
  expect(moveEnd(d, '15:20')).toMatchObject({ from: '14:00', to: '15:20' });
  expect(setLength(d, '00:25')).toMatchObject({ from: '14:00', to: '14:25' });
  expect(setLength(d, '00:00')).toBe(d);
});

test('an end before the start moves the session, unless it is a night one', () => {
  expect(moveEnd(d, '13:00')).toMatchObject({ from: '12:10', to: '13:00' });
  const night = { ...d, from: '23:30', to: '23:55' };
  expect(spanOf(moveEnd(night, '00:20'))).toBe(50);
  expect(moveEnd(d, '14:00')).toBe(d);
});

test('a new session is the 25 minutes just gone, also after midnight', () => {
  expect(justDone(new Date(2030, 0, 5, 12, 18, 40), 'p')).toEqual({
    day: '2030-01-05',
    from: '11:53',
    to: '12:18',
    project: 'p',
  });
  expect(justDone(new Date(2030, 0, 5, 0, 10), null)).toMatchObject({
    day: '2030-01-04',
    from: '23:45',
    to: '00:10',
  });
});

test('shortTime', () => {
  expect([0, 59, 1500, 3600, 4500].map(shortTime)).toEqual(['0m', '0m', '25m', '1h 0m', '1h 15m']);
});
