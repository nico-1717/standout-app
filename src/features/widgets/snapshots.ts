import {
  addDays,
  dailyFor,
  isoWeekday,
  isSuccess,
  currentStreak,
  ofKind,
  periodProgress,
  stateOf,
  weekStart,
} from '@/features/habits/logic';
import type { Habit, HabitLog } from '@/features/habits/logic';
import type { HabitsRepo } from '@/features/habits/repo';
import { deckBranch } from '@/features/flashcards/logic';
import type { FlashcardsRepo } from '@/features/flashcards/repo';
import type { QuickNoteStore } from '@/features/notes/quickNote';
import type { PlannerRepo } from '@/features/planner/repo';
import type { PillsRepo } from '@/features/pills/repo';
import type { PlanRepo } from '@/features/plan/repo';
import { todayView } from '@/features/plan/view';
import type { PomodoroRepo } from '@/features/pomodoro/repo';
import type { ProjectsRepo } from '@/features/projects/repo';
import { elapsedSeconds } from '@/features/pomodoro/logic';
import { groupOf, localNow, localToday, sortLikeSite, visibleTasks } from '@/features/tasks/groups';
import type { TasksRepo } from '@/features/tasks/repo';

import { docToRich, isEmptyRich } from './richText';
import type { RichLine } from './richText';

/**
 * What the home screen widgets show. Plain data only (it is sent to the widget as JSON): the app builds
 * it from its own database and the widget draws it, so a widget never reads the encrypted database.
 */

export type HabitRow = {
  id: string;
  name: string;
  icon: string;
  color: string;
  /** a habit to avoid: its button is a ✕ ("I did it"), and it counts as done until you slip */
  quit?: boolean;
  /** 0 = nothing yet, 1 = started, 2 = done */
  state: 0 | 1 | 2;
  /** habits to build: how many times done today (steps for a quantity), and how many make it done */
  count: number;
  goal: number;
  /** the streak in days (weeks or months for weekly and monthly habits); with today's tick if it is done */
  streak: number;
  /** weekly and monthly habits: how many times done in the period without today, and the goal */
  period?: { kind: 'weekly' | 'monthly'; base: number; target: number };
};

/** One ring of the habits ring widget: today's habits, the weekly ones, the monthly ones. */
export type HabitRing = {
  key: 'today' | 'week' | 'month';
  /** progress: habits done today, or the times done in the week or month (never above the goal) */
  done: number;
  total: number;
  /** the habits of this ring, each marked on the ring with its icon */
  items: { id: string; icon: string; color: string; done: boolean }[];
};

export type HabitsSnapshot = {
  total: number;
  done: number;
  /** the habits to tick today: the daily ones first, then the weekly and the monthly ones (first ones only) */
  rows: HabitRow[];
  /** last 7 days (Monday first), one row per habit: 0 empty, 1 started, 2 done, 3 not due or in the future */
  week: { id: string; name: string; color: string; days: (0 | 1 | 2 | 3)[] }[];
  weekLabels: string[];
  /** index of today in the week (0 = Monday) */
  todayIndex: number;
  /** the rings: today, week and month (a ring is left out when there are no habits of that kind) */
  rings: HabitRing[];
  /** the small list widget shows one group at a time; its button switches it */
  view?: 'today' | 'week' | 'month';
  /** taps made in the widget that the app has not saved yet: the habit and whether it should be done */
  pending: WidgetAction[];
};

/**
 * A tap on the home screen: the widget shows it at once, the app saves it the next time it runs.
 * `count` (habits to build): how many times the habit should be done today.
 */
export type WidgetAction = { id: string; done: boolean; count?: number };

