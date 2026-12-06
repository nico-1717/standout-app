import {
  Button,
  Circle,
  Gauge,
  HStack,
  Image,
  Link,
  ProgressView,
  Rectangle,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  ZStack,
} from '@expo/ui/swift-ui';
import {
  background,
  buttonStyle,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  italic,
  lineLimit,
  monospacedDigit,
  padding,
  shapes,
  strikethrough,
  tint,
  underline,
  widgetURL,
} from '@expo/ui/swift-ui/modifiers';
import { createLiveActivity, createWidget } from 'expo-widgets';

import type { PomodoroActivityProps } from './activity';
import type {
  CalendarSnapshot,
  FlashcardsSnapshot,
  FocusSnapshot,
  HabitsSnapshot,
  NoteSnapshot,
  PillsSnapshot,
  ProjectsSnapshot,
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
  projects: [],
};
const emptyPills: PillsSnapshot = { takenCount: 0, totalCount: 0, rows: [], pending: [] };
const emptyFlashcards: FlashcardsSnapshot = {
  decks: [],
  deckId: '',
  cards: [],
  index: 0,
  showAnswer: false,
};
const emptyProjects: ProjectsSnapshot = { planned: false, groups: [], pending: [] };
const emptyNote: NoteSnapshot = { body: '' };

/* ---------------- habits: the ring (small) ---------------- */

