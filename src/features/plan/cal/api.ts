import { createContext, use, useMemo, useRef, useState } from 'react';

import type { PlannerRepo } from '@/features/planner/repo';
import type { ProjectsRepo } from '@/features/projects/repo';

import { I, type CalModel } from '../calModel';
import type { CalEvent } from '../calendar';
import { addDays, diffDays } from '../days';
import type { Priority } from '../engine';
import type { PlanRepo } from '../repo';
import { writeGlasses, type Glass } from '../share';
import { NO_TIMES, type StudyTimes } from '../time';
import type { CalWords } from './words';

export interface CalRepos {
  plan: PlanRepo;
  projects: ProjectsRepo;
  planner?: PlannerRepo | null;
}

export interface KeyDate {
  title: string;
  day: string;
  high: boolean;
  project: string | null;
  /** HH:MM, null = all day */
  time: string | null;
}

/** The changes that can be undone from the window they are made in: the ink, and the free hours with the usual week. */
export type UndoKind = 'ink' | 'time';

/** What the calendar can do. Every change is written at once, the hours are shared again, and it can be undone. */
export interface CalActions {
  /** highlights or clears; false = nothing changed */
  mark: (id: string | null, days: number[], add: boolean) => boolean;
  /** rest days, or no longer; false = nothing changed */
  rest: (days: number[], on: boolean) => boolean;
  /** the rest days after a stroke of the Rest pen (or of the eraser), of both kinds; false = nothing changed */
  restDays: (rest: ReadonlySet<number>, light: ReadonlySet<number>) => boolean;
  /** the days found by «Highlight for me» */
  keep: (days: ReadonlyMap<string, ReadonlySet<number>>) => void;
  /** new hours: what `CalModel.pour` gives; false = nothing changed */
  ink: (hours: ReadonlyMap<string, number>) => boolean;
  /** the days of a project shared among its parts */
  share: (of: string | null, glasses: Glass[]) => void;
  times: (change: (t: StudyTimes) => StudyTimes, kind?: UndoKind) => void;
  /** the free minutes of one day; null = as always */
  free: (d: number, minutes: number | null) => void;
  /** the same for more days together */
  freeDays: (days: [d: number, minutes: number | null][]) => void;
  /** the minutes of a project on a day, by hand; null = the count makes them again */
  minutes: (id: string, d: number, minutes: number | null) => void;
  priority: (id: string, prio: Priority) => void;
  skipped: (id: string, to: string | null) => void;
  saveDate: (v: KeyDate, old: CalEvent | null) => void;
  removeDate: (e: CalEvent) => void;
  deadline: (id: string, which: 'due' | 'target', day: string | null) => void;
  undo: () => void;
  canUndo: boolean;
  /** what the last change was: its window can undo it */
  undoKind: UndoKind | null;
}

const MOST_UNDO = 40;

