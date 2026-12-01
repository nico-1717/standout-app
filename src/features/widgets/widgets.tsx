import {
  Button,
  Circle,
  Gauge,
  HStack,
  ProgressView,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  buttonStyle,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  lineLimit,
  monospacedDigit,
  padding,
  tint,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, createWidget } from 'expo-widgets';

import type { PomodoroActivityProps } from './activity';
import type {
  CalendarSnapshot,
  FocusSnapshot,
  HabitsSnapshot,
  PillsSnapshot,
  TodoSnapshot,
} from './snapshots';

/**
 * The home screen widgets (iOS). Each one is drawn with the same SwiftUI blocks as the rest of the app's
 * native UI, but runs in the widget's own small runtime: inside the `'widget'` functions there are no hooks,
 * no imports and nothing from outside the function, so every colour and helper is declared inside it.
 * The data comes from `snapshots.ts` (the app sends it with `updateSnapshot`); a tap opens the app.
 */

const emptyHabits: HabitsSnapshot = {
  total: 0,
  done: 0,
  rows: [],
  week: [],
  weekLabels: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  todayIndex: 0,
  pending: [],
};
const emptyTodo: TodoSnapshot = { dueCount: 0, openCount: 0, rows: [], pending: [] };
const emptyCalendar: CalendarSnapshot = {
  today: '',
  year: 2026,
  month: 1,
  monthLabel: '',
  weekdayLabels: ['M', 'T', 'W', 'T', 'F', 'S', 'S'],
  weeks: [],
  next: [],
};
const emptyFocus: FocusSnapshot = {
  todaySeconds: 0,
  days: ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label) => ({ label, seconds: 0, today: false })),
  running: false,
};
const emptyPills: PillsSnapshot = { takenCount: 0, totalCount: 0, rows: [] };

/* ---------------- habits: the ring (small) ---------------- */

const HabitsRing = (props: HabitsSnapshot, environment: { colorScheme?: 'light' | 'dark' }) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const green = '#30D158';
  const pct = props.total > 0 ? props.done / props.total : 0;
  return (
    <VStack
      spacing={6}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///habits'),
      ]}
    >
      <Gauge
        value={pct}
        modifiers={[gaugeStyle('circularCapacity'), tint(green), frame({ width: 84, height: 84 })]}
        currentValueLabel={
          <Text
            modifiers={[
              font({ size: 22, weight: 'bold', design: 'rounded' }),
              foregroundStyle(text),
            ]}
          >
            {`${props.done}/${props.total}`}
          </Text>
        }
      >
        <Text>Habits</Text>
      </Gauge>
      <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(sub)]}>
        {props.total === 0
          ? 'No habits today'
          : props.done === props.total
            ? 'All done'
            : 'Habits today'}
      </Text>
    </VStack>
  );
};

/* ---------------- habits: a list of today's habits (small, medium, large) ---------------- */

const HabitsList = (
  props: HabitsSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const track = dark ? '#38383A' : '#D1D1D6';
  const green = '#30D158';
  const family = environment.widgetFamily;
  const limit = family === 'systemLarge' ? 9 : family === 'systemMedium' ? 3 : 4;
  const rows = props.rows.slice(0, limit);
  const size = family === 'systemSmall' ? 12 : 14;
  return (
    <VStack
      alignment="leading"
      spacing={family === 'systemSmall' ? 5 : 8}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///habits'),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(green)]}>Habits</Text>
        <Spacer />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(sub)]}>
          {`${props.done}/${props.total}`}
        </Text>
      </HStack>
      {rows.map((r) => (
        <Button
          key={r.id}
          target={'h:' + r.id}
          modifiers={[buttonStyle('plain')]}
          onPress={() => {
            const done = r.state !== 2;
            const waiting = (props.pending ?? []).filter((a) => a.id !== r.id);
            const doneCount = props.rows.filter((x) =>
              x.id === r.id ? done : x.state === 2,
            ).length;
            return {
              rows: props.rows.map((x) => (x.id === r.id ? { ...x, state: done ? 2 : 0 } : x)),
              done: doneCount,
              pending: waiting.concat([{ id: r.id, done }]),
            } as never;
          }}
        >
          <HStack spacing={8}>
            <Circle
              modifiers={[
                frame({ width: 16, height: 16 }),
                foregroundStyle(r.state === 2 ? r.color : r.state === 1 ? r.color + '66' : track),
              ]}
            />
            <Text
              modifiers={[
                font({ size, weight: 'medium' }),
                foregroundStyle(r.state === 2 ? sub : text),
                lineLimit(1),
              ]}
            >
              {r.name}
            </Text>
            <Spacer />
          </HStack>
        </Button>
      ))}
      {rows.length === 0 ? (
        <Text modifiers={[font({ size: 13 }), foregroundStyle(sub)]}>Nothing to check today</Text>
      ) : null}
      <Spacer />
    </VStack>
  );
};