const HabitsRing = (
  props: HabitsSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const green = '#30D158';
  const pct = props.total > 0 ? props.done / props.total : 0;
  if (environment.widgetFamily === 'accessoryCircular') {
    return (
      <Gauge
        value={pct}
        modifiers={[gaugeStyle('circularCapacity'), widgetURL('standout:///habits')]}
        currentValueLabel={<Text>{`${props.done}/${props.total}`}</Text>}
      >
        <Text>Habits</Text>
      </Gauge>
    );
  }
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

/* ---------------- habits: every habit of today with its icon and a big button to tick it ---------------- */

const HabitsList = (
  props: HabitsSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const track = dark ? '#3A3A3C' : '#E5E5EA';
  const green = '#30D158';
  const family = environment.widgetFamily;
  const small = family === 'systemSmall';
  const perColumn = family === 'systemLarge' ? 7 : 3;
  const columns = small ? 1 : 2;
  const shown = props.rows.slice(0, perColumn * columns);
  const more = props.rows.length - shown.length;
  const check = family === 'systemLarge' ? 30 : 24;
  const row = (r: HabitsSnapshot['rows'][number]) => (
    <Button
      key={r.id}
      target={'h:' + r.id}
      modifiers={[buttonStyle('plain')]}
      onPress={() => {
        const done = r.state !== 2;
        const waiting = (props.pending ?? []).filter((a) => a.id !== r.id);
        const doneCount = props.rows.filter(
          (x) => !x.period && (x.id === r.id ? done : x.state === 2),
        ).length;
        return {
          rows: props.rows.map((x) =>
            x.id === r.id
              ? { ...x, state: done ? 2 : 0, streak: Math.max(0, x.streak + (done ? 1 : -1)) }
              : x,
          ),
          done: doneCount,
          pending: waiting.concat([{ id: r.id, done }]),
        } as never;
      }}
    >
      <HStack
        spacing={6}
        modifiers={[frame({ maxWidth: 10000, minHeight: check + 4, maxHeight: check + 4 })]}
      >
        <Text modifiers={[font({ size: small ? 16 : 18 })]}>{r.icon || '•'}</Text>
        <VStack alignment="leading" spacing={0}>
          <Text
            modifiers={[
              font({ size: small ? 12 : 13, weight: 'semibold' }),
              foregroundStyle(r.state === 2 ? sub : text),
              lineLimit(1),
            ]}
          >
            {r.name}
          </Text>
          {r.period ? (
            <Text
              modifiers={[font({ size: 10, weight: 'medium' }), foregroundStyle(sub), lineLimit(1)]}
            >
              {`${r.period.base + (r.state === 2 ? 1 : 0)}/${r.period.target} ${r.period.kind === 'weekly' ? 'this week' : 'this month'}`}
            </Text>
          ) : null}
        </VStack>
        <Spacer />
        {r.streak > 0 && !small ? (
          <Text
            modifiers={[
              font({ size: 11, weight: 'bold' }),
              foregroundStyle(r.state === 2 ? '#FF9F0A' : sub),
              padding({ horizontal: 6, vertical: 2 }),
              background(r.state === 2 ? '#FF9F0A33' : track, shapes.capsule()),
              lineLimit(1),
            ]}
          >
            {`🔥${r.streak}${r.period ? (r.period.kind === 'weekly' ? 'w' : 'm') : ''}`}
          </Text>
        ) : null}
        <ZStack modifiers={[frame({ width: check + 6, height: check + 6 })]}>
          {r.state === 2 ? (
            <Circle
              modifiers={[
                frame({ width: check + 6, height: check + 6 }),
                foregroundStyle(r.color + '40'),
              ]}
            />
          ) : null}
          <Circle
            modifiers={[
              frame({ width: check, height: check }),
              foregroundStyle(r.state === 2 ? r.color : r.state === 1 ? r.color + '66' : track),
            ]}
          />
          <Text
            modifiers={[
              font({ size: check * 0.5, weight: 'heavy' }),
              foregroundStyle(r.state === 2 ? '#FFFFFF' : sub),
            ]}
          >
            ✓
          </Text>
        </ZStack>
      </HStack>
    </Button>
  );
  const column = (from: number) => (
    <VStack spacing={4} modifiers={[frame({ maxWidth: 10000 })]}>
      {shown.slice(from, from + perColumn).map(row)}
      <Spacer />
    </VStack>
  );
  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///habits'),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(green)]}>Habits</Text>
        <Spacer />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(sub)]}>
          {more > 0 ? `${props.done}/${props.total} · +${more}` : `${props.done}/${props.total}`}
        </Text>
      </HStack>
      {shown.length === 0 ? (
        <Text modifiers={[font({ size: 13 }), foregroundStyle(sub)]}>Nothing to check today</Text>
      ) : columns === 1 ? (
        column(0)
      ) : (
        <HStack alignment="top" spacing={14}>
          {column(0)}
          {column(perColumn)}
        </HStack>
      )}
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
  if (family === 'accessoryRectangular' || family === 'accessoryInline') {
    const open = props.rows.filter((r) => !r.done);
    const first = props.rows.slice(0, 2);
    if (family === 'accessoryInline') {
      return (
        <Text modifiers={[widgetURL('standout:///todo')]}>
          {open.length > 0 ? `To do: ${open[0]!.title}` : 'To do: all clear'}
        </Text>
      );
    }
    return (
      <VStack alignment="leading" spacing={2} modifiers={[widgetURL('standout:///todo')]}>
        <Text modifiers={[font({ size: 13, weight: 'bold' })]}>
          {props.dueCount > 0 ? `To do · ${props.dueCount} due` : `To do · ${props.openCount} open`}
        </Text>
        {first.map((r) => (
          <Text
            key={r.id}
            modifiers={[
              font({ size: 12 }),
              strikethrough({ isActive: r.done, pattern: 'solid' }),
              lineLimit(1),
            ]}
          >
            {r.title}
          </Text>
        ))}
        {first.length === 0 ? <Text modifiers={[font({ size: 12 })]}>All clear</Text> : null}
      </VStack>
    );
  }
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
            // ticked: it stays in the list, crossed out (a second tap brings it back)
            const done = !r.done;
            const step = done ? -1 : 1;
            return {
              rows: props.rows.map((x) => (x.id === r.id ? { ...x, done } : x)),
              openCount: Math.max(0, props.openCount + step),
              dueCount: Math.max(0, props.dueCount + (r.late || r.time !== '' ? step : 0)),
              pending: (props.pending ?? [])
                .filter((a) => a.id !== r.id)
                .concat([{ id: r.id, done }]),
            } as never;
          }}
        >
          <HStack spacing={8} modifiers={[frame({ maxWidth: 10000 })]}>
            <ZStack modifiers={[frame({ width: 18, height: 18 })]}>
              <Circle
                modifiers={[
                  frame({ width: 18, height: 18 }),
                  foregroundStyle(r.done ? blue : r.late ? red : track),
                ]}
              />
              {r.done ? (
                <Text modifiers={[font({ size: 10, weight: 'heavy' }), foregroundStyle('#FFFFFF')]}>
                  ✓
                </Text>
              ) : (
                <Circle
                  modifiers={[
                    frame({ width: 14, height: 14 }),
                    foregroundStyle(dark ? '#1C1C1E' : '#FFFFFF'),
                  ]}
                />
              )}
            </ZStack>
            <Text
              modifiers={[
                font({ size: family === 'systemSmall' ? 12 : 14, weight: 'medium' }),
                foregroundStyle(r.done ? sub : text),
                strikethrough({ isActive: r.done, pattern: 'solid' }),
                lineLimit(1),
              ]}
            >
              {r.title}
            </Text>
            <Spacer />
            {r.time !== '' && !r.done && family !== 'systemSmall' ? (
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
  const family = environment.widgetFamily;
  if (family === 'accessoryInline' || family === 'accessoryRectangular') {
    const e = props.next[0];
    const when = e ? (e.start !== '' ? e.start : 'all day') : '';
    if (family === 'accessoryInline') {
      return (
        <Text modifiers={[widgetURL('standout:///planner')]}>
          {e ? `${when} ${e.title}` : 'No events'}
        </Text>
      );
    }
    return (
      <VStack alignment="leading" spacing={2} modifiers={[widgetURL('standout:///planner')]}>
        <Text modifiers={[font({ size: 13, weight: 'bold' })]}>{props.monthLabel}</Text>
        {props.next.slice(0, 2).map((x) => (
          <Text key={x.id} modifiers={[font({ size: 12 }), lineLimit(1)]}>
            {`${x.start !== '' ? x.start : 'all day'} ${x.title}`}
          </Text>
        ))}
        {props.next.length === 0 ? <Text modifiers={[font({ size: 12 })]}>No events</Text> : null}
      </VStack>
    );
  }
  const large = family === 'systemLarge';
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
  const round = large ? 30 : 26;
  const actions = (
    <HStack spacing={8}>
      <Link destination="standout:///planner?smart=mic">
        <ZStack modifiers={[frame({ width: round, height: round })]}>
          <Circle
            modifiers={[frame({ width: round, height: round }), foregroundStyle(blue + '26')]}
          />
          <Image systemName="mic.fill" size={round * 0.45} color={blue} />
        </ZStack>
      </Link>
      <Link destination="standout:///planner?smart=type">
        <ZStack modifiers={[frame({ width: round, height: round })]}>
          <Circle modifiers={[frame({ width: round, height: round }), foregroundStyle(blue)]} />
          <Image systemName="plus" size={round * 0.5} color="#FFFFFF" />
        </ZStack>
      </Link>
    </HStack>
  );
  const events = (
    <VStack alignment="leading" spacing={large ? 8 : 5} modifiers={[frame({ maxWidth: 10000 })]}>
      <HStack>
        <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(sub)]}>
          {large ? 'NEXT EVENTS' : 'NEXT'}
        </Text>
        <Spacer />
        {actions}
      </HStack>
      {props.next.slice(0, large ? 4 : 3).map((e) => (
        <HStack key={e.id} spacing={6}>
          <RoundedRectangle
            cornerRadius={2}
            modifiers={[frame({ width: 3, height: large ? 30 : 24 }), foregroundStyle(e.color)]}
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
    </HStack>
  );
};

/* ---------------- focused time: the last 7 days (small and medium) ---------------- */

const FocusWeek = (
  props: FocusSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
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
  const family = environment.widgetFamily;
  if (family === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" spacing={2} modifiers={[widgetURL('standout:///pomodoro')]}>
        <Text modifiers={[font({ size: 13, weight: 'bold' })]}>Focus today</Text>
        <Text modifiers={[font({ size: 18, weight: 'bold' })]}>{label(props.todaySeconds)}</Text>
        <Text modifiers={[font({ size: 11 })]}>
          {label(props.days.reduce((n, d) => n + d.seconds, 0)) + ' this week'}
        </Text>
      </VStack>
    );
  }
  const small = family === 'systemSmall';
  const peak = Math.max(1200, ...props.days.map((d) => minutes(d.seconds) * 60));
  const top = peak <= 1200 ? 20 : peak <= 2400 ? 40 : Math.ceil(peak / 1200) * 20;
  const tall = small ? 64 : 70;
  const bar = small ? 11 : 20;
  return (
    <VStack
      alignment="leading"
      spacing={small ? 4 : 6}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///pomodoro'),
      ]}
    >
      {small ? (
        <VStack alignment="leading" spacing={0}>
          <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(orange)]}>
            Focus today
          </Text>
          <Text
            modifiers={[
              font({ size: 20, weight: 'bold', design: 'rounded' }),
              foregroundStyle(text),
            ]}
          >
            {label(props.todaySeconds)}
          </Text>
        </VStack>
      ) : (
        <HStack>
          <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(orange)]}>
            Today
          </Text>
          <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(text)]}>
            {label(props.todaySeconds)}
          </Text>
          <Spacer />
          <Text modifiers={[font({ size: 11, weight: 'medium' }), foregroundStyle(sub)]}>
            Last 7 days
          </Text>
        </HStack>
      )}
      <Spacer />
      <HStack alignment="bottom" spacing={0}>
        {props.days.map((d, i) => (
          <VStack key={'f' + i} spacing={3} modifiers={[frame({ maxWidth: 1000 })]}>
            <ZStack modifiers={[frame({ width: bar, height: tall, alignment: 'bottom' })]}>
              <RoundedRectangle
                cornerRadius={bar / 4}
                modifiers={[frame({ width: bar, height: tall }), foregroundStyle(track)]}
              />
              <RoundedRectangle
                cornerRadius={bar / 4}
                modifiers={[
                  frame({
                    width: bar,
                    height: Math.max(3, Math.min(tall, (minutes(d.seconds) / top) * tall)),
                  }),
                  foregroundStyle(d.today ? orange : orange + '99'),
                ]}
              />
            </ZStack>
            <Text
              modifiers={[
                font({ size: small ? 9 : 10, weight: d.today ? 'bold' : 'medium' }),
                foregroundStyle(d.today ? text : sub),
              ]}
            >
              {d.label}
            </Text>
          </VStack>
        ))}
        {small ? null : (
          <VStack alignment="trailing" spacing={0}>
            <Text modifiers={[font({ size: 9 }), foregroundStyle(sub)]}>{top + 'm'}</Text>
            <Spacer />
            <Text modifiers={[font({ size: 9 }), foregroundStyle(sub)]}>0m</Text>
            <Spacer modifiers={[frame({ height: 14 })]} />
          </VStack>
        )}
      </HStack>
    </VStack>
  );
};

