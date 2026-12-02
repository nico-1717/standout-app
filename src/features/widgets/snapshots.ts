import {
  addDays,
  dailyFor,
  isoWeekday,
  isSuccess,
  stateOf,
  weekStart,
} from '@/features/habits/logic';
import type { Habit, HabitLog } from '@/features/habits/logic';
import type { HabitsRepo } from '@/features/habits/repo';
import { plainText } from '@/features/flashcards/cardList';
import { deckBranch } from '@/features/flashcards/logic';
import type { FlashcardsRepo } from '@/features/flashcards/repo';
import type { QuickNoteStore } from '@/features/notes/quickNote';
import type { PlannerRepo } from '@/features/planner/repo';
import type { PillsRepo } from '@/features/pills/repo';
import type { PomodoroRepo } from '@/features/pomodoro/repo';
import type { ProjectsRepo } from '@/features/projects/repo';
import { elapsedSeconds } from '@/features/pomodoro/logic';
import { groupOf, localNow, localToday, sortLikeSite, visibleTasks } from '@/features/tasks/groups';
import type { TasksRepo } from '@/features/tasks/repo';

/**
 * What the home screen widgets show. Plain data only (it is sent to the widget as JSON): the app builds
 * it from its own database and the widget draws it, so a widget never reads the encrypted database.
 */

export type HabitRow = {
  id: string;
  name: string;
  icon: string;
  color: string;
  /** 0 = nothing yet, 1 = started, 2 = done */
  state: 0 | 1 | 2;
};

export type HabitsSnapshot = {
  total: number;
  done: number;
  /** the habits due today (first ones only) */
  rows: HabitRow[];
  /** last 7 days (Monday first), one row per habit: 0 empty, 1 started, 2 done, 3 not due or in the future */
  week: { id: string; name: string; color: string; days: (0 | 1 | 2 | 3)[] }[];
  weekLabels: string[];
  /** index of today in the week (0 = Monday) */
  todayIndex: number;
  /** taps made in the widget that the app has not saved yet: the habit and whether it should be done */
  pending: WidgetAction[];
};

/** A tap on the home screen: the widget shows it at once, the app saves it the next time it runs. */
export type WidgetAction = { id: string; done: boolean };

export type TodoRow = { id: string; title: string; time: string; late: boolean };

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
  weeks: { day: number; today: boolean; hasEvent: boolean }[][];
  /** the next events from now on (up to 4) */
  next: CalendarEvent[];
};

export type FocusSnapshot = {
  /** seconds of focused work today */
  todaySeconds: number;
  /** last 7 days, oldest first, seconds */
  days: { label: string; seconds: number; today: boolean }[];
  /** a session is running now */
  running: boolean;
};

export type PillRow = { id: string; name: string; time: string; taken: boolean; late: boolean };

export type PillsSnapshot = {
  takenCount: number;
  totalCount: number;
  rows: PillRow[];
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
  const due = dailyFor(all, today);
  const rows: HabitRow[] = due.map((h) => {
    const s = stateOf(h, today, byKey.get(`${h.uuid}|${today}`) ?? null, today);
    return {
      id: h.uuid,
      name: h.name,
      icon: h.icon,
      color: h.color,
      state: isSuccess(h, s) ? 2 : s.status === 'partial' ? 1 : 0,
    };
  });
  const done = rows.filter((r) => r.state === 2).length;
  const todayIndex = isoWeekday(today) - 1;
  return {
    total: rows.length,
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
  return {
    dueCount: due.length,
    openCount: open.length,
    rows: open.slice(0, maxRows).map((t) => ({
      id: t.uuid,
      title: t.title,
      time: t.due_time ? t.due_time.slice(0, 5) : '',
      late: groupOf(t, today, clock) === 'ritardo',
    })),
    pending: [],
  };
}

export function calendarSnapshot(
  planner: PlannerRepo,
  now: Date = new Date(),
  defaultColor = '#4285F4',
): CalendarSnapshot {
  const today = localToday(now);
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const first = new Date(year, month - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month, 0).getDate();
  const gridStart = `${year}-${pad(month)}-01`;
  const gridEnd = `${year}-${pad(month)}-${pad(daysInMonth)}`;
  const inMonth = planner.visibleEventsInRange(gridStart, gridEnd);
  const withEvents = new Set<number>();
  for (const e of inMonth) {
    let d = e.date < gridStart ? gridStart : e.date;
    const last = e.endDate && e.endDate < gridEnd ? e.endDate : gridEnd;
    while (d <= last) {
      withEvents.add(Number(d.slice(8, 10)));
      d = addDays(d, 1);
    }
  }
  const cells: { day: number; today: boolean; hasEvent: boolean }[] = [];
  for (let i = 0; i < lead; i++) cells.push({ day: 0, today: false, hasEvent: false });
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      day: d,
      today: `${year}-${pad(month)}-${pad(d)}` === today,
      hasEvent: withEvents.has(d),
    });
  }
  while (cells.length % 7 !== 0) cells.push({ day: 0, today: false, hasEvent: false });
  const weeks: CalendarSnapshot['weeks'] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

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
    )
    .slice(0, 4);
  return {
    today,
    year,
    month,
    monthLabel: MONTHS[month - 1]!,
    weekdayLabels: WEEKDAYS,
    weeks,
    next: ahead.map((e) => ({
      id: e.uid,
      title: e.title,
      date: e.date,
      start: e.allDay ? '' : e.start.slice(0, 5),
      end: e.allDay ? '' : e.end.slice(0, 5),
      color: e.color ?? defaultColor,
    })),
  };
}

