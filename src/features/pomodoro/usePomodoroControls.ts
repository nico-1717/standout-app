import { router, type Href } from 'expo-router';
import { addUserInteractionListener } from 'expo-widgets';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import type { SqlDb } from '@/core/db/sqldb';
import i18n from '@/core/i18n';
import type { ProjectsRepo } from '@/features/projects/repo';
import { syncPomodoroActivity } from '@/features/widgets/activity';

import { drainTaps, listenForTaps, pushTap, syncNotes, type NoteTap } from './alarm';
import { parseTarget, runAction, settle } from './control';
import { noteButtons, pomodoroNotes } from './notes';
import type { PomodoroRepo } from './repo';
import { lengthsFor, PomodoroSettingsStore, type PomodoroSettings } from './settings';

interface Data {
  db: SqlDb;
  pomodoro: PomodoroRepo;
  projects: ProjectsRepo;
}

/** Goes to a page; when the app has just been opened by the tap, the pages may need a moment to be there. */
function go(href: Href, tries = 12): void {
  try {
    router.navigate(href);
  } catch {
    if (tries > 0) setTimeout(() => go(href, tries - 1), 300);
  }
}

/** Notifications and Live Activity as the Pomodoro is now. */
export function showPomodoro(data: Data, nowMs: number = Date.now()): void {
  const s = new PomodoroSettingsStore(data.db).read();
  const projects = new Map(data.projects.all().map((p) => [p.uuid, p]));
  const { pomodoro } = data;
  syncPomodoroActivity(pomodoro, s, (id) => (id ? (projects.get(id) ?? null) : null), nowMs);
  const [focus, pause] = lengthsFor(
    s,
    (pomodoro.active() ?? pomodoro.latest())?.project_uuid ?? null,
  );
  const t = (k: string, o?: Record<string, string | number>) => i18n.t(k, o);
  void syncNotes(
    pomodoroNotes(
      {
        active: pomodoro.active(),
        done: pomodoro.lastCompleted(),
        brk: s.current_break,
        last: pomodoro.latest(),
        secondsOn: (day) => pomodoro.secondsOn(day),
        prefs: s.prefs,
        nameOf: (id) => (id ? (projects.get(id)?.name ?? null) : null),
      },
      nowMs,
      t,
    ),
    noteButtons({ focus, pause }, t),
    t('pomodoro.timer'),
  );
}

/** Does what was tapped. True = the data changed. */
export function answerTap(
  data: Data,
  tap: NoteTap,
  update: (patch: Partial<PomodoroSettings>) => void,
): boolean {
  if (tap.action === 'open') {
    go('/pomodoro');
    return false;
  }
  const store = new PomodoroSettingsStore(data.db);
  const deps = { repo: data.pomodoro, settings: () => store.read(), update };
  if (tap.action === 'correct') {
    // stopped now, then straight to saying when it really ended
    const stopped = runAction(deps, 'stop', tap.about);
    if (data.pomodoro.get(tap.about)?.end_time)
      go({ pathname: '/pomodoro-history', params: { edit: tap.about } });
    return stopped;
  }
  return runAction(deps, tap.action, tap.about);
}

/**
 * Keeps the notifications and the Live Activity equal to the Pomodoro, and does what their buttons ask, also when the app is in the
 * background. It lives in AppProvider, not in the Pomodoro page: the page may never be opened.
 */
export function usePomodoroControls(o: {
  data: Data | null;
  version: number;
  settings: PomodoroSettings;
  lang: string | null;
  update: (patch: Partial<PomodoroSettings>) => void;
  changed: () => void;
}): void {
  const { data, version, settings, lang, update, changed } = o;

  useEffect(() => {
    if (!data) return;
    const run = () => {
      let any = false;
      for (const tap of drainTaps()) {
        try {
          any = answerTap(data, tap, update) || any;
        } catch {
          // a tap that cannot be done must not stop the app: the page still has the same button
        }
      }
      if (!any) return;
      showPomodoro(data); // at once: from the locked screen the app has only a few seconds
      void Promise.resolve().then(changed);
    };
    const off = listenForTaps(run);
    run();
    return off;
  }, [data, update, changed]);

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const sub = addUserInteractionListener((e) => {
      // for a Live Activity `source` is the id iOS gave to that activity, not its name («PomodoroActivity»): only the
      // text of the button says what was tapped. No home screen widget writes a Pomodoro action there.
      const tap = parseTarget(e.target);
      if (tap) pushTap(tap);
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (!data) return;
    const show = () => {
      // a timer that ended while the app was closed is completed here, not only on its page
      if (settle(data.pomodoro)) void Promise.resolve().then(changed);
      showPomodoro(data);
    };
    show();
    // back to the app: also right after the permission for notifications has been given
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') show();
    });
    return () => sub.remove();
  }, [data, version, settings, lang, changed]);
}