/** How many times a habit to build was done on a day (steps for a quantity), and how many make it done. */
export function habitCount(
  h: Pick<Habit, 'goal_type' | 'target_amount' | 'step_amount'>,
  log: Pick<HabitLog, 'status' | 'amount' | 'completions'> | null,
): { count: number; goal: number } {
  if (h.goal_type === 'quantity') {
    const step = Math.max(0.01, h.step_amount);
    return {
      count: log ? Math.round(log.amount / step) : 0,
      goal: Math.max(1, Math.ceil(h.target_amount / step)),
    };
  }
  if (!log) return { count: 0, goal: 1 };
  const done = log.status === 'done' ? 1 : 0;
  return { count: Math.max(done, log.status === 'done' ? log.completions : 0), goal: 1 };
}

export type TodoRow = { id: string; title: string; time: string; late: boolean; done: boolean };

export type TodoSnapshot = {
  /** open tasks that are late or due today */
  dueCount: number;
  openCount: number;
  rows: TodoRow[];
  /** tasks ticked in the widget that the app has not saved yet */
  pending: WidgetAction[];
};

export type CalendarEvent = {
  id: string;
  title: string;
  /** 'YYYY-MM-DD' */
  date: string;
  /** 'HH:MM' or '' for an all-day event */
  start: string;
  end: string;
  color: string;
  /** an important or very important event */
  important: boolean;
};

export type CalendarSnapshot = {
  /** 'YYYY-MM-DD' */
  today: string;
  year: number;
  /** 1..12 */
  month: number;
  monthLabel: string;
  weekdayLabels: string[];
  /** 6 weeks of the month grid, Monday first: day number, or 0 for a day outside the month */
  weeks: {
    day: number;
    today: boolean;
    hasEvent: boolean;
    /** the colour of the first event of the day, and of the first important one */
    color?: string;
    importantColor?: string;
  }[][];
  /** the next events from now on (up to 12: the widget shows 3 or 4, or only the important ones) */
  next: CalendarEvent[];
  /** the next important (and very important) events, up to 6: the right column of the large widget */
  nextImportant: CalendarEvent[];
  /** the switch on the medium widget: only the important events (and the very important ones) */
  onlyImportant: boolean;
};

export type FocusSnapshot = {
  /** seconds of focused work today */
  todaySeconds: number;
  /** last 7 days, oldest first, seconds */
  days: { label: string; seconds: number; today: boolean }[];
  /** a session is running now */
  running: boolean;
  /** the projects you can start a focus on from the widget (recent first) */
  projects: { id: string; name: string; color: string }[];
};

export type PillStatus = 'pending' | 'taken' | 'skipped';
export type PillRow = { id: string; name: string; time: string; status: PillStatus; late: boolean };
/** A pill marked on the home screen: what was chosen and when (ms), so the app saves the right time. */
export type PillAction = { id: string; status: PillStatus; at: number };

export type PillsSnapshot = {
  takenCount: number;
  totalCount: number;
  rows: PillRow[];
  pending: PillAction[];
};