/* ---------------- pills: taken and skipped right from the widget ---------------- */

const PillsToday = (
  props: PillsSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const chip = dark ? '#3A3A3C' : '#E5E5EA';
  const teal = '#40C8E0';
  const red = '#FF453A';
  const green = '#30D158';
  const family = environment.widgetFamily;
  const small = family === 'systemSmall';
  const rows = props.rows.slice(0, family === 'systemLarge' ? 7 : 3);
  const size = small ? 24 : 30;
  const mark = (r: PillsSnapshot['rows'][number], status: 'pending' | 'taken' | 'skipped') => {
    const before = r.status;
    const counts = !r.late;
    const taken =
      props.takenCount +
      (counts && status === 'taken' && before !== 'taken' ? 1 : 0) -
      (counts && before === 'taken' && status !== 'taken' ? 1 : 0);
    return {
      rows: props.rows.map((x) => (x.id === r.id ? { ...x, status } : x)),
      takenCount: Math.max(0, taken),
      pending: (props.pending ?? [])
        .filter((a) => a.id !== r.id)
        .concat([{ id: r.id, status, at: Date.now() }]),
    } as never;
  };
  return (
    <VStack
      alignment="leading"
      spacing={small ? 5 : 7}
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
        <HStack key={r.id} spacing={6} modifiers={[frame({ maxWidth: 10000 })]}>
          <VStack alignment="leading" spacing={0}>
            <Text
              modifiers={[
                font({ size: small ? 12 : 13, weight: 'semibold' }),
                foregroundStyle(r.status === 'pending' ? text : sub),
                strikethrough({ isActive: r.status === 'skipped', pattern: 'solid' }),
                lineLimit(1),
              ]}
            >
              {r.name}
            </Text>
            <Text
              modifiers={[
                font({ size: 11, weight: 'medium' }),
                foregroundStyle(r.late && r.status === 'pending' ? red : sub),
              ]}
            >
              {r.status === 'taken'
                ? r.time + ' · taken'
                : r.status === 'skipped'
                  ? r.time + ' · skipped'
                  : r.time}
            </Text>
          </VStack>
          <Spacer />
          {r.status === 'pending' ? (
            <HStack spacing={6}>
              <Button
                target={'s:' + r.id}
                modifiers={[buttonStyle('plain')]}
                onPress={() => mark(r, 'skipped')}
              >
                <ZStack modifiers={[frame({ width: size + 6, height: size + 6 })]}>
                  <Circle
                    modifiers={[frame({ width: size, height: size }), foregroundStyle(chip)]}
                  />
                  <Text
                    modifiers={[font({ size: size * 0.42, weight: 'heavy' }), foregroundStyle(sub)]}
                  >
                    ✕
                  </Text>
                </ZStack>
              </Button>
              <Button
                target={'k:' + r.id}
                modifiers={[buttonStyle('plain')]}
                onPress={() => mark(r, 'taken')}
              >
                <ZStack modifiers={[frame({ width: size + 6, height: size + 6 })]}>
                  <Circle
                    modifiers={[
                      frame({ width: size, height: size }),
                      foregroundStyle(green + '88'),
                    ]}
                  />
                  <Circle
                    modifiers={[
                      frame({ width: size - 5, height: size - 5 }),
                      foregroundStyle(dark ? '#1C1C1E' : '#FFFFFF'),
                    ]}
                  />
                </ZStack>
              </Button>
            </HStack>
          ) : (
            <Button
              target={'u:' + r.id}
              modifiers={[buttonStyle('plain')]}
              onPress={() => mark(r, 'pending')}
            >
              <ZStack modifiers={[frame({ width: size + 6, height: size + 6 })]}>
                {r.status === 'taken' ? (
                  <Circle
                    modifiers={[
                      frame({ width: size + 6, height: size + 6 }),
                      foregroundStyle(green + '40'),
                    ]}
                  />
                ) : null}
                <Circle
                  modifiers={[
                    frame({ width: size, height: size }),
                    foregroundStyle(r.status === 'taken' ? green : chip),
                  ]}
                />
                <Text
                  modifiers={[
                    font({ size: size * 0.48, weight: 'heavy' }),
                    foregroundStyle(r.status === 'taken' ? '#FFFFFF' : sub),
                  ]}
                >
                  {r.status === 'taken' ? '✓' : '✕'}
                </Text>
              </ZStack>
            </Button>
          )}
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

/* ---------------- start a Pomodoro: pick the project, the app opens and starts the focus ---------------- */

const PomodoroStart = (
  props: FocusSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const orange = '#FF9F0A';
  const small = environment.widgetFamily !== 'systemMedium';
  const m = Math.round(props.todaySeconds / 60);
  const today = m >= 60 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm today' : m + 'm today';
  const projects = (props.projects ?? []).slice(0, small ? 3 : 4);
  const go = (project: string) =>
    'standout:///pomodoro?auto=now' + (project ? '&project=' + project : '');
  const projectRow = (p: { id: string; name: string; color: string }) => (
    <Link key={p.id} destination={go(p.id)}>
      <HStack
        spacing={6}
        modifiers={[
          frame({ maxWidth: 10000, minHeight: small ? 26 : 28, maxHeight: small ? 26 : 28 }),
          padding({ horizontal: 8 }),
          background(p.color + '26', shapes.capsule()),
        ]}
      >
        <Circle modifiers={[frame({ width: 8, height: 8 }), foregroundStyle(p.color)]} />
        <Text
          modifiers={[
            font({ size: small ? 12 : 13, weight: 'semibold' }),
            foregroundStyle(text),
            lineLimit(1),
          ]}
        >
          {p.name}
        </Text>
        <Spacer />
        <Image systemName="play.fill" size={10} color={p.color} />
      </HStack>
    </Link>
  );
  const bigStart = (d: number) => (
    <Link destination={go('')}>
      <ZStack modifiers={[frame({ width: d, height: d })]}>
        <Circle modifiers={[frame({ width: d, height: d }), foregroundStyle(orange)]} />
        <Image systemName="play.fill" size={d * 0.4} color="#FFFFFF" />
      </ZStack>
    </Link>
  );
  if (small) {
    return (
      <VStack
        alignment="leading"
        spacing={5}
        modifiers={[
          containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
          widgetURL('standout:///pomodoro'),
        ]}
      >
        <HStack>
          <VStack alignment="leading" spacing={0}>
            <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(orange)]}>
              {props.running ? 'Running' : 'Focus'}
            </Text>
            <Text modifiers={[font({ size: 11 }), foregroundStyle(sub)]}>{today}</Text>
          </VStack>
          <Spacer />
          {bigStart(projects.length > 0 ? 32 : 0)}
        </HStack>
        {projects.length > 0 ? (
          projects.map(projectRow)
        ) : (
          <VStack spacing={6} modifiers={[frame({ maxWidth: 10000 })]}>
            {bigStart(60)}
            <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(text)]}>
              Start focus
            </Text>
          </VStack>
        )}
        <Spacer />
      </VStack>
    );
  }
  return (
    <HStack
      spacing={14}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///pomodoro'),
      ]}
    >
      <VStack spacing={6}>
        {bigStart(64)}
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(text)]}>
          {props.running ? 'Running' : 'Start focus'}
        </Text>
        <Text modifiers={[font({ size: 11 }), foregroundStyle(sub)]}>{today}</Text>
      </VStack>
      <VStack alignment="leading" spacing={5} modifiers={[frame({ maxWidth: 10000 })]}>
        <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle(sub)]}>FOCUS ON</Text>
        {projects.map(projectRow)}
        {projects.length === 0 ? (
          <Text modifiers={[font({ size: 12 }), foregroundStyle(sub)]}>No projects yet</Text>
        ) : null}
        <Spacer />
      </VStack>
    </HStack>
  );
};

