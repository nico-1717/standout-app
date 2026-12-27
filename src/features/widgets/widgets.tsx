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
  clipShape,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  gaugeStyle,
  italic,
  lineLimit,
  minimumScaleFactor,
  monospacedDigit,
  multilineTextAlignment,
  offset,
  opacity,
  padding,
  progressViewStyle,
  rotationEffect,
  shapes,
  strikethrough,
  strokeBorder,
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
  rings: [],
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
  nextImportant: [],
  onlyImportant: false,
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
  const bg = dark ? '#1C1C1E' : '#FFFFFF';
  const track = dark ? '#2C2C2E' : '#E9E9EE';
  const names = { today: 'Today', week: 'Week', month: 'Month' };
  const colors = { today: green, week: '#0A84FF', month: '#BF5AF2' };
  const rings = props.rings ?? [];
  if (rings.length === 0) {
    return (
      <VStack modifiers={[containerBackground(bg, 'widget'), widgetURL('standout:///habits')]}>
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(sub)]}>
          No habits today
        </Text>
      </VStack>
    );
  }
  // the outer ring is the biggest; every ring is a circle of short arcs, so the icons
  // and the label can sit exactly on it
  const thick = 5;
  const step = 18;
  const outer = rings.length === 1 ? 52 : 54;
  const chip = 18;
  const nodes: unknown[] = [];
  rings.forEach((rg, ri) => {
    const R = outer - ri * step;
    const color = colors[rg.key];
    const count = Math.max(12, Math.round((2 * Math.PI * R) / 6.5));
    const arc = Math.max(2, (2 * Math.PI * R) / count - 1.6);
    const filled = rg.total > 0 ? Math.round((rg.done / rg.total) * count) : 0;
    for (let i = 0; i < count; i++) {
      const deg = (i + 0.5) * (360 / count);
      const rad = (deg * Math.PI) / 180;
      nodes.push(
        <RoundedRectangle
          key={'a' + ri + '-' + i}
          cornerRadius={thick / 2}
          modifiers={[
            frame({ width: arc, height: thick }),
            foregroundStyle(i < filled ? color : track),
            rotationEffect(deg),
            offset({ x: R * Math.sin(rad), y: -R * Math.cos(rad) }),
          ]}
        />,
      );
    }
  });
  rings.forEach((rg, ri) => {
    const R = outer - ri * step;
    // the icons, spread evenly: two habits sit on the left and on the right
    const room = Math.max(1, Math.floor((2 * Math.PI * R) / (chip + 3)));
    const items = rg.items.slice(0, room);
    items.forEach((it, k) => {
      const rad = (((k + 0.5) * 360) / items.length) * (Math.PI / 180);
      nodes.push(
        <ZStack
          key={'i' + ri + '-' + k}
          modifiers={[
            frame({ width: chip + 3, height: chip + 3 }),
            offset({ x: R * Math.sin(rad), y: -R * Math.cos(rad) }),
          ]}
        >
          <Circle modifiers={[frame({ width: chip + 3, height: chip + 3 }), foregroundStyle(bg)]} />
          <Circle
            modifiers={[
              frame({ width: chip, height: chip }),
              foregroundStyle(it.done ? it.color : track),
            ]}
          />
          <Text modifiers={[font({ size: 10 }), opacity(it.done ? 1 : 0.45)]}>{it.icon}</Text>
        </ZStack>,
      );
    });
  });
  rings.forEach((rg, ri) => {
    const R = outer - ri * step;
    nodes.push(
      <Text
        key={'l' + ri}
        modifiers={[
          font({ size: 8, weight: 'heavy' }),
          foregroundStyle(colors[rg.key]),
          lineLimit(1),
          padding({ horizontal: 3, vertical: 1 }),
          background(bg, shapes.capsule()),
          offset({ x: 0, y: -R }),
        ]}
      >
        {names[rg.key]}
      </Text>,
    );
  });
  return (
    <VStack modifiers={[containerBackground(bg, 'widget'), widgetURL('standout:///habits')]}>
      <ZStack modifiers={[frame({ width: 126, height: 126 })]}>{nodes as never}</ZStack>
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
  // the small one shows one group at a time: today's habits, the week's or the month's (the button switches)
  const kinds = (['today', 'week', 'month'] as const).filter(
    (k) =>
      k === 'today' ||
      props.rows.some((r) => r.period?.kind === (k === 'week' ? 'weekly' : 'monthly')),
  );
  const view = small && kinds.includes(props.view ?? 'today') ? (props.view ?? 'today') : 'today';
  const nextView = kinds[(kinds.indexOf(view) + 1) % kinds.length] ?? 'today';
  const pool = !small
    ? props.rows
    : props.rows.filter((r) =>
        view === 'today' ? !r.period : r.period?.kind === (view === 'week' ? 'weekly' : 'monthly'),
      );
  const periodDone = (r: HabitsSnapshot['rows'][number]) =>
    !!r.period && r.period.base + (r.state === 2 ? 1 : 0) >= r.period.target;
  const count =
    view === 'today'
      ? `${props.done}/${props.total}`
      : `${pool.filter(periodDone).length}/${pool.length}`;
  const shown = pool.slice(0, perColumn * columns);
  const more = pool.length - shown.length;
  const rowH = family === 'systemLarge' ? 36 : 30;
  const red = '#FF453A';
  const stateFor = (goal: number, count: number): 0 | 1 | 2 =>
    count >= goal ? 2 : count > 0 ? 1 : 0;
  // what a tap changes: the row at once, the header count, and what the app must save
  const update = (r: HabitsSnapshot['rows'][number], count: number, state: 0 | 1 | 2) => {
    const waiting = (props.pending ?? []).filter((a) => a.id !== r.id);
    const wasDone = r.state === 2;
    const isDone = state === 2;
    const rows = props.rows.map((x) =>
      x.id === r.id
        ? {
            ...x,
            count,
            state,
            streak: Math.max(0, x.streak + (wasDone === isDone ? 0 : isDone ? 1 : -1)),
          }
        : x,
    );
    return {
      rows,
      done: rows.filter((x) => !x.period && x.state === 2).length,
      pending: waiting.concat([
        r.quit ? { id: r.id, done: isDone } : { id: r.id, done: isDone, count },
      ]),
    } as never;
  };
  const row = (r: HabitsSnapshot['rows'][number]) => {
    const goal = r.goal ?? 1;
    const count = r.count ?? (r.state === 2 ? 1 : 0);
    const slipped = r.quit === true && r.state === 0;
    const done = !r.quit && r.state === 2;
    const started = !r.quit && r.state === 1;
    const tint = slipped ? red : r.color;
    // the line under the name: the week or month, how many times today, the streak
    const parts: string[] = [];
    if (r.period)
      parts.push(
        `${r.period.base + (r.state === 2 ? 1 : 0)}/${r.period.target} ${r.period.kind === 'weekly' ? 'this week' : 'this month'}`,
      );
    if (!r.quit && goal > 1) parts.push(`${count}/${goal}`);
    else if (!r.quit && count >= 1) parts.push(`×${count}`);
    if (slipped) parts.push('slipped');
    if (r.streak > 0 && !r.period && !slipped && r.name.length <= 11) parts.push(`🔥${r.streak}`);
    const note = parts.join(' · ');
    const undo = slipped || (!r.quit && count > 0);
    return (
      <HStack
        key={r.id}
        spacing={4}
        modifiers={[frame({ maxWidth: 10000, minHeight: rowH, maxHeight: rowH })]}
      >
        {/* the whole row is the button: a tap does the habit (once more), or marks a slip */}
        <Button
          target={'h:' + r.id}
          modifiers={[buttonStyle('plain'), frame({ maxWidth: 10000, alignment: 'leading' })]}
          onPress={() =>
            r.quit
              ? slipped
                ? ({ rows: props.rows } as never)
                : update(r, 0, 0)
              : update(r, count + 1, stateFor(goal, count + 1))
          }
        >
          <HStack
            spacing={6}
            modifiers={[
              frame({ maxWidth: 10000, minHeight: rowH, maxHeight: rowH, alignment: 'leading' }),
              padding({ horizontal: 6 }),
              ...(done || slipped
                ? [
                    background(tint + '2E', shapes.roundedRectangle({ cornerRadius: 10 })),
                    strokeBorder({
                      color: tint,
                      style: { lineWidth: 1.5 },
                      shape: 'roundedRectangle',
                      cornerRadius: 10,
                    }),
                  ]
                : started
                  ? [background(tint + '1A', shapes.roundedRectangle({ cornerRadius: 10 }))]
                  : []),
            ]}
          >
            <Text modifiers={[font({ size: small ? 15 : 17 })]}>{r.icon || '•'}</Text>
            <VStack
              alignment="leading"
              spacing={0}
              modifiers={[frame({ maxWidth: 10000, alignment: 'leading' })]}
            >
              <Text
                modifiers={[
                  font({
                    size: family === 'systemLarge' ? 12 : 11,
                    weight: done || slipped ? 'heavy' : 'semibold',
                  }),
                  foregroundStyle(done || slipped ? tint : text),
                  strikethrough({ isActive: done, pattern: 'solid', color: tint }),
                  lineLimit(note ? 1 : 2),
                  minimumScaleFactor(0.75),
                ]}
              >
                {r.name}
              </Text>
              {note ? (
                <Text
                  modifiers={[
                    font({ size: 9, weight: 'semibold' }),
                    foregroundStyle(done || slipped ? tint : sub),
                    lineLimit(1),
                    minimumScaleFactor(0.7),
                  ]}
                >
                  {note}
                </Text>
              ) : null}
            </VStack>
          </HStack>
        </Button>
        {/* the little ✕: one time less, or the slip taken back */}
        {undo ? (
          <Button
            target={'x:' + r.id}
            modifiers={[buttonStyle('plain')]}
            onPress={() =>
              r.quit ? update(r, 0, 2) : update(r, count - 1, stateFor(goal, count - 1))
            }
          >
            <ZStack modifiers={[frame({ width: 22, height: 22 })]}>
              <Circle modifiers={[frame({ width: 18, height: 18 }), foregroundStyle(track)]} />
              <Text modifiers={[font({ size: 9, weight: 'heavy' }), foregroundStyle(sub)]}>✕</Text>
            </ZStack>
          </Button>
        ) : null}
      </HStack>
    );
  };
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
        {small && kinds.length > 1 ? (
          <Button
            target="view"
            modifiers={[buttonStyle('plain')]}
            onPress={() => ({ view: nextView }) as never}
          >
            <Text
              modifiers={[
                font({ size: 12, weight: 'bold' }),
                foregroundStyle(green),
                lineLimit(1),
                padding({ horizontal: 8, vertical: 3 }),
                background(green + '26', shapes.capsule()),
              ]}
            >
              {(view === 'today' ? 'Today' : view === 'week' ? 'Week' : 'Month') + ' ›'}
            </Text>
          </Button>
        ) : (
          <Text modifiers={[font({ size: 13, weight: 'bold' }), foregroundStyle(green)]}>
            Habits
          </Text>
        )}
        <Spacer />
        <Text modifiers={[font({ size: 13, weight: 'semibold' }), foregroundStyle(sub)]}>
          {more > 0 ? `${count} · +${more}` : count}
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
  const only = props.onlyImportant === true;
  const bg = dark ? '#1C1C1E' : '#FFFFFF';
  const amber = '#FF9F0A';
  const cellH = large ? 24 : 15;
  const cellFrame = large
    ? frame({ maxWidth: 1000, minHeight: cellH, maxHeight: cellH })
    : frame({ width: 17, height: cellH });
  const labelFrame = large ? frame({ maxWidth: 1000 }) : frame({ width: 17 });
  const grid = (
    <VStack spacing={large ? 2 : 1}>
      {large ? null : (
        <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(text)]}>
          {props.monthLabel}
        </Text>
      )}
      <HStack spacing={0}>
        {props.weekdayLabels.map((d, i) => (
          <Text
            key={'w' + i}
            modifiers={[
              font({ size: large ? 10 : 8, weight: 'medium' }),
              foregroundStyle(sub),
              labelFrame,
            ]}
          >
            {d}
          </Text>
        ))}
      </HStack>
      {props.weeks.map((w, wi) => (
        <HStack key={'r' + wi} spacing={0}>
          {w.map((c, ci) => {
            // the day wears the colour of its first event (of the important ones, if only those show)
            const ring = c.day > 0 ? (only && !large ? c.importantColor : c.color) : undefined;
            return (
              <ZStack key={'c' + wi + ci} modifiers={[cellFrame]}>
                {ring ? (
                  <ZStack modifiers={[frame({ width: cellH, height: cellH })]}>
                    <Circle
                      modifiers={[frame({ width: cellH, height: cellH }), foregroundStyle(ring)]}
                    />
                    <Circle
                      modifiers={[
                        frame({ width: cellH - (large ? 4 : 3), height: cellH - (large ? 4 : 3) }),
                        foregroundStyle(bg),
                      ]}
                    />
                  </ZStack>
                ) : null}
                {c.today ? (
                  <Circle
                    modifiers={[
                      frame({
                        width: ring ? cellH - 5 : cellH - 1,
                        height: ring ? cellH - 5 : cellH - 1,
                      }),
                      foregroundStyle(blue),
                    ]}
                  />
                ) : null}
                {c.day > 0 ? (
                  <Text
                    modifiers={[
                      font({ size: large ? 12 : 9, weight: c.today ? 'bold' : 'regular' }),
                      foregroundStyle(c.today ? '#FFFFFF' : text),
                    ]}
                  >
                    {String(c.day)}
                  </Text>
                ) : null}
              </ZStack>
            );
          })}
        </HStack>
      ))}
    </VStack>
  );
  const round = large ? 28 : 26;
  const actions = (
    <HStack spacing={large ? 8 : 6}>
      {/* all events or only the important ones (medium: the large one shows both lists) */}
      {large ? null : (
        <Button
          target="imp"
          modifiers={[buttonStyle('plain')]}
          onPress={() => ({ onlyImportant: !only }) as never}
        >
          <ZStack modifiers={[frame({ width: round, height: round })]}>
            <Circle
              modifiers={[
                frame({ width: round, height: round }),
                foregroundStyle(only ? amber : blue + '26'),
              ]}
            />
            <Image
              systemName={only ? 'star.fill' : 'star'}
              size={round * 0.45}
              color={only ? '#FFFFFF' : blue}
            />
          </ZStack>
        </Button>
      )}
      {/* the smart bar, with the keyboard open */}
      <Link destination="standout:///planner?smart=type">
        <ZStack modifiers={[frame({ width: round, height: round })]}>
          <Circle
            modifiers={[frame({ width: round, height: round }), foregroundStyle(blue + '26')]}
          />
          <Image systemName="keyboard" size={round * 0.45} color={blue} />
        </ZStack>
      </Link>
      {/* the new event popup */}
      <Link destination="standout:///planner?new=1">
        <ZStack modifiers={[frame({ width: round, height: round })]}>
          <Circle modifiers={[frame({ width: round, height: round }), foregroundStyle(blue)]} />
          <Image systemName="plus" size={round * 0.5} color="#FFFFFF" />
        </ZStack>
      </Link>
    </HStack>
  );
  // large: all the next events on the left, the important ones on the right (both lists, no switch)
  const rowsLarge = props.weeks.length > 5 ? 4 : 5;
  const shown = large
    ? props.next.slice(0, rowsLarge)
    : (only ? props.next.filter((e) => e.important) : props.next).slice(0, 3);
  const important = (props.nextImportant ?? []).slice(0, rowsLarge);
  const rowsOf = (list: CalendarSnapshot['next']) =>
    list.map((e) => (
      <HStack key={e.id} spacing={6} modifiers={[frame({ maxWidth: 10000, alignment: 'leading' })]}>
        <RoundedRectangle
          cornerRadius={2}
          modifiers={[frame({ width: 3, height: 24 }), foregroundStyle(e.color)]}
        />
        <VStack alignment="leading" spacing={1}>
          <Text
            modifiers={[
              font({ size: 12, weight: 'semibold' }),
              foregroundStyle(text),
              lineLimit(1),
              minimumScaleFactor(0.8),
            ]}
          >
            {e.title}
          </Text>
          <Text modifiers={[font({ size: 10 }), foregroundStyle(sub), lineLimit(1)]}>
            {(e.date === props.today ? 'Today' : e.date.slice(5).replace('-', '/')) +
              (e.start ? ' · ' + e.start : '')}
          </Text>
        </VStack>
        <Spacer />
      </HStack>
    ));
  const none = (words: string) => (
    <Text modifiers={[font({ size: 11 }), foregroundStyle(sub)]}>{words}</Text>
  );
  const column = (title: string, color: string, list: CalendarSnapshot['next'], empty: string) => (
    <VStack
      alignment="leading"
      spacing={5}
      modifiers={[frame({ maxWidth: 10000, alignment: 'topLeading' })]}
    >
      <Text modifiers={[font({ size: 11, weight: 'bold' }), foregroundStyle(color)]}>{title}</Text>
      {rowsOf(list)}
      {list.length === 0 ? none(empty) : null}
    </VStack>
  );
  return large ? (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={[containerBackground(bg, 'widget'), widgetURL('standout:///planner')]}
    >
      <HStack>
        <Text modifiers={[font({ size: 17, weight: 'bold' }), foregroundStyle(text)]}>
          {props.monthLabel}
        </Text>
        <Spacer />
        {actions}
      </HStack>
      {grid}
      <Rectangle
        modifiers={[
          frame({ maxWidth: 10000, minHeight: 1, maxHeight: 1 }),
          foregroundStyle(dark ? '#38383A' : '#E5E5EA'),
        ]}
      />
      <HStack alignment="top" spacing={12}>
        {column('NEXT', sub, shown, 'No events soon')}
        <Rectangle
          modifiers={[
            frame({ minWidth: 1, maxWidth: 1, minHeight: 20, maxHeight: 10000 }),
            foregroundStyle(dark ? '#38383A' : '#E5E5EA'),
          ]}
        />
        {column('★ IMPORTANT', amber, important, 'Nothing important soon')}
      </HStack>
      <Spacer />
    </VStack>
  ) : (
    // pinned to the top: with or without the important events, nothing moves
    <VStack
      alignment="leading"
      spacing={0}
      modifiers={[containerBackground(bg, 'widget'), widgetURL('standout:///planner')]}
    >
      <HStack alignment="top" spacing={12}>
        {grid}
        <VStack
          alignment="leading"
          spacing={5}
          modifiers={[frame({ maxWidth: 10000, alignment: 'topLeading' })]}
        >
          <HStack>
            <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(sub)]}>NEXT</Text>
            <Spacer />
            {actions}
          </HStack>
          {rowsOf(shown)}
          {shown.length === 0 ? none(only ? 'No important events soon' : 'No events soon') : null}
        </VStack>
      </HStack>
      <Spacer />
    </VStack>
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
  const mins = props.days.map((d) => minutes(d.seconds));
  const maxMin = Math.max(0, ...mins);
  // the axis: a round step and a few lines, so the top is just above the longest day
  const steps = [15, 30, 60, 120, 180, 240, 360, 480, 720];
  const counts = small ? [2] : [4, 3, 2];
  let step = 60;
  let n = counts[counts.length - 1] as number;
  let best = 1000000;
  for (const c of counts) {
    for (const s of steps) {
      if (s * c >= maxMin && s * c < best) {
        best = s * c;
        step = s;
        n = c;
      }
    }
  }
  if (best === 1000000) {
    n = counts[counts.length - 1] as number;
    step = Math.ceil(maxMin / n / 60) * 60;
  }
  const top = step * n;
  const axis = (m: number) =>
    m === 0
      ? '0'
      : m < 60
        ? m + 'm'
        : m % 60 === 0
          ? m / 60 + 'h'
          : Math.floor(m / 60) + 'h' + (m % 60);
  const ticks = Array.from({ length: n + 1 }, (_, i) => step * (n - i));
  const line = dark ? '#3A3A3C' : '#E5E5EA';
  const stub = dark ? '#3A3A3C' : '#D1D1D6';
  const axisW = small ? 22 : 30;
  const labelH = small ? 10 : 11;
  const grid = small ? 72 : 66;
  const room = small ? 0 : 12;
  const plot = grid - labelH;
  const bar = small ? 9 : 22;
  const rowGap = (grid - (n + 1) * labelH) / n;
  return (
    <VStack
      alignment="leading"
      spacing={small ? 4 : 5}
      modifiers={[
        containerBackground(dark ? '#1C1C1E' : '#FFFFFF', 'widget'),
        widgetURL('standout:///pomodoro'),
      ]}
    >
      {small ? (
        <HStack>
          <Text modifiers={[font({ size: 12, weight: 'bold' }), foregroundStyle(orange)]}>
            Focus
          </Text>
          <Spacer />
          <Text
            modifiers={[
              font({ size: 12, weight: 'semibold', design: 'rounded' }),
              foregroundStyle(text),
            ]}
          >
            {label(props.todaySeconds)}
          </Text>
        </HStack>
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
      <ZStack
        modifiers={[frame({ maxWidth: 10000, minHeight: grid + room, maxHeight: grid + room })]}
      >
        <VStack
          spacing={0}
          modifiers={[frame({ maxWidth: 10000, minHeight: grid + room, maxHeight: grid + room })]}
        >
          {room > 0 ? <Spacer modifiers={[frame({ height: room })]} /> : null}
          <VStack spacing={rowGap}>
            {ticks.map((t, i) => (
              <HStack key={'t' + i} spacing={4} modifiers={[frame({ height: labelH })]}>
                <Text
                  modifiers={[
                    font({ size: small ? 8 : 9, weight: 'medium' }),
                    foregroundStyle(sub),
                    lineLimit(1),
                    frame({ width: axisW, alignment: 'trailing' }),
                  ]}
                >
                  {axis(t)}
                </Text>
                <Rectangle
                  modifiers={[
                    frame({ maxWidth: 10000, minHeight: 1, maxHeight: 1 }),
                    foregroundStyle(line),
                  ]}
                />
              </HStack>
            ))}
          </VStack>
        </VStack>
        <HStack
          alignment="bottom"
          spacing={0}
          modifiers={[
            padding({ leading: axisW + 4 }),
            frame({ maxWidth: 10000, minHeight: grid + room, maxHeight: grid + room }),
          ]}
        >
          {props.days.map((d, i) => {
            const m = mins[i] as number;
            const h = m > 0 ? Math.max(3, Math.min(plot, (m / top) * plot)) : 2;
            return (
              <VStack key={'f' + i} spacing={2} modifiers={[frame({ maxWidth: 1000 })]}>
                <Spacer />
                {small || m === 0 ? null : (
                  <Text
                    modifiers={[
                      font({ size: 9, weight: d.today ? 'bold' : 'medium' }),
                      foregroundStyle(d.today ? text : sub),
                      lineLimit(1),
                      minimumScaleFactor(0.7),
                    ]}
                  >
                    {axis(m)}
                  </Text>
                )}
                <RoundedRectangle
                  cornerRadius={bar / 4}
                  modifiers={[
                    frame({ width: bar, height: h }),
                    foregroundStyle(m === 0 ? stub : d.today ? orange : orange + 'B3'),
                  ]}
                />
                <Spacer modifiers={[frame({ height: labelH / 2 - 2 })]} />
              </VStack>
            );
          })}
        </HStack>
      </ZStack>
      <HStack spacing={0} modifiers={[padding({ leading: axisW + 4 })]}>
        {props.days.map((d, i) => (
          <Text
            key={'d' + i}
            modifiers={[
              font({ size: small ? 9 : 10, weight: d.today ? 'bold' : 'medium' }),
              foregroundStyle(d.today ? text : sub),
              frame({ maxWidth: 1000 }),
            ]}
          >
            {d.label}
          </Text>
        ))}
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
  const medium = family === 'systemMedium';
  // small and medium keep the rows low: medium uses two columns, so six pills fit
  const rows = props.rows.slice(0, family === 'systemLarge' ? 7 : medium ? 6 : 3);
  const size = small ? 22 : medium ? 24 : 30;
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
  const pad = small || medium ? 3 : 6;
  const pillRow = (r: PillsSnapshot['rows'][number]) => {
    const taken = r.status === 'taken';
    const skipped = r.status === 'skipped';
    return (
      <HStack key={r.id} spacing={small ? 4 : 6} modifiers={[frame({ maxWidth: 10000 })]}>
        {/* the name is the button: a tap marks the pill as taken, a tap on a marked pill undoes it */}
        <Button
          target={(r.status === 'pending' ? 'k:' : 'u:') + r.id}
          modifiers={[buttonStyle('plain'), frame({ maxWidth: 10000, alignment: 'leading' })]}
          onPress={() => mark(r, r.status === 'pending' ? 'taken' : 'pending')}
        >
          <VStack
            alignment="leading"
            spacing={0}
            modifiers={[
              frame({ maxWidth: 10000, alignment: 'leading' }),
              padding({ horizontal: taken ? 7 : 0, vertical: taken ? 2 : 0 }),
              ...(taken
                ? [
                    background(green + '2E', shapes.roundedRectangle({ cornerRadius: 9 })),
                    strokeBorder({
                      color: green,
                      style: { lineWidth: 1.5 },
                      shape: 'roundedRectangle',
                      cornerRadius: 9,
                    }),
                  ]
                : []),
            ]}
          >
            <Text
              modifiers={[
                font({ size: small || medium ? 12 : 13, weight: taken ? 'heavy' : 'semibold' }),
                foregroundStyle(taken ? green : r.status === 'pending' ? text : sub),
                strikethrough({
                  isActive: taken || skipped,
                  pattern: 'solid',
                  color: taken ? green : sub,
                }),
                lineLimit(1),
                minimumScaleFactor(0.65),
              ]}
            >
              {r.name}
            </Text>
            <Text
              modifiers={[
                font({ size: small || medium ? 10 : 11, weight: 'medium' }),
                foregroundStyle(
                  taken ? green + 'CC' : r.late && r.status === 'pending' ? red : sub,
                ),
                lineLimit(1),
                minimumScaleFactor(0.7),
              ]}
            >
              {taken ? r.time + ' · taken' : skipped ? r.time + ' · skipped' : r.time}
            </Text>
          </VStack>
        </Button>
        {r.status === 'pending' ? (
          <Button
            target={'s:' + r.id}
            modifiers={[buttonStyle('plain')]}
            onPress={() => mark(r, 'skipped')}
          >
            <ZStack modifiers={[frame({ width: size + pad, height: size + pad })]}>
              <Circle modifiers={[frame({ width: size, height: size }), foregroundStyle(chip)]} />
              <Text
                modifiers={[font({ size: size * 0.42, weight: 'heavy' }), foregroundStyle(sub)]}
              >
                ✕
              </Text>
            </ZStack>
          </Button>
        ) : taken && !small ? (
          <ZStack modifiers={[frame({ width: size + pad, height: size + pad })]}>
            <Circle
              modifiers={[
                frame({ width: size + pad, height: size + pad }),
                foregroundStyle(green + '40'),
              ]}
            />
            <Circle modifiers={[frame({ width: size, height: size }), foregroundStyle(green)]} />
            <Text
              modifiers={[font({ size: size * 0.48, weight: 'heavy' }), foregroundStyle('#FFFFFF')]}
            >
              ✓
            </Text>
          </ZStack>
        ) : null}
      </HStack>
    );
  };
  const half = rows.length > 3 ? Math.ceil(rows.length / 2) : rows.length;
  return (
    <VStack
      alignment="leading"
      spacing={small || medium ? 5 : 7}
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
      {medium ? (
        <HStack alignment="top" spacing={14}>
          <VStack alignment="leading" spacing={5} modifiers={[frame({ maxWidth: 10000 })]}>
            {rows.slice(0, half).map(pillRow)}
          </VStack>
          {rows.length > half ? (
            <VStack alignment="leading" spacing={5} modifiers={[frame({ maxWidth: 10000 })]}>
              {rows.slice(half).map(pillRow)}
            </VStack>
          ) : null}
        </HStack>
      ) : (
        rows.map(pillRow)
      )}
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
    limit: number,
  ) => (
    <VStack
      alignment="leading"
      spacing={2}
      modifiers={[frame({ maxWidth: 10000, alignment: 'leading' })]}
    >
      {lines.slice(0, maxLines).map((l, li) => (
        <Text
          key={'l' + li}
          modifiers={[font({ size, weight }), foregroundStyle(color), lineLimit(limit)]}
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
      <Spacer />
      {card ? (
        <VStack
          alignment="leading"
          spacing={small ? 3 : 6}
          modifiers={[frame({ maxWidth: 10000 })]}
        >
          {props.showAnswer && small
            ? null
            : rich(
                card.q,
                text,
                'semibold',
                large ? 10 : small ? 4 : 3,
                large ? 14 : small ? 4 : 3,
              )}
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
                rich(
                  card.a,
                  text,
                  'regular',
                  large ? 12 : small ? 5 : 3,
                  large ? 16 : small ? 5 : 3,
                )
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
                lineLimit(1),
                padding({ horizontal: small ? 8 : 10, vertical: 5 }),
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
                  lineLimit(1),
                  padding({ horizontal: small ? 8 : 10, vertical: 5 }),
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
  // the time is over: known from the app, or by the system alone when the app is closed
  const over = environment.isStale === true && !props.paused;
  const done = props.kind === 'done' || (over && props.kind === 'focus');
  const ready = over && props.kind === 'break';
  const upwards = done || props.kind === 'stopwatch';
  const color = props.color;
  const range = {
    lower: new Date(upwards ? props.anchorMs : props.startMs),
    upper: new Date(upwards ? props.anchorMs + 36000000 : props.anchorMs),
  };
  const note = done ? props.doneNote : ready ? '' : props.note;

  /** the time: a running one is drawn by the system, a stopped one is plain text */
  const time = (size: number, tone: string, width: number, alignment: 'leading' | 'trailing') => {
    const look = [
      font({ size, weight: 'bold', design: 'rounded' }),
      foregroundStyle(tone),
      monospacedDigit(),
      lineLimit(1),
      minimumScaleFactor(0.6),
    ];
    if (ready) return <Text modifiers={look}>{props.words.ready}</Text>;
    if (props.paused) return <Text modifiers={look}>{props.clockText}</Text>;
    return (
      <HStack spacing={0}>
        {done ? <Text modifiers={look}>+</Text> : null}
        <Text
          timerInterval={range}
          countsDown={!upwards}
          modifiers={[
            ...look,
            multilineTextAlignment(alignment),
            frame({ maxWidth: width, alignment }),
          ]}
        />
      </HStack>
    );
  };

  const round = (
    action: string,
    icon: 'pause.fill' | 'play.fill' | 'stop.fill',
    tone: string,
    back: string,
    size: number,
  ) => (
    <Button target={action + ':' + props.about} modifiers={[buttonStyle('plain')]}>
      <Image
        systemName={icon}
        modifiers={[
          font({ size: 17, weight: 'bold' }),
          foregroundStyle(tone),
          frame({ width: size, height: size }),
          background(back, shapes.circle()),
        ]}
      />
    </Button>
  );
  const wide = (action: string, label: string, tone: string, back: string) => (
    <Button target={action + ':' + props.about} modifiers={[buttonStyle('plain')]}>
      <Text
        modifiers={[
          font({ size: 15, weight: 'bold' }),
          foregroundStyle(tone),
          lineLimit(1),
          minimumScaleFactor(0.7),
          frame({ maxWidth: 10000, minHeight: 44 }),
          background(back, shapes.capsule()),
        ]}
      >
        {label}
      </Text>
    </Button>
  );
  const who = (
    <HStack spacing={7}>
      <Circle modifiers={[frame({ width: 9, height: 9 }), foregroundStyle(color)]} />
      <Text
        modifiers={[font({ size: 15, weight: 'bold' }), foregroundStyle('primary'), lineLimit(1)]}
      >
        {props.name}
      </Text>
      {note ? (
        <Text
          modifiers={[
            font({ size: 13, weight: 'semibold' }),
            foregroundStyle('secondary'),
            lineLimit(1),
          ]}
        >
          {note}
        </Text>
      ) : null}
    </HStack>
  );
  const buttons = (size: number) =>
    done ? null : props.kind === 'break' ? (
      <Button target={'start:' + props.about} modifiers={[buttonStyle('plain')]}>
        <Text
          modifiers={[
            font({ size: 15, weight: 'bold' }),
            foregroundStyle(ready ? '#00343D' : 'primary'),
            lineLimit(1),
            padding({ horizontal: 18 }),
            frame({ minHeight: size }),
            background(ready ? color : '#8E8E9347', shapes.capsule()),
          ]}
        >
          {props.words.start}
        </Text>
      </Button>
    ) : (
      <HStack spacing={10}>
        {props.paused
          ? round('resume', 'play.fill', 'primary', '#8E8E9347', size)
          : round('pause', 'pause.fill', 'primary', '#8E8E9347', size)}
        {round('stop', 'stop.fill', '#FF6961', '#FF69612E', size)}
      </HStack>
    );
  const choices = done ? (
    <HStack spacing={9}>
      {wide('add', props.words.add, 'primary', '#8E8E9347')}
      {wide('break', props.words.pause, '#00343D', '#40C8E0')}
    </HStack>
  ) : null;
  // the system writes the time again under its own bar: only the bar is kept
  const bar =
    upwards || ready || props.paused ? null : (
      <ProgressView
        timerInterval={range}
        countsDown={false}
        modifiers={[tint(color), frame({ height: 5, alignment: 'top' }), clipShape('rectangle')]}
      />
    );
  const ring =
    upwards || ready || props.paused ? (
      <Image
        systemName={
          props.paused
            ? 'pause.fill'
            : done
              ? 'checkmark'
              : ready
                ? 'cup.and.saucer.fill'
                : 'stopwatch.fill'
        }
        modifiers={[font({ size: 14, weight: 'bold' }), foregroundStyle(color)]}
      />
    ) : (
      <ZStack modifiers={[frame({ width: 22, height: 22 })]}>
        <Circle modifiers={[frame({ width: 6, height: 6 }), foregroundStyle(color)]} />
        <ProgressView
          timerInterval={range}
          countsDown={false}
          modifiers={[
            progressViewStyle('circular'),
            tint(color),
            foregroundStyle('#00000000'),
            frame({ width: 22, height: 22 }),
          ]}
        />
      </ZStack>
    );
  const tip =
    props.kind === 'break' && !ready && props.tip ? (
      <Text
        modifiers={[
          font({ size: 13, weight: 'semibold' }),
          foregroundStyle('secondary'),
          lineLimit(2),
        ]}
      >
        {props.tip}
      </Text>
    ) : null;
  const tone = props.kind === 'break' || done ? color : 'primary';

  return {
    banner: (
      <VStack
        alignment="leading"
        spacing={11}
        modifiers={[padding({ horizontal: 18, vertical: 15 }), widgetURL('standout:///pomodoro')]}
      >
        <HStack spacing={10}>
          <VStack alignment="leading" spacing={2}>
            {who}
            {time(40, tone, 170, 'leading')}
          </VStack>
          <Spacer />
          {buttons(48)}
        </HStack>
        {bar}
        {tip}
        {choices}
      </VStack>
    ),
    compactLeading: ring,
    compactTrailing: time(14, color, 48, 'trailing'),
    minimal: ring,
    expandedLeading: (
      <VStack alignment="leading" spacing={1} modifiers={[padding({ leading: 6 })]}>
        {who}
        {time(32, tone, 130, 'leading')}
      </VStack>
    ),
    expandedTrailing: buttons(44),
    expandedBottom: (
      <VStack alignment="leading" spacing={8} modifiers={[padding({ horizontal: 6, top: 6 })]}>
        {bar}
        {choices}
      </VStack>
    ),
  };
};

export const pomodoroActivity = createLiveActivity<PomodoroActivityProps>(
  'PomodoroActivity',
  PomodoroActivity,
);