const pad = (n: number) => String(n).padStart(2, '0');
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export function habitsSnapshot(habits: HabitsRepo, today: string, maxRows = 12): HabitsSnapshot {
  const all = habits.list();
  const monday = weekStart(today);
  const logs = habits.logsBetween(monday, addDays(monday, 6));
  const byKey = new Map<string, HabitLog>(logs.map((l) => [`${l.habit_uuid}|${l.log_date}`, l]));
  const daily = dailyFor(all, today);
  const periodic = [...ofKind(all, 'weekly'), ...ofKind(all, 'monthly')].filter(
    (h) => today >= h.start_date && (!h.end_date || today <= h.end_date),
  );
  const due = [...daily, ...periodic];
  const rowOf = (h: Habit): HabitRow => {
    const log = byKey.get(`${h.uuid}|${today}`) ?? null;
    const s = stateOf(h, today, log, today);
    const c = h.kind === 'quit' ? { count: 0, goal: 1 } : habitCount(h, log);
    const row: HabitRow = {
      id: h.uuid,
      name: h.name,
      icon: h.icon,
      color: h.color,
      state: isSuccess(h, s) ? 2 : s.status === 'partial' ? 1 : 0,
      streak: currentStreak(h, habits.statusByDate(h.uuid), today),
      count: c.count,
      goal: c.goal,
      ...(h.kind === 'quit' ? { quit: true } : {}),
    };
    if (h.frequency_type === 'weekly' || h.frequency_type === 'monthly') {
      const by = habits.statusByDate(h.uuid);
      const dates = Object.keys(by).filter((d) => by[d] === 'done');
      const p = periodProgress(h, today, dates);
      const todayDone = by[today] === 'done' ? 1 : 0;
      row.period = {
        kind: h.frequency_type,
        base: Math.max(0, p.done - todayDone),
        target: p.target,
      };
    }
    return row;
  };
  const rows: HabitRow[] = due.map(rowOf);
  // the ring and the "x/y" count are about the daily habits only
  const dailyRows = rows.filter((r) => !r.period);
  const done = dailyRows.filter((r) => r.state === 2).length;
  const todayIndex = isoWeekday(today) - 1;
  const rings: HabitRing[] = [];
  if (dailyRows.length > 0) {
    rings.push({
      key: 'today',
      done,
      total: dailyRows.length,
      items: dailyRows.map((r) => ({
        id: r.id,
        icon: r.icon,
        color: r.color,
        done: r.state === 2,
      })),
    });
  }
  for (const [key, kind] of [
    ['week', 'weekly'],
    ['month', 'monthly'],
  ] as const) {
    const periodRows = rows.filter((r) => r.period?.kind === kind);
    if (periodRows.length === 0) continue;
    let sum = 0;
    let goal = 0;
    for (const r of periodRows) {
      const p = r.period!;
      sum += Math.min(p.target, p.base + (r.state === 2 ? 1 : 0));
      goal += p.target;
    }
    rings.push({
      key,
      done: sum,
      total: goal,
      items: periodRows.map((r) => ({
        id: r.id,
        icon: r.icon,
        color: r.color,
        done: r.period!.base + (r.state === 2 ? 1 : 0) >= r.period!.target,
      })),
    });
  }
  return {
    total: dailyRows.length,
    done,
    rows: rows.slice(0, maxRows),
    week: due.slice(0, maxRows).map((h: Habit) => ({
      id: h.uuid,
      name: h.name,
      color: h.color,
      days: Array.from({ length: 7 }, (_, i) => {
        const day = addDays(monday, i);
        if (day > today) return 3;
        const s = stateOf(h, day, byKey.get(`${h.uuid}|${day}`) ?? null, today);
        if (s.status === 'skipped') return 3;
        return isSuccess(h, s) ? 2 : s.status === 'partial' ? 1 : 0;
      }),
    })),
    weekLabels: WEEKDAYS,
    todayIndex,
    rings,
    pending: [],
  };
}

export function todoSnapshot(tasks: TasksRepo, now: Date = new Date(), maxRows = 12): TodoSnapshot {
  const today = localToday(now);
  const clock = localNow(now);
  const open = sortLikeSite(
    visibleTasks(tasks.list('todo'), today).filter((t) => !t.is_done && !t.parent_uuid),
  );
  const due = open.filter((t) => {
    const g = groupOf(t, today, clock);
    return g === 'ritardo' || g === 'oggi';
  });
  // what was ticked today stays in the list, crossed out, after the open ones
  const doneToday = tasks
    .list('todo')
    .filter(
      (t) => t.is_done && !t.parent_uuid && t.done_at && localToday(new Date(t.done_at)) === today,
    );
  const rows: TodoRow[] = open.slice(0, maxRows).map((t) => ({
    id: t.uuid,
    title: t.title,
    time: t.due_time ? t.due_time.slice(0, 5) : '',
    late: groupOf(t, today, clock) === 'ritardo',
    done: false,
  }));
  for (const t of doneToday) {
    if (rows.length >= maxRows) break;
    rows.push({ id: t.uuid, title: t.title, time: '', late: false, done: true });
  }
  return { dueCount: due.length, openCount: open.length, rows, pending: [] };
}

