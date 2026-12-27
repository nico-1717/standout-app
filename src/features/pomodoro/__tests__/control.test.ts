import { memoryDb } from '@/core/db/__tests__/testDb';
import { migrate } from '@/core/db/migrations';

import { newBreak, parseTarget, runAction, targetOf, type PomodoroAction } from '../control';
import { stamp } from '../logic';
import { noteButtons, pomodoroNotes, keyOf } from '../notes';
import { PomodoroRepo } from '../repo';
import { DEFAULT_POMODORO_SETTINGS, type PomodoroSettings } from '../settings';

const T0 = new Date(2026, 10, 18, 9, 0, 0).getTime();
const MIN = 60_000;

function setup() {
  const db = memoryDb();
  migrate(db);
  let now = T0;
  let n = 0;
  let settings: PomodoroSettings = DEFAULT_POMODORO_SETTINGS;
  const repo = new PomodoroRepo(
    db,
    7,
    () => new Date(now),
    () => new Date(now).toISOString(),
    () => `s${++n}`,
  );
  const deps = {
    repo,
    settings: () => settings,
    update: (p: Partial<PomodoroSettings>) => {
      settings = { ...settings, ...p };
    },
    now: () => new Date(now),
  };
  return {
    repo,
    at: (min: number) => {
      now = T0 + min * MIN;
    },
    run: (a: PomodoroAction, about: string) => runAction(deps, a, about),
    brk: () => settings.current_break,
    setBreak: (min: number) => deps.update({ current_break: newBreak(min, new Date(now)) }),
    notes: () =>
      pomodoroNotes(
        {
          active: repo.active(),
          done: repo.lastCompleted(),
          brk: settings.current_break,
          last: repo.latest(),
          secondsOn: (d) => repo.secondsOn(d),
          nameOf: (p) => (p === 'lc' ? 'LeetCode' : null),
        },
        now,
        (k, o) => k.replace('pomodoro.', '') + (o ? ' ' + Object.values(o).join(',') : ''),
      ),
  };
}

describe('the buttons of the notifications and of the locked screen', () => {
  test('pause, go on and stop work on the session they were drawn for, and on no other', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25 })!;
    x.at(5);
    expect(x.run('pause', 'another')).toBe(false);
    expect(x.run('pause', id)).toBe(true);
    x.at(20);
    expect(x.run('resume', id)).toBe(true);
    x.at(30);
    expect(x.run('stop', id)).toBe(true);
    expect(x.repo.get(id)).toMatchObject({ status: 'interrotto', duration_seconds: 15 * 60 });
  });

  test('a stop within the first minute keeps nothing, like the page', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25 })!;
    x.at(0.5);
    x.run('stop', id);
    expect(x.repo.get(id)).toBeNull();
  });

  test('stopping one left in pause ends it when it was paused', () => {
    const x = setup();
    const id = x.repo.start({ mode: 1 })!;
    x.at(10);
    x.repo.pause(id);
    x.at(60);
    x.run('stop', id);
    expect(x.repo.get(id)).toMatchObject({
      end_time: stamp(new Date(T0 + 10 * MIN)),
      duration_seconds: 600,
    });
  });

  test('«add it, go on» on a timer that ended with the app closed adds all the time since the end', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25, projectUuid: 'lc' })!;
    x.at(45);
    expect(x.run('add', id)).toBe(true);
    expect(x.repo.get(id)).toMatchObject({ status: 'completato', duration_seconds: 45 * 60 });
    // it still counts the extra time, from now
    x.at(50);
    x.run('add', id);
    expect(x.repo.get(id)!.duration_seconds).toBe(50 * 60);
  });

  test('«5 more minutes» runs the same session again', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25 })!;
    x.at(25);
    x.run('more', id);
    expect(x.repo.active()).toMatchObject({ uuid: id, planned_duration_min: 30, end_time: null });
    x.at(30);
    x.run('finish', id);
    expect(x.repo.get(id)).toMatchObject({ status: 'archiviato', duration_seconds: 30 * 60 });
  });

  test('tapped much later, «5 more minutes» does not count the time in between', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25 })!;
    x.at(60);
    x.run('more', id);
    expect(x.repo.active()).toMatchObject({
      duration_seconds: 25 * 60,
      planned_duration_min: 30,
      resume_time: stamp(new Date(T0 + 60 * MIN)),
    });
  });

  test('the break: it starts, gets longer, and the next timer is on the same project', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25, projectUuid: 'lc' })!;
    x.at(26);
    x.run('break', id);
    expect(x.repo.get(id)).toMatchObject({ status: 'archiviato', duration_seconds: 25 * 60 });
    const about = x.brk()!.start_time;
    x.at(31);
    x.run('breakmore', about);
    expect(x.brk()).toMatchObject({ start_time: about, planned_duration_min: 10 });
    x.at(36);
    expect(x.run('start', about)).toBe(true);
    expect(x.brk()).toBeNull();
    expect(x.repo.active()).toMatchObject({
      project_uuid: 'lc',
      planned_duration_min: 25,
      mode: 0,
    });
    // the same button again does nothing
    expect(x.run('start', about)).toBe(false);
  });

  test('«that is all» only closes the break', () => {
    const x = setup();
    x.setBreak(5);
    expect(x.run('breakend', x.brk()!.start_time)).toBe(true);
    expect(x.brk()).toBeNull();
    expect(x.repo.active()).toBeNull();
  });

  test('what is written on a button is read back, anything else is not', () => {
    expect(parseTarget(targetOf('start', '2026-11-18 09:00:00'))).toEqual({
      action: 'start',
      about: '2026-11-18 09:00:00',
    });
    for (const bad of [undefined, 'pause', 'pause:', 'h:1', ':x'])
      expect(parseTarget(bad)).toBeNull();
  });
});