/* ---------------- habits: the week grid (large) ---------------- */

const HabitsWeek = (props: HabitsSnapshot, environment: { colorScheme?: 'light' | 'dark' }) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const track = dark ? '#38383A' : '#E5E5EA';
  const rows = props.week.slice(0, 8);
  return (
    <VStack
      alignment="leading"
      spacing={7}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///habits'),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 14, weight: 'bold' }), foregroundStyle('#30D158')]}>
          This week
        </Text>
        <Spacer />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(sub)]}>
          {`${props.done}/${props.total} today`}
        </Text>
      </HStack>
      <HStack spacing={0}>
        <Spacer />
        {props.weekLabels.map((d, i) => (
          <Text
            key={'d' + i}
            modifiers={[
              font({ size: 11, weight: i === props.todayIndex ? 'bold' : 'medium' }),
              foregroundStyle(i === props.todayIndex ? text : sub),
              frame({ width: 26 }),
            ]}
          >
            {d}
          </Text>
        ))}
      </HStack>
      {rows.map((h) => (
        <HStack key={h.id} spacing={0}>
          <Text
            modifiers={[font({ size: 13, weight: 'medium' }), foregroundStyle(text), lineLimit(1)]}
          >
            {h.name}
          </Text>
          <Spacer />
          {h.days.map((s, i) => (
            <ZStack key={h.id + i} modifiers={[frame({ width: 26, height: 22 })]}>
              <Circle
                modifiers={[
                  frame({ width: 16, height: 16 }),
                  foregroundStyle(
                    s === 2 ? h.color : s === 1 ? h.color + '66' : s === 3 ? 'clear' : track,
                  ),
                ]}
              />
            </ZStack>
          ))}
        </HStack>
      ))}
      {rows.length === 0 ? (
        <Text modifiers={[font({ size: 13 }), foregroundStyle(sub)]}>No habits yet</Text>
      ) : null}
      <Spacer />
    </VStack>
  );
};

/* ---------------- to do ---------------- */

const TodoList = (
  props: TodoSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const track = dark ? '#48484A' : '#C7C7CC';
  const blue = '#0A84FF';
  const red = '#FF453A';
  const family = environment.widgetFamily;
  const limit = family === 'systemLarge' ? 9 : family === 'systemMedium' ? 3 : 4;
  const rows = props.rows.slice(0, limit);
  return (
    <VStack
      alignment="leading"
      spacing={family === 'systemSmall' ? 5 : 8}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///todo'),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(blue)]}>To do</Text>
        <Spacer />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(sub)]}>
          {props.dueCount > 0 ? `${props.dueCount} due` : `${props.openCount} open`}
        </Text>
      </HStack>
      {rows.map((r) => (
        <Button
          key={r.id}
          target={'t:' + r.id}
          modifiers={[buttonStyle('plain')]}
          onPress={() => {
            const left = props.rows.filter((x) => x.id !== r.id);
            return {
              rows: left,
              openCount: Math.max(0, props.openCount - 1),
              dueCount: Math.max(0, props.dueCount - (r.late || r.time !== '' ? 1 : 0)),
              pending: (props.pending ?? [])
                .filter((a) => a.id !== r.id)
                .concat([{ id: r.id, done: true }]),
            } as never;
          }}
        >
          <HStack spacing={8}>
            <Circle
              modifiers={[frame({ width: 14, height: 14 }), foregroundStyle(r.late ? red : track)]}
            />
            <Text
              modifiers={[
                font({ size: family === 'systemSmall' ? 12 : 14, weight: 'medium' }),
                foregroundStyle(text),
                lineLimit(1),
              ]}
            >
              {r.title}
            </Text>
            <Spacer />
            {r.time !== '' && family !== 'systemSmall' ? (
              <Text modifiers={[font({ size: 12 }), foregroundStyle(r.late ? red : sub)]}>
                {r.time}
              </Text>
            ) : null}
          </HStack>
        </Button>
      ))}
      {rows.length === 0 ? (
        <Text modifiers={[font({ size: 13 }), foregroundStyle(sub)]}>All clear</Text>
      ) : null}
      <Spacer />
    </VStack>
  );
};