/** The colours of the events on the calendar widget, in order: never blue (today and the widget's buttons are blue). */
export const EVENT_PALETTE = [
  '#FF9F0A', // orange
  '#FFD60A', // yellow
  '#30D158', // green
  '#FF375F', // pink
  '#BF5AF2', // purple
  '#FF453A', // red
  '#66D4CF', // mint
  '#AC8E68', // brown
  '#A3E635', // lime
] as const;

export function calendarSnapshot(
  planner: PlannerRepo,
  now: Date = new Date(),
  onlyImportant = false,
): CalendarSnapshot {
  const today = localToday(now);
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const first = new Date(year, month - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const gridStart = `${year}-${pad(month)}-01`;
  const gridEnd = `${year}-${pad(month)}-${pad(daysInMonth)}`;
  const clock = localNow(now);
  const ahead = planner
    .visibleEventsInRange(today, addDays(today, 30))
    .filter((e) => !e.done && (e.date > today || e.allDay || e.end.slice(0, 5) > clock))
    .sort((a, b) =>
      a.date !== b.date
        ? a.date < b.date
          ? -1
          : 1
        : a.start < b.start
          ? -1
          : a.start > b.start
            ? 1
            : 0,
    );
  // every DAY with events its own colour, in order of time (the next one orange, then yellow…), never the widget's
  // blue: the events of the same day share it, on their lines and on the day in the calendar
  const given = new Map<string, string>();
  const colorOfDay = (day: string): string => {
    let c = given.get(day);
    if (!c) {
      c = EVENT_PALETTE[given.size % EVENT_PALETTE.length]!;
      given.set(day, c);
    }
    return c;
  };
  const colorOf = (e: { date: string }): string => colorOfDay(e.date < today ? today : e.date);
  for (const e of ahead) colorOf(e);
  const inMonth = planner
    .visibleEventsInRange(gridStart, gridEnd)
    .slice()
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.start < b.start ? -1 : 1));
  const withEvents = new Set<number>();
  // the day takes the colour of its first event
  const dayColor = new Map<number, string>();
  const dayImportant = new Map<number, string>();
  for (const e of inMonth) {
    let d = e.date < gridStart ? gridStart : e.date;
    const last = e.endDate && e.endDate < gridEnd ? e.endDate : gridEnd;
    while (d <= last) {
      const n = Number(d.slice(8, 10));
      // past days are not marked: only what is still to come
      if (d < today) {
        d = addDays(d, 1);
        continue;
      }
      withEvents.add(n);
      if (!dayColor.has(n)) dayColor.set(n, colorOfDay(d));
      if (e.importance !== 'normal' && !dayImportant.has(n)) dayImportant.set(n, colorOfDay(d));
      d = addDays(d, 1);
    }
  }
  const cells: CalendarSnapshot['weeks'][number] = [];
  for (let i = 0; i < lead; i++) cells.push({ day: 0, today: false, hasEvent: false });
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      day: d,
      today: `${year}-${pad(month)}-${pad(d)}` === today,
      hasEvent: withEvents.has(d),
      color: dayColor.get(d),
      importantColor: dayImportant.get(d),
    });
  }
  while (cells.length % 7 !== 0) cells.push({ day: 0, today: false, hasEvent: false });
  const weeks: CalendarSnapshot['weeks'] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  const view = (e: (typeof ahead)[number]): CalendarEvent => ({
    id: e.uid,
    title: e.title,
    date: e.date,
    start: e.allDay ? '' : e.start.slice(0, 5),
    end: e.allDay ? '' : e.end.slice(0, 5),
    color: colorOf(e),
    important: e.importance !== 'normal',
  });
  return {
    today,
    year,
    month,
    monthLabel: MONTHS[month - 1]!,
    weekdayLabels: WEEKDAYS,
    weeks,
    next: ahead.slice(0, 12).map(view),
    nextImportant: ahead
      .filter((e) => e.importance !== 'normal')
      .slice(0, 6)
      .map(view),
    onlyImportant,
  };
}