/* ---------------- flashcards: a random card, with its formatting; "Show answer" opens the answer below ---------------- */

const Flashcards = (
  props: FlashcardsSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const chipOff = dark ? '#2C2C2E' : '#EFEFF4';
  const line = dark ? '#38383A' : '#E5E5EA';
  const family = environment.widgetFamily;
  const small = family === 'systemSmall';
  const large = family === 'systemLarge';
  const list = props.cards.filter((c) => c.deck === props.deckId);
  const card = list.length > 0 ? list[props.index % list.length] : undefined;
  const deck = props.decks.find((d) => d.id === props.deckId);
  const accent = deck ? deck.color : '#8E8E93';
  const chips = props.decks.slice(0, large ? 4 : 3);
  const size = small ? 13 : large ? 17 : 14;
  const rich = (
    lines: FlashcardsSnapshot['cards'][number]['q'],
    color: string,
    weight: 'regular' | 'semibold',
    maxLines: number,
  ) => (
    <VStack
      alignment="leading"
      spacing={2}
      modifiers={[frame({ maxWidth: 10000, alignment: 'leading' })]}
    >
      {lines.slice(0, maxLines).map((l, li) => (
        <Text
          key={'l' + li}
          modifiers={[font({ size, weight }), foregroundStyle(color), lineLimit(3)]}
        >
          {[
            <Text key="p" modifiers={[foregroundStyle(sub)]}>
              {l.pre}
            </Text>,
          ].concat(
            l.runs.map((r, ri) => (
              <Text
                key={'r' + ri}
                modifiers={[
                  font({
                    size,
                    weight: r.b ? 'bold' : weight,
                    design: r.x ? 'serif' : 'default',
                  }),
                  ...(r.i ? [italic()] : []),
                  ...(r.u ? [underline({ isActive: true, pattern: 'solid' })] : []),
                  ...(r.c ? [foregroundStyle(r.c)] : []),
                ]}
              >
                {r.t}
              </Text>
            )),
          )}
        </Text>
      ))}
    </VStack>
  );
  return (
    <VStack
      alignment="leading"
      spacing={small ? 4 : 7}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///flashcards'),
      ]}
    >
      {small ? (
        <Text
          modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(accent), lineLimit(1)]}
        >
          {deck ? deck.name : 'Flashcards'}
        </Text>
      ) : (
        <HStack spacing={6}>
          {chips.map((d) => (
            <Button
              key={d.id}
              target={'d:' + d.id}
              modifiers={[buttonStyle('plain')]}
              onPress={() => ({ deckId: d.id, index: 0, showAnswer: false }) as never}
            >
              <Text
                modifiers={[
                  font({ size: 12, weight: 'semibold' }),
                  foregroundStyle(d.id === props.deckId ? '#FFFFFF' : text),
                  lineLimit(1),
                  padding({ horizontal: 8, vertical: 3 }),
                  background(d.id === props.deckId ? d.color : chipOff, shapes.capsule()),
                ]}
              >
                {d.name}
              </Text>
            </Button>
          ))}
          <Spacer />
        </HStack>
      )}
      {card ? (
        <VStack
          alignment="leading"
          spacing={small ? 3 : 6}
          modifiers={[frame({ maxWidth: 10000 })]}
        >
          {props.showAnswer && small
            ? null
            : rich(card.q, text, 'semibold', small ? 4 : large ? 6 : 3)}
          {props.showAnswer ? (
            <VStack
              alignment="leading"
              spacing={small ? 3 : 6}
              modifiers={[frame({ maxWidth: 10000 })]}
            >
              {small ? null : (
                <Rectangle
                  modifiers={[
                    frame({ maxWidth: 10000, minHeight: 1, maxHeight: 1 }),
                    foregroundStyle(line),
                  ]}
                />
              )}
              {card.a.length > 0 ? (
                rich(card.a, text, 'regular', small ? 5 : large ? 10 : 3)
              ) : (
                <Text modifiers={[font({ size }), foregroundStyle(sub)]}>
                  No text in the answer
                </Text>
              )}
            </VStack>
          ) : null}
        </VStack>
      ) : (
        <Text modifiers={[font({ size: 13 }), foregroundStyle(sub)]}>No cards yet</Text>
      )}
      <Spacer />
      {card ? (
        <HStack spacing={6}>
          <Button
            target="flip"
            modifiers={[buttonStyle('plain')]}
            onPress={() => ({ showAnswer: !props.showAnswer }) as never}
          >
            <Text
              modifiers={[
                font({ size: 12, weight: 'bold' }),
                foregroundStyle(props.showAnswer ? text : '#FFFFFF'),
                padding({ horizontal: 10, vertical: 5 }),
                background(props.showAnswer ? chipOff : accent, shapes.capsule()),
              ]}
            >
              {props.showAnswer
                ? small
                  ? 'Question'
                  : 'Hide answer'
                : small
                  ? 'Answer'
                  : 'Show answer'}
            </Text>
          </Button>
          <Spacer />
          {list.length > 1 ? (
            <Button
              target="next"
              modifiers={[buttonStyle('plain')]}
              onPress={() =>
                ({ index: (props.index + 1) % list.length, showAnswer: false }) as never
              }
            >
              <Text
                modifiers={[
                  font({ size: 12, weight: 'bold' }),
                  foregroundStyle(accent),
                  padding({ horizontal: 10, vertical: 5 }),
                  background(chipOff, shapes.capsule()),
                ]}
              >
                Next ›
              </Text>
            </Button>
          ) : null}
        </HStack>
      ) : null}
    </VStack>
  );
};

