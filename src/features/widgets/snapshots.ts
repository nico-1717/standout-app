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
import type { PlannerRepo } from '@/features/planner/repo';
import type { PillsRepo } from '@/features/pills/repo';
import type { PomodoroRepo } from '@/features/pomodoro/repo';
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