export function focusSnapshot(
  pomodoro: PomodoroRepo,
  now: Date = new Date(),
  projects?: ProjectsRepo,
): FocusSnapshot {
  const today = localToday(now);
  const from = addDays(today, -6);
  const sessions = pomodoro.between(from, today);
  const seconds = new Map<string, number>();
  for (const s of sessions) {
    const day = s.start_time.slice(0, 10);
    seconds.set(day, (seconds.get(day) ?? 0) + elapsedSeconds(s, now.getTime()));
  }
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(from, i);
    return {
      label: WEEKDAYS[isoWeekday(d) - 1]!,
      seconds: seconds.get(d) ?? 0,
      today: d === today,
    };
  });
  return {
    todaySeconds: seconds.get(today) ?? 0,
    days,
    running: pomodoro.active() !== null,
    projects: projects ? focusProjects(pomodoro, projects, now) : [],
  };
}

/** The projects for "Start focus": the ones focused on in the last 30 days (most recent first), then favourites. */
function focusProjects(
  pomodoro: PomodoroRepo,
  projects: ProjectsRepo,
  now: Date,
  max = 6,
): FocusSnapshot['projects'] {
  const today = localToday(now);
  const open = new Map(
    projects
      .all()
      .filter((p) => p.status !== 'completed')
      .map((p) => [p.uuid, p]),
  );
  const order: string[] = [];
  const recent = pomodoro
    .between(addDays(today, -30), today)
    .slice()
    .sort((a, b) => (a.start_time < b.start_time ? 1 : -1));
  for (const s of recent) {
    const id = s.project_uuid;
    if (id && open.has(id) && !order.includes(id)) order.push(id);
  }
  for (const p of open.values()) if (p.is_favorite && !order.includes(p.uuid)) order.push(p.uuid);
  for (const p of open.values())
    if (p.status === 'in_progress' && !order.includes(p.uuid)) order.push(p.uuid);
  return order.slice(0, max).map((id) => {
    const p = open.get(id)!;
    return { id, name: p.name, color: p.color || '#8E8E93' };
  });
}

export function pillsSnapshot(
  pills: PillsRepo,
  now: Date = new Date(),
  maxRows = 8,
): PillsSnapshot {
  const today = localToday(now);
  const day = pills.day(today);
  const rows: PillRow[] = [
    ...day.late.map((d) => ({
      id: d.uuid,
      name: d.name,
      time: d.due_time.slice(0, 5),
      status: 'pending' as const,
      late: true,
    })),
    // the ones still to take first, then the ones already marked
    ...[
      ...day.doses.filter((d) => d.status === 'pending'),
      ...day.doses.filter((d) => d.status !== 'pending'),
    ].map((d) => ({
      id: d.uuid,
      name: d.name,
      time: d.due_time.slice(0, 5),
      status: d.status,
      late: false,
    })),
  ];
  return {
    takenCount: day.doses.filter((d) => d.status === 'taken').length,
    totalCount: day.doses.length,
    rows: rows.slice(0, maxRows),
    pending: [],
  };
}

/* ---------------- flashcards: a few random cards, the deck is chosen on the widget ---------------- */

export type WidgetDeck = { id: string; name: string; color: string };
export type WidgetCard = { id: string; deck: string; q: RichLine[]; a: RichLine[] };

export type FlashcardsSnapshot = {
  /** the main decks you can choose from (the first one is shown when nothing was chosen) */
  decks: WidgetDeck[];
  /** the chosen deck; '' = every deck */
  deckId: string;
  /** a few random cards of every deck, so the widget can show the next one without the app */
  cards: WidgetCard[];
  index: number;
  showAnswer: boolean;
};

const CARDS_PER_DECK = 10;
const DECKS_MAX = 4;

/** Fisher-Yates on a copy; `random` is only replaced in tests. */
function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/**
 * Random cards for the flashcards widget. The main decks (pinned first) are the choices; every deck brings
 * up to ten random cards from itself and the decks inside it. `chosen` is what the widget remembers.
 */