/* ---------------- projects: today's projects with their sub-projects to tick ---------------- */

const Projects = (
  props: ProjectsSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const track = dark ? '#48484A' : '#C7C7CC';
  const purple = '#BF5AF2';
  const family = environment.widgetFamily;
  const small = family === 'systemSmall';
  const large = family === 'systemLarge';
  const rowsLeft = large ? 11 : small ? 4 : 4;
  const hm = (min: number) =>
    min >= 60 ? Math.floor(min / 60) + 'h ' + (min % 60) + 'm' : min + 'm';
  // fill the space: each project takes its header and as many sub-projects as still fit
  const blocks: {
    g: ProjectsSnapshot['groups'][number];
    subs: ProjectsSnapshot['groups'][number]['subs'];
  }[] = [];
  let left = rowsLeft;
  for (const g of props.groups) {
    if (left <= 0) break;
    left -= 1;
    const subs = g.subs.slice(0, Math.max(0, left));
    left -= subs.length;
    blocks.push({ g, subs });
  }
  return (
    <VStack
      alignment="leading"
      spacing={small ? 4 : 6}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///projects'),
      ]}
    >
      <HStack>
        <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(purple)]}>
          {props.planned ? 'Today' : 'Projects'}
        </Text>
        <Spacer />
        {props.planned && !small ? (
          <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle(sub)]}>
            {hm(props.groups.reduce((n, g) => n + Math.min(g.doneMinutes, g.minutes), 0)) +
              ' / ' +
              hm(props.groups.reduce((n, g) => n + g.minutes, 0))}
          </Text>
        ) : null}
      </HStack>
      {blocks.map(({ g, subs }) => (
        <VStack
          key={g.id}
          alignment="leading"
          spacing={small ? 3 : 4}
          modifiers={[frame({ maxWidth: 10000 })]}
        >
          <HStack spacing={6}>
            <Circle modifiers={[frame({ width: 9, height: 9 }), foregroundStyle(g.color)]} />
            <Text
              modifiers={[
                font({ size: small ? 12 : 14, weight: 'bold' }),
                foregroundStyle(text),
                lineLimit(1),
              ]}
            >
              {g.name}
            </Text>
            <Spacer />
            {g.minutes > 0 && !small ? (
              <Text modifiers={[font({ size: 11 }), foregroundStyle(sub)]}>
                {hm(Math.min(g.doneMinutes, g.minutes)) + ' / ' + hm(g.minutes)}
              </Text>
            ) : null}
          </HStack>
          {subs.map((x) => (
            <Button
              key={x.id}
              target={'p:' + x.id}
              modifiers={[buttonStyle('plain')]}
              onPress={() => {
                const done = !x.done;
                return {
                  groups: props.groups.map((gg) => ({
                    ...gg,
                    subs: gg.subs.map((ss) => (ss.id === x.id ? { ...ss, done } : ss)),
                  })),
                  pending: (props.pending ?? [])
                    .filter((a) => a.id !== x.id)
                    .concat([{ id: x.id, done }]),
                } as never;
              }}
            >
              <HStack
                spacing={7}
                modifiers={[frame({ maxWidth: 10000 }), padding({ leading: 15 })]}
              >
                <ZStack modifiers={[frame({ width: 18, height: 18 })]}>
                  <Circle
                    modifiers={[
                      frame({ width: 18, height: 18 }),
                      foregroundStyle(x.done ? g.color : track),
                    ]}
                  />
                  {x.done ? (
                    <Text
                      modifiers={[font({ size: 10, weight: 'heavy' }), foregroundStyle('#FFFFFF')]}
                    >
                      ✓
                    </Text>
                  ) : (
                    <Circle
                      modifiers={[
                        frame({ width: 14, height: 14 }),
                        foregroundStyle(dark ? '#1C1C1E' : '#FFFFFF'),
                      ]}
                    />
                  )}
                </ZStack>
                <Text
                  modifiers={[
                    font({ size: small ? 12 : 13, weight: 'medium' }),
                    foregroundStyle(x.done ? sub : text),
                    strikethrough({ isActive: x.done, pattern: 'solid' }),
                    lineLimit(1),
                  ]}
                >
                  {x.name}
                </Text>
                <Spacer />
              </HStack>
            </Button>
          ))}
        </VStack>
      ))}
      {props.groups.length === 0 ? (
        <Text modifiers={[font({ size: 13 }), foregroundStyle(sub)]}>No projects for today</Text>
      ) : null}
      <Spacer />
    </VStack>
  );
};

