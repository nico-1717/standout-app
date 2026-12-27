import * as Notifications from 'expo-notifications';
import { AndroidImportance, SchedulableTriggerInputTypes } from 'expo-notifications';
import { Platform } from 'react-native';

import { ACTIONS, type PomodoroAction } from './control';
import { keyOf, type NoteButton, type NoteKind, type PomodoroNote } from './notes';

/**
 * The Pomodoro notifications on the phone. They are local and scheduled at the exact time, so they arrive with the app closed or
 * the phone locked. Their ids start with «pomodoro-»: the reminders (notifier.ts) don't touch them.
 */
const PREFIX = 'pomodoro-';
const CHANNEL = 'pomodoro';
/** iOS doesn't want «:» or «-» in the name of a category */
const categoryOf = (kind: NoteKind) => `pomodoro_${kind}`;

/** A tap on a notification: a button, or the notification itself (`open`). */
export interface NoteTap {
  action: PomodoroAction | 'correct' | 'open';
  about: string;
}

type Response = {
  actionIdentifier: string;
  notification: {
    request: { identifier: string; content: { data?: Record<string, unknown> } };
  };
};

export function tapOf(r: Response): NoteTap | null {
  const { identifier, content } = r.notification.request;
  if (!identifier.startsWith(PREFIX)) return null;
  const about = content.data?.about;
  if (typeof about !== 'string') return null;
  if (r.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER)
    return { action: 'open', about };
  if (r.actionIdentifier === 'correct') return { action: 'correct', about };
  const action = ACTIONS.find((a) => a === r.actionIdentifier);
  return action ? { action, about } : null;
}

/** Makes the scheduled notifications, and the ones still on the screen, equal to `notes`. One round at a time. */
let queue: Promise<void> = Promise.resolve();
export function syncNotes(
  notes: PomodoroNote[],
  buttons: Record<NoteKind, NoteButton[]>,
  channelName: string,
): Promise<void> {
  queue = queue.then(() =>
    apply(notes, buttons, channelName).catch(() => {
      // the notification is an extra: without it the timer still works
    }),
  );
  return queue;
}

/** Signed out: the Pomodoro of who was here must not ring any more. */
export const clearNotes = (): Promise<void> =>
  syncNotes([], { end: [], still: [], break: [], paused: [], watch: [], goal: [] }, '');

let registered = '';
async function registerCategories(buttons: Record<NoteKind, NoteButton[]>): Promise<void> {
  const sig = JSON.stringify(buttons);
  if (sig === registered) return;
  for (const kind of Object.keys(buttons) as NoteKind[])
    await Notifications.setNotificationCategoryAsync(
      categoryOf(kind),
      buttons[kind].map((b) => ({
        identifier: b.action,
        buttonTitle: b.label,
        options: { opensAppToForeground: b.action === 'correct' },
      })),
    );
  registered = sig;
}

async function apply(
  notes: PomodoroNote[],
  buttons: Record<NoteKind, NoteButton[]>,
  channelName: string,
): Promise<void> {
  const wanted = new Map(notes.map((n) => [n.id, n]));
  const ours = <N extends { identifier: string }>(list: N[]) =>
    list.filter((n) => n.identifier.startsWith(PREFIX));

  // on the screen: the ones about something that is over go away
  for (const n of ours(
    (await Notifications.getPresentedNotificationsAsync()).map((x) => x.request),
  )) {
    const w = wanted.get(n.identifier);
    if (!w || n.content.data?.key !== keyOf(w))
      await Notifications.dismissNotificationAsync(n.identifier);
  }

  const pending = new Map(
    ours(await Notifications.getAllScheduledNotificationsAsync()).map((n) => [n.identifier, n]),
  );
  for (const id of pending.keys())
    if (!wanted.has(id)) await Notifications.cancelScheduledNotificationAsync(id);

  const future = notes.filter((n) => n.at > Date.now());
  // one that is about to ring stays as it is, even if its second has just passed
  for (const n of notes) {
    const p = pending.get(n.id);
    if (p && !future.includes(n) && p.content.data?.key !== keyOf(n))
      await Notifications.cancelScheduledNotificationAsync(n.id);
  }
  if (!future.length) return;
  if (!(await Notifications.getPermissionsAsync()).granted) return;
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: channelName,
      importance: AndroidImportance.HIGH,
    });
  await registerCategories(buttons);
  for (const n of future) {
    const p = pending.get(n.id);
    if (
      p &&
      p.content.data?.key === keyOf(n) &&
      p.content.title === n.title &&
      p.content.body === n.body
    )
      continue;
    await Notifications.scheduleNotificationAsync({
      identifier: n.id,
      content: {
        title: n.title,
        body: n.body,
        sound: true,
        categoryIdentifier: categoryOf(n.kind),
        data: { about: n.about, key: keyOf(n) },
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: new Date(n.at),
        channelId: CHANNEL,
      },
    });
  }
}

/* ---------------- the taps ---------------- */

const taps: NoteTap[] = [];
const seen = new Set<string>();
let wake: (() => void) | null = null;

/** Puts a tap in the queue: the app may have just been woken up, with its data not open yet. */
export function pushTap(tap: NoteTap): void {
  taps.push(tap);
  wake?.();
}

/** The same answer can arrive twice when it opens the app (from the listener and as «the last one»): it counts once. */
export function takeResponse(r: Response): void {
  const tap = tapOf(r);
  if (!tap) return;
  const id = `${r.notification.request.identifier}|${String(r.notification.request.content.data?.key)}|${tap.action}`;
  if (seen.has(id)) return;
  seen.add(id);
  pushTap(tap);
}

export function drainTaps(): NoteTap[] {
  return taps.splice(0, taps.length);
}

let listening = false;
/** One listener for the whole life of the app; `onTap` is the one of who is listening now. */
export function listenForTaps(onTap: () => void): () => void {
  wake = onTap;
  if (!listening) {
    listening = true;
    Notifications.addNotificationResponseReceivedListener(takeResponse);
  }
  return () => {
    if (wake === onTap) wake = null;
  };
}