/* ---------------- calendar: month on the left, next events on the right (like Google Calendar) ---------------- */

const CalendarNext = (
  props: CalendarSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const blue = '#4285F4';
  const large = environment.widgetFamily === 'systemLarge';
  const cell = large ? 32 : 17;
  const grid = (
    <VStack spacing={large ? 6 : 1}>
      <Text modifiers={[font({ size: large ? 16 : 12, weight: 'bold' }), foregroundStyle(text)]}>
        {props.monthLabel}
      </Text>
      <HStack spacing={0}>
        {props.weekdayLabels.map((d, i) => (
          <Text
            key={'w' + i}
            modifiers={[
              font({ size: large ? 11 : 8, weight: 'medium' }),
              foregroundStyle(sub),
              frame({ width: cell }),
            ]}
          >
            {d}
          </Text>
        ))}
      </HStack>
      {props.weeks.map((w, wi) => (
        <HStack key={'r' + wi} spacing={0}>
          {w.map((c, ci) => (
            <ZStack
              key={'c' + wi + ci}
              modifiers={[frame({ width: cell, height: large ? 30 : 15 })]}
            >
              {c.today ? (
                <Circle
                  modifiers={[
                    frame({ width: large ? 26 : 14, height: large ? 26 : 14 }),
                    foregroundStyle(blue),
                  ]}
                />
              ) : null}
              {c.day > 0 ? (
                <Text
                  modifiers={[
                    font({ size: large ? 13 : 9, weight: c.today ? 'bold' : 'regular' }),
                    foregroundStyle(c.today ? '#FFFFFF' : text),
                  ]}
                >
                  {String(c.day)}
                </Text>
              ) : null}
            </ZStack>
          ))}
        </HStack>
      ))}
    </VStack>
  );
  const events = (
    <VStack alignment="leading" spacing={large ? 8 : 6}>
      {props.next.slice(0, large ? 4 : 3).map((e) => (
        <HStack key={e.id} spacing={6}>
          <RoundedRectangle
            cornerRadius={2}
            modifiers={[frame({ width: 3, height: large ? 30 : 26 }), foregroundStyle(e.color)]}
          />
          <VStack alignment="leading" spacing={1}>
            <Text
              modifiers={[
                font({ size: 12, weight: 'semibold' }),
                foregroundStyle(text),
                lineLimit(1),
              ]}
            >
              {e.title}
            </Text>
            <Text modifiers={[font({ size: 10 }), foregroundStyle(sub), lineLimit(1)]}>
              {(e.date === props.today ? 'Today' : e.date.slice(5)) +
                (e.start ? ' · ' + e.start : '')}
            </Text>
          </VStack>
        </HStack>
      ))}
      {props.next.length === 0 ? (
        <Text modifiers={[font({ size: 12 }), foregroundStyle(sub)]}>No events soon</Text>
      ) : null}
    </VStack>
  );
  return large ? (
    <VStack
      alignment="leading"
      spacing={10}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///planner'),
      ]}
    >
      {grid}
      {events}
      <Spacer />
    </VStack>
  ) : (
    <HStack
      alignment="top"
      spacing={12}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///planner'),
      ]}
    >
      {grid}
      {events}
      <Spacer />
    </HStack>
  );
};

/* ---------------- focused time: the last 7 days ---------------- */

