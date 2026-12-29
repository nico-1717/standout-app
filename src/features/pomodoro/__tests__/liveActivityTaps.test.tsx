import { act, renderHook } from '@testing-library/react-native';
import type { addUserInteractionListener } from 'expo-widgets';
import { Platform } from 'react-native';

import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';
import { ProjectsRepo } from '@/features/projects/repo';

import { PomodoroRepo } from '../repo';
import { DEFAULT_POMODORO_SETTINGS } from '../settings';
import { usePomodoroControls } from '../usePomodoroControls';

type Tap = Parameters<Parameters<typeof addUserInteractionListener>[0]>[0];

let tap: (e: Tap) => void = () => {};
jest.mock('expo-widgets', () => ({
  createWidget: () => ({
    updateSnapshot: jest.fn(),
    updateTimeline: jest.fn(),
    reload: jest.fn(),
    getTimeline: jest.fn(async () => []),
  }),
  createLiveActivity: () => ({ start: jest.fn(), getInstances: () => [] }),
  addUserInteractionListener: (listener: (e: Tap) => void) => {
    tap = listener;
    return { remove: jest.fn() };
  },
}));

/** What iOS sends for a button of the Live Activity: `source` is the id of the activity, never its name. */
const fromActivity = (target: string): Tap => ({
  source: '6F1C2B9A-4D1E-4E7B-9C55-2A0E8F3D7B11',
  target,
  timestamp: Date.now(),
  type: 'ExpoWidgetsUserInteraction',
});

it('pause, play and stop on the Live Activity really move the Pomodoro', async () => {
  const os = Platform.OS;
  Platform.OS = 'ios';
  const db = memoryDb();
  migrate(db);
  const data = { db, pomodoro: new PomodoroRepo(db, 7), projects: new ProjectsRepo(db) };
  const id = data.pomodoro.start({ mode: 0, plannedMin: 25, projectUuid: null })!;
  const o = {
    data,
    version: 0,
    settings: DEFAULT_POMODORO_SETTINGS,
    lang: 'en',
    update: () => {},
    changed: () => {},
  };
  const hook = await renderHook(() => usePomodoroControls(o));

  await act(async () => tap(fromActivity(`pause:${id}`)));
  expect(data.pomodoro.active()?.status).toBe('pausa');
  await act(async () => tap(fromActivity(`resume:${id}`)));
  expect(data.pomodoro.active()?.status).not.toBe('pausa');
  await act(async () => tap(fromActivity(`stop:${id}`)));
  expect(data.pomodoro.active()).toBeNull();

  await hook.unmount();
  Platform.OS = os;
});