/* ---------------- the quick note (the whole width of the widget) ---------------- */

const QuickNote = (
  props: NoteSnapshot,
  environment: { colorScheme?: 'light' | 'dark'; widgetFamily?: string },
) => {
  'widget';
  const dark = environment.colorScheme === 'dark';
  const text = dark ? '#F5F5F7' : '#1C1C1E';
  const sub = dark ? '#98989F' : '#6E6E73';
  const yellow = '#FFD60A';
  const family = environment.widgetFamily;
  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={[
        frame({ maxWidth: 10000, maxHeight: 10000, alignment: 'topLeading' }),
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///todo'),
      ]}
    >
      <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(yellow)]}>Note</Text>
      <Text
        modifiers={[
          font({ size: family === 'systemSmall' ? 12 : 14 }),
          foregroundStyle(props.body === '' ? sub : text),
          frame({ maxWidth: 10000, alignment: 'leading' }),
          lineLimit(family === 'systemLarge' ? 16 : family === 'systemMedium' ? 5 : 6),
        ]}
      >
        {props.body === '' ? 'Empty note' : props.body}
      </Text>
      <Spacer />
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
export const flashcardsWidget = createWidget<FlashcardsSnapshot>(
  'Flashcards',
  Flashcards,
  emptyFlashcards,
);
export const projectsWidget = createWidget<ProjectsSnapshot>('Projects', Projects, emptyProjects);
export const quickNoteWidget = createWidget<NoteSnapshot>('QuickNote', QuickNote, emptyNote);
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