export function focusSnapshot(pomodoro: PomodoroRepo, now: Date = new Date()): FocusSnapshot {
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
  };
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
      taken: false,
      late: true,
    })),
    ...day.doses.map((d) => ({
      id: d.uuid,
      name: d.name,
      time: d.due_time.slice(0, 5),
      taken: d.status === 'taken',
      late: false,
    })),
  ];
  return {
    takenCount: day.doses.filter((d) => d.status === 'taken').length,
    totalCount: day.doses.length,
    rows: rows.slice(0, maxRows),
  };
}

/* ---------------- flashcards: a few random cards, the deck is chosen on the widget ---------------- */

export type WidgetDeck = { id: string; name: string; color: string };
export type WidgetCard = { id: string; deck: string; q: string; a: string };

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

const CARD_TEXT_MAX = 220;
const CARDS_PER_DECK = 10;
const DECKS_MAX = 4;

const clip = (text: string): string =>
  text.length > CARD_TEXT_MAX ? text.slice(0, CARD_TEXT_MAX - 1).trimEnd() + '…' : text;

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
        const q = plainText(c.question_desc);
        if (q === '') continue;
        pool.push({ id: c.uuid, deck: d.uuid, q: clip(q), a: clip(plainText(c.answer_desc)) });
      }
    }
    if (pool.length === 0) continue;
    decks.push({ id: d.uuid, name: d.name, color: d.color });
    cards.push(...shuffled(pool, random).slice(0, CARDS_PER_DECK));
  }
  const deckId = decks.some((d) => d.id === chosen) ? chosen : (decks[0]?.id ?? '');
  return { decks, deckId, cards, index: 0, showAnswer: false };
}

/* ---------------- projects ---------------- */

export type ProjectRow = { id: string; name: string; color: string; seconds: number };
export type ProjectsSnapshot = { activeCount: number; rows: ProjectRow[] };

/** The projects in progress (favourites first), with the time focused on each one (sub-projects included). */
export function projectsSnapshot(projects: ProjectsRepo, maxRows = 8): ProjectsSnapshot {
  const totals = projects.totals();
  const active = projects
    .all()
    .filter((p) => p.status === 'in_progress')
    .sort((a, b) => b.is_favorite - a.is_favorite);
  return {
    activeCount: active.length,
    rows: active.slice(0, maxRows).map((p) => ({
      id: p.uuid,
      name: p.name,
      color: p.color || '#8E8E93',
      seconds: totals.get(p.uuid) ?? 0,
    })),
  };
}

/* ---------------- the quick note ---------------- */

export type NoteSnapshot = { body: string };

const NOTE_WIDGET_MAX = 700;

export function noteSnapshot(notes: QuickNoteStore): NoteSnapshot {
  return { body: notes.read().trim().slice(0, NOTE_WIDGET_MAX) };
}