const FocusWeek = (props: FocusSnapshot, environment: { colorScheme?: 'light' | 'dark' }) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const track = dark ? '#2C2C2E' : '#EFEFF4';
  const orange = '#FF9F0A';
  const minutes = (s: number) => Math.round(s / 60);
  const label = (s: number) => {
    const m = minutes(s);
    return m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm' : m + 'm';
  };
  const peak = Math.max(1200, ...props.days.map((d) => minutes(d.seconds) * 60));
  const top = peak <= 1200 ? 20 : peak <= 2400 ? 40 : Math.ceil(peak / 1200) * 20;
  const tall = 70;
  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///pomodoro'),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(orange)]}>Today</Text>
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(text)]}>
          {label(props.todaySeconds)}
        </Text>
        <Spacer />
        <Text modifiers={[font({ size: 11, weight: 'medium' }), foregroundStyle(sub)]}>
          Last 7 days
        </Text>
      </HStack>
      <HStack alignment="bottom" spacing={0}>
        {props.days.map((d, i) => (
          <VStack key={'f' + i} spacing={4} modifiers={[frame({ maxWidth: 1000 })]}>
            <ZStack modifiers={[frame({ width: 20, height: tall, alignment: 'bottom' })]}>
              <RoundedRectangle
                cornerRadius={4}
                modifiers={[frame({ width: 20, height: tall }), foregroundStyle(track)]}
              />
              <RoundedRectangle
                cornerRadius={4}
                modifiers={[
                  frame({
                    width: 20,
                    height: Math.max(3, Math.min(tall, (minutes(d.seconds) / top) * tall)),
                  }),
                  foregroundStyle(d.today ? orange : orange + '99'),
                ]}
              />
            </ZStack>
            <Text
              modifiers={[
                font({ size: 10, weight: d.today ? 'bold' : 'medium' }),
                foregroundStyle(d.today ? text : sub),
              ]}
            >
              {d.label}
            </Text>
          </VStack>
        ))}
        <VStack alignment="trailing" spacing={0}>
          <Text modifiers={[font({ size: 9 }), foregroundStyle(sub)]}>{top + 'm'}</Text>
          <Spacer />
          <Text modifiers={[font({ size: 9 }), foregroundStyle(sub)]}>0m</Text>
          <Spacer modifiers={[frame({ height: 14 })]} />
        </VStack>
      </HStack>
    </VStack>
  );
};

/* ---------------- pills ---------------- */

const PillsToday = (
  props: PillsSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const teal = '#40C8E0';
  const red = '#FF453A';
  const green = '#30D158';
  const family = environment.widgetFamily;
  const rows = props.rows.filter((r) => !r.taken).slice(0, family === 'systemSmall' ? 3 : 4);
  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///pills'),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(teal)]}>Pills</Text>
        <Spacer />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(sub)]}>
          {`${props.takenCount}/${props.totalCount}`}
        </Text>
      </HStack>
      {rows.map((r) => (
        <HStack key={r.id} spacing={6}>
          <Text
            modifiers={[
              font({ size: 12, weight: 'semibold' }),
              foregroundStyle(r.late ? red : sub),
              frame({ width: 40 }),
            ]}
          >
            {r.time}
          </Text>
          <Text
            modifiers={[font({ size: 13, weight: 'medium' }), foregroundStyle(text), lineLimit(1)]}
          >
            {r.name}
          </Text>
          <Spacer />
        </HStack>
      ))}
      {rows.length === 0 ? (
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(green)]}>
          {props.totalCount > 0 ? 'All taken' : 'No pills today'}
        </Text>
      ) : null}
      <Spacer />
    </VStack>
  );
};

/* ---------------- start a Pomodoro ---------------- */

const PomodoroStart = (props: FocusSnapshot, environment: { colorScheme?: 'light' | 'dark' }) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const orange = '#FF9F0A';
  const m = Math.round(props.todaySeconds / 60);
  return (
    <VStack
      spacing={8}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///pomodoro'),
      ]}
    >
      <ZStack modifiers={[frame({ width: 64, height: 64 })]}>
        <Circle modifiers={[frame({ width: 64, height: 64 }), foregroundStyle(orange)]} />
        <Text modifiers={[font({ size: 24, weight: 'bold' }), foregroundStyle('#FFFFFF')]}>▶</Text>
      </ZStack>
      <Text modifiers={[font({ size: 14, weight: 'bold' }), foregroundStyle(text)]}>
        {props.running ? 'Running' : 'Start focus'}
      </Text>
      <Text modifiers={[font({ size: 11 }), foregroundStyle(sub)]}>
        {m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm today' : m + 'm today'}
      </Text>
    </VStack>
  );
};

/* ---------------- the widgets the app can offer ---------------- */

