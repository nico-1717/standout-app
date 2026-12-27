import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';

import {
  cleanPomodoroSettings,
  DEFAULT_PREFS,
  lengthsFor,
  PomodoroSettingsStore,
  type PomodoroSettings,
} from '../settings';

const store = () => {
  const db = memoryDb();
  migrate(db);
  return new PomodoroSettingsStore(db);
};

test('what does not make sense goes back to the default', () => {
  const s = cleanPomodoroSettings({
    last_display_style: 'tempo',
    prefs: {
      goal: -5,
      remind: '25:99',
      nEnd: false,
      len: { a: [30, 5], b: [0, 5] },
      hideF: [25, 25, 'x'],
    },
  });
  expect(s.last_display_style).toBe('tempo');
  expect(s.prefs).toEqual({ ...DEFAULT_PREFS, nEnd: false, len: { a: [30, 5] }, hideF: [25] });
  expect(lengthsFor(s, 'a')).toEqual([30, 5]);
  expect(lengthsFor(s, 'b')).toEqual([25, 5]);
});

test('a website that cannot keep the goal yet does not reset the one chosen here', async () => {
  const st = store();
  st.update({ prefs: { ...DEFAULT_PREFS, goal: 60 } });
  const { prefs, ...old } = st.read();
  expect(prefs.goal).toBe(60);
  const api = {
    patchPomodoroSettings: async () => old as PomodoroSettings,
    getPomodoroSettings: async () => old as PomodoroSettings,
  };
  await st.sync(api);
  await st.sync(api);
  expect(st.read().prefs.goal).toBe(60);
  expect(st.hasPending()).toBe(false);
});

test('changed on the website, it arrives here', async () => {
  const st = store();
  const server = { ...st.read(), prefs: { ...DEFAULT_PREFS, goal: 180 } };
  await st.sync({
    patchPomodoroSettings: async () => server,
    getPomodoroSettings: async () => server,
  });
  expect(st.read().prefs.goal).toBe(180);
});