/** One hour after «HH:MM», not beyond midnight. */
const hourAfter = (t: string) => {
  const m = Math.min(23 * 60 + 59, Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export function useCalActions(repos: CalRepos, model: CalModel, changed: () => void): CalActions {
  const { plan, projects, planner } = repos;
  const back = useRef<{ undo: () => void; kind: UndoKind | null }[]>([]);
  /** how much can be undone, and what the last change was */
  const [last, setLast] = useState<{ n: number; kind: UndoKind | null }>({ n: 0, kind: null });
  return useMemo(() => {
    const done = () => {
      plan.redistribute();
      setLast({ n: back.current.length, kind: back.current.at(-1)?.kind ?? null });
      changed();
    };
    const remember = (undo: () => void, kind: UndoKind | null = null) => {
      back.current.push({ undo, kind });
      if (back.current.length > MOST_UNDO) back.current.shift();
    };
    const marks = (l: { id: string; add: string[]; remove: string[] }[]) => {
      if (!l.length) return false;
      remember(() => plan.mark(l.map((x) => ({ id: x.id, add: x.remove, remove: x.add }))));
      plan.mark(l);
      done();
      return true;
    };
    const viewOf = (e: CalEvent) =>
      planner
        ?.eventsInRange(e.from, e.from)
        .find((v) => v.uuid === e.id || v.masterUuid === e.id) ?? null;
    const restDays: CalActions['restDays'] = (rest, light) => {
      const turned = (a: ReadonlySet<number>, b: ReadonlySet<number>) =>
        [...new Set([...a, ...b])].filter((d) => d >= model.today && a.has(d) !== b.has(d));
      const l = turned(rest, model.rest);
      const s = turned(light, model.light);
      if (!l.length && !s.length) return false;
      const { overrides } = model.data.settings;
      const write = (free: (d: number) => number | null, on: ReadonlySet<number>) => {
        if (l.length) plan.saveFreeDays(l.map((d) => [I(d), free(d)]));
        if (s.length) plan.saveLight(s.map((d) => [I(d), on.has(d)]));
      };
      remember(() => write((d) => overrides[I(d)] ?? null, model.light));
      write((d) => (rest.has(d) ? 0 : null), light);
      done();
      return true;
    };
    return {
      mark: (id, days, add) => marks(model.marks(id, days, add)),
      rest: (days, on) => {
        const all = new Set(model.rest);
        for (const d of days)
          if (on) all.add(d);
          else all.delete(d);
        return restDays(all, model.light);
      },
      restDays,
      keep: (days) =>
        void marks(
          [...days].flatMap(([id, s]) => {
            const has = model.highlighted(id);
            const l = [...s].filter((d) => !has.has(d)).map(I);
            return l.length ? [{ id, add: l, remove: [] }] : [];
          }),
        ),
      ink: (hours) => {
        const l = [...hours].filter(([id, m]) => model.pen(id).hours !== m);
        if (!l.length) return false;
        const old = l.map(([id]) => ({ id, minutes: model.pen(id).hours }));
        remember(() => plan.ink(old), 'ink');
        plan.ink(l.map(([id, minutes]) => ({ id, minutes })));
        done();
        return true;
      },
      share: (of, glasses) => {
        const { marks: days, hours, shares } = writeGlasses(model, of, glasses);
        const { times } = model;
        const had = hours.map(({ id }) => ({ id, minutes: model.pen(id).hours }));
        const turned = days.map((x) => ({ id: x.id, add: x.remove, remove: x.add }));
        remember(() => {
          plan.mark(turned);
          plan.ink(had);
          plan.saveTimes(times);
        }, 'ink');
        plan.mark(days);
        plan.ink(hours);
        plan.saveTimes({ ...NO_TIMES, ...times, s: shares });
        done();
      },
      times: (change, kind) => {
        const old = model.times;
        const now = change({ ...NO_TIMES, ...old });
        remember(() => plan.saveTimes(old), kind);
        plan.saveTimes(now);
        done();
      },
      freeDays: (days) => {
        const l = days.filter(([d]) => d >= model.today);
        if (!l.length) return;
        const { overrides } = model.data.settings;
        remember(() => plan.saveFreeDays(l.map(([d]) => [I(d), overrides[I(d)] ?? null])), 'time');
        plan.saveFreeDays(l.map(([d, m]) => [I(d), m]));
        done();
      },
      free: (d, minutes) => {
        const old = model.data.settings.overrides[I(d)];
        remember(() => plan.saveFree(I(d), old ?? null), 'time');
        plan.saveFree(I(d), minutes);
        done();
      },
      minutes: (id, d, minutes) => {
        plan.dayMinutes(id, I(d), minutes);
        done();
      },
      priority: (id, prio) => {
        plan.priority(id, prio);
        done();
      },
      skipped: (id, to) => {
        plan.skipFix(id, to ? 'move' : 'leave', to ?? undefined);
        done();
      },
      saveDate: (v, e) => {
        if (e) {
          const view = viewOf(e);
          if (view)
            planner?.update(
              view,
              {
                title: v.title,
                importance: v.high ? 'highest' : 'high',
                projectUuid: v.project,
                // one that repeats keeps its day; one of many days moves whole
                ...(e.repeats || v.day === e.from
                  ? {}
                  : {
                      date: v.day,
                      ...(e.to > e.from ? { endDate: addDays(v.day, diffDays(e.from, e.to)) } : {}),
                    }),
              },
              'all',
            );
        } else
          planner?.create({
            title: v.title,
            date: v.day,
            allDay: !v.time,
            ...(v.time ? { start: v.time, end: hourAfter(v.time) } : {}),
            importance: v.high ? 'highest' : 'high',
            notify: 'none',
            projectUuid: v.project,
          });
        done();
      },
      removeDate: (e) => {
        const view = viewOf(e);
        if (view) planner?.remove(view, 'one');
        done();
      },
      deadline: (id, which, day) => {
        projects.update(id, which === 'due' ? { due_date: day } : { target_date: day });
        done();
      },
      undo: () => {
        const x = back.current.pop();
        if (!x) return;
        x.undo();
        done();
      },
      canUndo: last.n > 0,
      undoKind: last.kind,
    };
  }, [plan, projects, planner, model, changed, last]);
}

/* ---------------- the windows ---------------- */

export type CalPage =
  | { kind: 'today' }
  | { kind: 'day'; day: number }
  | {
      kind: 'pick';
      /** «No project» is an answer too */
      none?: boolean;
      value?: string | null;
      /** the text it has to sound like: the projects with that name come first */
      like?: string;
      onPick: (id: string | null) => void;
    }
  /** `event` = the one to change; without it a new one, under the ones that day has already (not with `only`) */
  | { kind: 'date'; day: number; project: string | null; event?: CalEvent; only?: boolean }
  | { kind: 'ink'; of: string | null }
  | { kind: 'until' }
  /** the free hours of a month (this one if it is not said), and the usual week over them */
  | { kind: 'free'; month?: number }
  | { kind: 'week'; month: number }
  | { kind: 'overview' }
  | { kind: 'timeline' }
  | { kind: 'deadline'; id: string; which: 'due' | 'target' }
  | { kind: 'forme' }
  | { kind: 'priority' };

export interface CalApi {
  model: CalModel;
  repo: PlanRepo;
  act: CalActions;
  words: CalWords;
  /** the pen taken now */
  sel: string | null;
  /** opens a window over this one; closing it comes back here */
  open: (p: CalPage) => void;
  /** puts a window in the place of this one */
  swap: (p: CalPage) => void;
  /** back to the window before, or to the calendar */
  back: () => void;
  close: () => void;
  /** closes everything with the pen of a project taken, on the month of a day */
  show: (id: string, day?: number) => void;
  /** starts the Pomodoro on a project, for so many minutes */
  start: (id: string, minutes: number) => void;
  say: (text: string) => void;
}

export const CalContext = createContext<CalApi | null>(null);
export function useCal(): CalApi {
  const x = use(CalContext);
  if (!x) throw new Error('outside the calendar');
  return x;
}