describe('which notifications there are', () => {
  test('a timer: at the end, then after 5 and 20 minutes', () => {
    const x = setup();
    x.repo.start({ mode: 0, plannedMin: 25, projectUuid: 'lc' });
    const before = x.notes();
    expect(before.map((n) => [n.id, (n.at - T0) / MIN])).toEqual([
      ['pomodoro-end', 25],
      ['pomodoro-still-5', 30],
      ['pomodoro-still-20', 45],
    ]);
    expect(before[0]!.title).toBe('nt_finito LeetCode,25 min');
    // completed by the app: they are still the same three, nothing rings twice
    x.at(26);
    x.repo.complete(x.repo.active()!.uuid);
    expect(x.notes()).toEqual(before);
    expect(x.notes().map(keyOf)).toEqual(before.map(keyOf));
  });

  test('closed: none; added time: asked again from the new end', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25 })!;
    x.at(45);
    x.run('add', id);
    expect(x.notes().map((n) => (n.at - T0) / MIN)).toEqual([45, 50, 65]);
    x.run('finish', id);
    expect(x.notes()).toEqual([]);
  });

  test('in pause: after a quarter of an hour, and not at the end', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25 })!;
    x.at(10);
    x.repo.pause(id);
    expect(x.notes().map((n) => [n.id, (n.at - T0) / MIN])).toEqual([['pomodoro-paused', 25]]);
  });

  test('a stopwatch: at two and four hours of study, pauses not counted', () => {
    const x = setup();
    const id = x.repo.start({ mode: 1 })!;
    x.at(30);
    x.repo.pause(id);
    x.at(60);
    x.repo.resume(id);
    expect(x.notes().map((n) => (n.at - T0) / MIN)).toEqual([150, 270]);
  });

  test('a break: when it is over, with the project to go back to', () => {
    const x = setup();
    const id = x.repo.start({ mode: 0, plannedMin: 25, projectUuid: 'lc' })!;
    x.at(25);
    x.run('break', id);
    const [n, ...rest] = x.notes();
    expect(rest).toEqual([]);
    expect(n).toMatchObject({ id: 'pomodoro-break', body: 'nt_pausa_finita_testo LeetCode' });
    expect((n!.at - T0) / MIN).toBe(30);
  });

  test('every kind has its buttons, at most three', () => {
    const b = noteButtons({ focus: 25, pause: 5 }, (k) => k);
    for (const list of Object.values(b)) {
      expect(list.length).toBeGreaterThan(1);
      expect(list.length).toBeLessThan(4);
    }
  });
});