export const habitsRingWidget = createWidget<HabitsSnapshot>('HabitsRing', HabitsRing, emptyHabits);
export const habitsListWidget = createWidget<HabitsSnapshot>('HabitsList', HabitsList, emptyHabits);
export const habitsWeekWidget = createWidget<HabitsSnapshot>('HabitsWeek', HabitsWeek, emptyHabits);
export const todoListWidget = createWidget<TodoSnapshot>('TodoList', TodoList, emptyTodo);
export const calendarNextWidget = createWidget<CalendarSnapshot>(
  'CalendarNext',
  CalendarNext,
  emptyCalendar,
);
export const focusWeekWidget = createWidget<FocusSnapshot>('FocusWeek', FocusWeek, emptyFocus);
export const pillsTodayWidget = createWidget<PillsSnapshot>('PillsToday', PillsToday, emptyPills);
export const pomodoroStartWidget = createWidget<FocusSnapshot>(
  'PomodoroStart',
  PomodoroStart,
  emptyFocus,
);

/* ---------------- the running Pomodoro on the lock screen and in the Dynamic Island ---------------- */

const PomodoroActivity = (
  props: PomodoroActivityProps,
  environment: { colorScheme?: 'light' | 'dark'; isStale?: boolean },
) => {
  'widget';
  const orange = props.kind === 'break' ? '#30D158' : '#FF9F0A';
  const done = environment.isStale === true && props.kind !== 'stopwatch';
  const range = {
    lower: new Date(props.kind === 'stopwatch' ? props.anchorMs : props.startMs),
    upper: new Date(props.kind === 'stopwatch' ? props.anchorMs + 36000000 : props.anchorMs),
  };
  const counts = props.kind !== 'stopwatch';
  // while paused (or when time is up) the clock is plain text: a running timer would keep going
  const clockText = done ? '00:00' : props.clockText;
  const timer =
    props.paused || done ? (
      <Text
        modifiers={[
          font({ size: 34, weight: 'bold', design: 'rounded' }),
          foregroundStyle(orange),
          monospacedDigit(),
        ]}
      >
        {clockText}
      </Text>
    ) : (
      <Text
        timerInterval={range}
        countsDown={counts}
        modifiers={[
          font({ size: 34, weight: 'bold', design: 'rounded' }),
          foregroundStyle(orange),
          monospacedDigit(),
          frame({ maxWidth: 150, alignment: 'leading' }),
        ]}
      />
    );
  const small = (size: number) =>
    props.paused || done ? (
      <Text
        modifiers={[font({ size, weight: 'semibold' }), foregroundStyle(orange), monospacedDigit()]}
      >
        {clockText}
      </Text>
    ) : (
      <Text
        timerInterval={range}
        countsDown={counts}
        modifiers={[
          font({ size, weight: 'semibold' }),
          foregroundStyle(orange),
          monospacedDigit(),
          frame({ width: 52 }),
        ]}
      />
    );
  const label = done ? props.doneText : props.paused ? props.pausedText : props.title;
  return {
    banner: (
      <VStack
        alignment="leading"
        spacing={6}
        modifiers={[padding({ all: 14 }), widgetURL('standout:///pomodoro')]}
      >
        <HStack>
          <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(orange)]}>
            {label}
          </Text>
          <Spacer />
          <Text modifiers={[font({ size: 12 }), foregroundStyle('secondary')]}>
            {props.subtitle}
          </Text>
        </HStack>
        {timer}
        {props.kind !== 'stopwatch' && !props.paused && !done ? (
          <ProgressView timerInterval={range} countsDown={false} modifiers={[tint(orange)]} />
        ) : null}
      </VStack>
    ),
    compactLeading: (
      <Circle modifiers={[frame({ width: 14, height: 14 }), foregroundStyle(orange)]} />
    ),
    compactTrailing: small(14),
    minimal: <Circle modifiers={[frame({ width: 14, height: 14 }), foregroundStyle(orange)]} />,
    expandedLeading: (
      <Text
        modifiers={[
          font({ size: 13, weight: 'bold' }),
          foregroundStyle(orange),
          padding({ leading: 6 }),
        ]}
      >
        {label}
      </Text>
    ),
    expandedTrailing: small(20),
    expandedBottom: (
      <Text modifiers={[font({ size: 12 }), foregroundStyle('secondary')]}>{props.subtitle}</Text>
    ),
  };
};

export const pomodoroActivity = createLiveActivity<PomodoroActivityProps>(
  'PomodoroActivity',
  PomodoroActivity,
);
