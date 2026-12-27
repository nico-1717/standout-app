import * as Notifications from 'expo-notifications';

import { drainTaps, listenForTaps, syncNotes, takeResponse, tapOf } from '../alarm';
import { keyOf, noteButtons, type PomodoroNote } from '../notes';

type Req = { identifier: string; content: Record<string, unknown> };
const mockPhone = { pending: new Map<string, Req>(), shown: new Map<string, Req>(), granted: true };
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'DEFAULT',
  AndroidImportance: { HIGH: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
  addNotificationResponseReceivedListener: jest.fn(),
  setNotificationCategoryAsync: jest.fn(async () => null),
  getPermissionsAsync: jest.fn(async () => ({ granted: mockPhone.granted })),
  getPresentedNotificationsAsync: jest.fn(async () =>
    [...mockPhone.shown.values()].map((request) => ({ request })),
  ),
  dismissNotificationAsync: jest.fn(async (id: string) => void mockPhone.shown.delete(id)),
  getAllScheduledNotificationsAsync: jest.fn(async () => [...mockPhone.pending.values()]),
  cancelScheduledNotificationAsync: jest.fn(
    async (id: string) => void mockPhone.pending.delete(id),
  ),
  scheduleNotificationAsync: jest.fn(async (r: Req) => void mockPhone.pending.set(r.identifier, r)),
}));

const buttons = noteButtons({ focus: 25, pause: 5 }, (k) => k);
const note = (over: Partial<PomodoroNote> = {}): PomodoroNote => ({
  id: 'pomodoro-end',
  kind: 'end',
  at: Date.now() + 60_000,
  title: 'a',
  body: 'b',
  about: 's1',
  ...over,
});
const sync = (l: PomodoroNote[]) => syncNotes(l, buttons, 'Timer');

beforeEach(() => {
  mockPhone.pending.clear();
  mockPhone.shown.clear();
  mockPhone.granted = true;
  jest.clearAllMocks();
});

test('schedules what is missing, leaves what is right, cancels what is over', async () => {
  const end = note();
  await sync([end, note({ id: 'pomodoro-still-5', kind: 'still', at: end.at + 300_000 })]);
  expect([...mockPhone.pending.keys()]).toEqual(['pomodoro-end', 'pomodoro-still-5']);
  expect(mockPhone.pending.get('pomodoro-end')!.content).toMatchObject({
    categoryIdentifier: 'pomodoro_end',
    data: { about: 's1', key: keyOf(end) },
  });
  jest.clearAllMocks();
  await sync([end]);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  expect([...mockPhone.pending.keys()]).toEqual(['pomodoro-end']);
  await sync([]);
  expect(mockPhone.pending.size).toBe(0);
});

test('never touches the reminders of the rest of the app', async () => {
  const other = { identifier: 'pill-1', content: {} };
  mockPhone.pending.set('pill-1', other);
  mockPhone.shown.set('pill-1', other);
  await sync([]);
  expect(mockPhone.pending.has('pill-1')).toBe(true);
  expect(mockPhone.shown.has('pill-1')).toBe(true);
});

test('the one that is ringing now is not taken away when the page completes the timer', async () => {
  const now = note({ at: Date.now() - 200 });
  const req = { identifier: now.id, content: { data: { key: keyOf(now) } } };
  mockPhone.pending.set(now.id, req);
  mockPhone.shown.set(now.id, req);
  await sync([now]);
  expect(mockPhone.pending.has(now.id)).toBe(true);
  expect(mockPhone.shown.has(now.id)).toBe(true);
});

test('one on the screen about something already answered goes away', async () => {
  const old = note({ at: Date.now() - 300_000 });
  mockPhone.shown.set(old.id, { identifier: old.id, content: { data: { key: keyOf(old) } } });
  await sync([note({ at: Date.now() + 5000 })]);
  expect(mockPhone.shown.size).toBe(0);
});

test('without the permission nothing is scheduled', async () => {
  mockPhone.granted = false;
  await sync([note()]);
  expect(mockPhone.pending.size).toBe(0);
});

const response = (
  actionIdentifier: string,
  identifier = 'pomodoro-end',
  about: unknown = 's1',
) => ({
  actionIdentifier,
  notification: { request: { identifier, content: { data: { about, key: 'k' } } } },
});

test('reads the tapped button; the notification itself opens the page', () => {
  expect(tapOf(response('break'))).toEqual({ action: 'break', about: 's1' });
  expect(tapOf(response('correct'))).toEqual({ action: 'correct', about: 's1' });
  expect(tapOf(response('DEFAULT'))).toEqual({ action: 'open', about: 's1' });
  expect(tapOf(response('keep'))).toBeNull();
  expect(tapOf(response('break', 'pill-1'))).toBeNull();
  expect(tapOf(response('break', 'pomodoro-end', 3))).toBeNull();
});

test('the same answer arriving twice counts once, and waits until somebody asks for it', () => {
  const wake = jest.fn();
  const off = listenForTaps(wake);
  takeResponse(response('add') as never);
  takeResponse(response('add') as never);
  expect(wake).toHaveBeenCalledTimes(1);
  expect(drainTaps()).toEqual([{ action: 'add', about: 's1' }]);
  expect(drainTaps()).toEqual([]);
  off();
});