export function flashcardsSnapshot(
  flashcards: FlashcardsRepo,
  chosen = '',
  random: () => number = Math.random,
): FlashcardsSnapshot {
  const all = flashcards.decks().filter((d) => d.archived === 0);
  const main = all
    .filter((d) => d.parent_uuid === null)
    .sort((a, b) => b.pinned - a.pinned || a.name.localeCompare(b.name));
  const cards: WidgetCard[] = [];
  const decks: WidgetDeck[] = [];
  for (const d of main) {
    if (decks.length >= DECKS_MAX) break;
    const pool: WidgetCard[] = [];
    for (const id of deckBranch(all, d.uuid)) {
      for (const c of flashcards.cards(id)) {
        const q = docToRich(c.question_desc, 240, 8);
        if (isEmptyRich(q)) continue;
        pool.push({ id: c.uuid, deck: d.uuid, q, a: docToRich(c.answer_desc) });
      }
    }
    if (pool.length === 0) continue;
    decks.push({ id: d.uuid, name: d.name, color: d.color });
    cards.push(...shuffled(pool, random).slice(0, CARDS_PER_DECK));
  }
  const deckId = decks.some((d) => d.id === chosen) ? chosen : (decks[0]?.id ?? '');
  return { decks, deckId, cards, index: 0, showAnswer: false };
}

/* ---------------- projects: today's projects, each with its sub-projects to tick ---------------- */

export type ProjectSub = { id: string; name: string; done: boolean };
export type ProjectGroup = {
  id: string;
  name: string;
  color: string;
  /** minutes planned today and minutes already focused (0 when the project is not in today's plan) */
  minutes: number;
  doneMinutes: number;
  subs: ProjectSub[];
};
export type ProjectsSnapshot = {
  /** true: the projects planned for today; false: no plan today, so the projects in progress */
  planned: boolean;
  groups: ProjectGroup[];
  /** sub-projects ticked in the widget that the app has not saved yet */
  pending: WidgetAction[];
};

/**
 * The projects of today's plan (the same blocks as the plan's "Today"), each with its direct sub-projects;
 * without a plan for today, the projects in progress (favourites first). Sub-projects finished today stay,
 * ticked, so a tap on the widget does not make them disappear.
 */
export function projectsSnapshot(
  projects: ProjectsRepo,
  plan?: PlanRepo,
  maxGroups = 4,
  maxSubs = 8,
): ProjectsSnapshot {
  const all = projects.all();
  const childrenOf = (id: string): ProjectSub[] =>
    all
      .filter((p) => p.parent_uuid === id)
      .map((p) => ({ id: p.uuid, name: p.name, done: p.status === 'completed' }))
      .slice(0, maxSubs);
  const byId = new Map(all.map((p) => [p.uuid, p]));
  const groups: ProjectGroup[] = [];
  if (plan) {
    try {
      for (const b of todayView(plan, all).blocks) {
        if (groups.some((g) => g.id === b.project)) continue;
        groups.push({
          id: b.project,
          name: b.name,
          color: b.color || '#8E8E93',
          minutes: b.minutes,
          doneMinutes: b.done,
          subs: childrenOf(b.project),
        });
        if (groups.length >= maxGroups) break;
      }
    } catch {
      // a broken plan leaves the widget with the projects in progress
    }
  }
  const planned = groups.length > 0;
  if (!planned) {
    const active = all
      .filter((p) => p.status === 'in_progress' && (!p.parent_uuid || !byId.has(p.parent_uuid)))
      .sort((a, b) => b.is_favorite - a.is_favorite);
    for (const p of active.slice(0, maxGroups)) {
      groups.push({
        id: p.uuid,
        name: p.name,
        color: p.color || '#8E8E93',
        minutes: 0,
        doneMinutes: 0,
        subs: childrenOf(p.uuid),
      });
    }
  }
  return { planned, groups, pending: [] };
}

/* ---------------- the quick note ---------------- */

export type NoteSnapshot = { body: string };

const NOTE_WIDGET_MAX = 700;

export function noteSnapshot(notes: QuickNoteStore): NoteSnapshot {
  return { body: notes.read().trim().slice(0, NOTE_WIDGET_MAX) };
}
