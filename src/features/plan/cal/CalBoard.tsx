import { memo, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { PageMovesContext, useScrollBridge } from '@/features/projects/ScrollBridge';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import {
  boardHeight,
  dayAt,
  drawLayers,
  flagTop,
  hourSteps,
  numberOn,
  stepLayers,
  lightMoons,
  linesNear,
  NUMBER_UP,
  repeatMarks,
  MOON,
  monthAt,
  restStrokes,
  rowY,
  strokeEdge,
  strokeHeight,
  type MonthsSeen,
  type Quad,
  type Roll,
  type RollLine,
  type Step,
  type Tool,
} from '../calGrid';
import {
  dow,
  firstOf,
  lengthOf,
  shortHours,
  strokeColor,
  type CalModel,
  type FlagTitle,
} from '../calModel';
import { Flag, TitleFlag, useCl, type Cl } from './look';
import { strokeOf, type RestOf, type StrokeDraft } from './strokeOf';
import type { CalWords } from './words';

/** How big the numbers are, and the flags. */
const NUMBER: Record<MonthsSeen, number> = { 1: 16, 2: 14.5, 4: 11.5, 12: 7.5 };
const FLAG: Record<MonthsSeen, number> = { 1: 19, 2: 16, 4: 9, 12: 6 };

const NOBODY: ReadonlySet<number> = new Set();
const NO_TITLES: ReadonlyMap<number, FlagTitle> = new Map();

/** One number: it is drawn again only when it lights up. */
const DayNumber = memo(function DayNumber(p: {
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  size: number;
  color: string;
  on: boolean;
  today: boolean;
  /** the colour behind today's number */
  pill: string;
  out: boolean;
}) {
  return (
    <View
      style={{
        position: 'absolute',
        left: p.x,
        top: p.y,
        width: p.w,
        height: p.h,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: p.out ? 0.5 : 1,
      }}
    >
      {p.today ? (
        // the number in a pill: under it there is room for the small lines
        <View
          style={{
            position: 'absolute',
            width: p.size * 1.6,
            height: p.size * 1.36,
            borderRadius: p.size * 0.7,
            backgroundColor: p.pill,
          }}
        />
      ) : null}
      <Text
        maxFontSizeMultiplier={1}
        style={{
          color: p.color,
          fontSize: p.size,
          fontWeight: p.today ? '800' : p.on ? '700' : '500',
          fontVariant: ['tabular-nums'],
        }}
      >
        {p.n}
      </Text>
    </View>
  );
});

const OVER_TOP = 24;
export type HoursSeen = 'pen' | 'all' | null;
const NO_LITTLE: ReadonlyMap<number, never[]> = new Map();

/** The hours of a highlighted day, with its number small in the corner. */
const HourText = memo(function HourText({
  of,
  parts,
}: {
  of: Step;
  /** the colours of the step, from the top to the bottom */
  parts?: { minutes: number }[];
}) {
  // to the five minutes: «1h10», with the letters smaller
  const m = Math.round(of.minutes / 5) * 5;
  const [, big, unit, rest] = /^(\d+)([hm])(\d*)$/.exec(m ? shortHours(m) : '0h')!;
  return (
    <View
      testID={`cal-hour-${of.day}`}
      style={{ position: 'absolute', left: of.x, top: of.y, width: of.w, height: of.h }}
    >
      <Text
        maxFontSizeMultiplier={1}
        style={{
          position: 'absolute',
          left: 8.5,
          top: parts ? numberOn(of.h, parts, of.flag ? 8 : 1.5) : of.flag ? 8 : 1.5,
          color: '#ffffff',
          opacity: 0.9,
          fontSize: 8.5,
          lineHeight: 10,
          fontWeight: '700',
        }}
      >
        {of.n}
      </Text>
      <Text
        maxFontSizeMultiplier={1}
        numberOfLines={1}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 1.5,
          color: '#ffffff',
          fontSize: rest ? 14 : 15.5,
          lineHeight: 17,
          fontWeight: '800',
          letterSpacing: -0.45,
          textAlign: 'center',
        }}
      >
        {big}
        <Text style={{ fontSize: rest ? 11.2 : 12.4 }}>{`${unit}${rest}`}</Text>
      </Text>
    </View>
  );
});

/** The months drawn: the strokes under, the numbers over. `extra` = the days not saved yet of each project. */
export function MonthsDrawn({
  model,
  quads,
  view,
  sel,
  words,
  c,
  draft,
  extra,
  small,
  hours,
}: {
  model: CalModel;
  quads: Quad[];
  view: MonthsSeen;
  sel: string | null;
  words: CalWords;
  c: Cl;
  /** the stroke being made */
  draft?: StrokeDraft | null;
  extra?: ReadonlyMap<string, ReadonlySet<number>>;
  /** a preview: the flags stay small */
  small?: boolean;
  /** in place of the number of a day, its hours: the ones of the pen taken, or all of them */
  hours?: HoursSeen;
}) {
  const a = firstOf(quads[0]!.month);
  const b = firstOf(quads[quads.length - 1]!.month + 1) - 1;
  const stroke = useMemo(() => (draft ? strokeOf(model, draft, sel) : null), [model, draft, sel]);
  const rest = stroke?.rest ?? model.rest;
  const light = stroke?.light ?? model.light;
  const layers = useMemo(() => {
    const marks = stroke?.marks.size ? { days: stroke.marks, add: !!draft?.add } : null;
    // whom the stroke touches: who is above when highlighting, who is inside when clearing
    const touched = marks
      ? new Set(marks.add ? (sel ? model.line(sel) : []) : sel ? model.branch(sel) : null)
      : null;
    const known = new Map<string, ReadonlySet<number>>();
    const days = (id: string) => {
      let s = known.get(id);
      if (!s) {
        const hit = !!marks && (touched!.has(id) || (!marks.add && !sel));
        const set = model.days(id, a, b, hit ? marks : undefined, rest);
        for (const d of extra?.get(id) ?? []) if (d >= a && d <= b && !rest.has(d)) set.add(d);
        known.set(id, (s = set));
      }
      return s;
    };
    if (hours === 'all') {
      const time = new Map<number, ReturnType<CalModel['dayTime']>>();
      for (const q of quads)
        for (let d = firstOf(q.month); d < firstOf(q.month + 1); d++) {
          const x = model.dayTime(d, days);
          if (x.total >= 1) time.set(d, x);
        }
      return { strokes: [], thin: [], lit: NOBODY, little: NO_LITTLE, mine: time, time };
    }
    return {
      ...drawLayers(model, quads, sel, days, { dark: c.dark, bg: c.bg }, !small, hours === 'pen'),
      time: null,
    };
  }, [model, quads, sel, stroke, draft?.add, rest, extra, a, b, c.dark, c.bg, small, hours]);
  const flags = useMemo(() => model.flags(sel), [model, sel]);
  const alone = useMemo(() => (sel ? NOBODY : model.alone()), [model, sel]);
  /** one month at a time: the dates are flags with their title */
  const wide = view === 1 && !small;
  const titles = useMemo(() => (wide ? model.titles(sel) : NO_TITLES), [model, sel, wide]);
  const rests = useMemo(
    () => restStrokes(quads, view, rest, flags, titles),
    [quads, view, rest, flags, titles],
  );
  const cut = useId();
  const marks = useMemo(
    () =>
      small || layers.mine
        ? []
        : quads.flatMap((q) =>
            repeatMarks(model, q, view, sel, layers.lit, c.dark, layers.little, light),
          ),
    [small, quads, model, view, sel, layers, c.dark, light],
  );
  const moons = useMemo(
    () =>
      small || layers.mine || !light.size || (view !== 1 && sel)
        ? []
        : quads.flatMap((q) => lightMoons(model, q, view, light, rest, layers.lit, marks)),
    [small, layers, light, view, sel, quads, model, rest, marks],
  );
  const steps = useMemo(
    () =>
      layers.time
        ? hourSteps(
            quads,
            new Set(layers.time.keys()),
            (d) => layers.time!.get(d)!.total,
            titles,
            Math.max(180, ...(model.times.a ?? model.usual())),
          )
        : layers.mine && sel
          ? hourSteps(quads, new Set(layers.mine.keys()), (d) => model.hoursOn(sel, d), titles)
          : [],
    [layers, quads, model, sel, titles],
  );
  /** the time of each day in the colours of who takes it, from the top: the biggest is at the bottom, under the hours; what is free is grey */
  const split = useMemo(
    () =>
      new Map(
        [...(layers.time ?? [])].map(([d, { parts }]) => [
          d,
          [...parts].reverse().map((p) => ({
            color: p.id ? strokeColor(model.pen(p.id).color) : c.dark ? '#36363C' : '#8E8E98',
            minutes: p.minutes,
          })),
        ]),
      ),
    [layers, model, c.dark],
  );
  const bands = useMemo(
    () => (layers.time ? steps.flatMap((s) => stepLayers(s, split.get(s.day)!, c.bg)) : []),
    [layers, steps, split, c.bg],
  );
  const ink = sel ? strokeColor(model.pen(sel).color) : '';
  /** the numbers go up a little when something repeats */
  const up =
    wide &&
    (light.size || model.repeating(sel).length || [...layers.little.values()].some((l) => l.length))
      ? NUMBER_UP
      : 0;
  const height = boardHeight(quads);
  const width = Math.max(...quads.map((q) => q.x + q.w * 7));
  const z = FLAG[view];
  return (
    <View pointerEvents="none" style={{ height }}>
      {/* the tallest hours of the first row go over it */}
      <Svg
        width={width}
        height={height + OVER_TOP}
        viewBox={`0 ${-OVER_TOP} ${width} ${height + OVER_TOP}`}
        style={{ position: 'absolute', left: 0, top: -OVER_TOP }}
      >
        {layers.strokes.map((s, i) => (
          <Path
            key={i}
            d={s.d}
            fill={s.line ? 'none' : s.color}
            stroke={s.color}
            strokeOpacity={s.line ?? 1}
            strokeWidth={s.edge}
            strokeLinejoin="round"
          />
        ))}
        {bands.map((s, i) => (
          <Path
            key={`time-${i}`}
            d={s.d}
            fill={s.color}
            stroke={s.color}
            strokeWidth={s.edge}
            strokeLinejoin="round"
          />
        ))}
        {(layers.time ? [] : steps).map((s) => (
          <Path
            key={s.day}
            d={s.d}
            fill={ink}
            stroke={ink}
            strokeWidth={strokeEdge(s.h)}
            strokeLinejoin="round"
          />
        ))}
        {rests.length ? (
          <Defs>
            {rests.map((s, i) => (
              <ClipPath key={i} id={`${cut}${i}`}>
                <Path d={s.d} />
              </ClipPath>
            ))}
          </Defs>
        ) : null}
        {rests.map((s, i) => (
          <G key={i}>
            <Path
              d={s.d}
              fill={c.dark ? '#232327' : '#ECECF1'}
              stroke={c.dark ? '#3A3A40' : '#D6D6DD'}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
            <G clipPath={`url(#${cut}${i})`}>
              <Path
                d={s.lines}
                stroke={c.dark ? '#55555C' : '#C6C6CF'}
                strokeWidth={s.thick}
                fill="none"
              />
            </G>
          </G>
        ))}
      </Svg>
      {layers.thin.map((l, i) => (
        <View
          key={i}
          style={{
            position: 'absolute',
            left: l.x,
            top: l.y,
            width: l.w,
            height: l.h,
            borderRadius: 3,
            backgroundColor: l.color,
          }}
        />
      ))}
      {rests.map((s, i) =>
        s.moon ? (
          <Svg
            key={`moon-${i}`}
            width={s.moon.size}
            height={s.moon.size}
            viewBox="0 0 24 24"
            style={{
              position: 'absolute',
              left: s.moon.x,
              top: s.moon.y,
              zIndex: 1,
              overflow: 'visible',
            }}
          >
            <Path d={MOON} stroke={c.bg} strokeWidth={5} strokeLinejoin="round" fill="none" />
            <Path d={MOON} fill={c.dark ? '#FFE9A8' : '#4A4B63'} />
          </Svg>
        ) : null,
      )}
      {quads.map((q) => {
        const first = firstOf(q.month);
        const off = dow(first);
        const L = lengthOf(q.month);
        const start = view === 1 && !q.later ? -off : 0;
        const h = strokeHeight(q) + 2;
        const cells = Array.from({ length: L - start }, (_, k) => k + start);
        const at = (i: number) => ({
          x: q.x + ((i + off) % 7) * q.w,
          y: rowY(q, Math.floor((i + off) / 7)),
        });
        return (
          <View key={q.month} style={{ position: 'absolute', left: 0, top: 0 }}>
            {q.title ? (
              <Text
                maxFontSizeMultiplier={1}
                numberOfLines={1}
                style={{
                  position: 'absolute',
                  left: q.x + 3,
                  top: q.y - q.title - (view === 12 ? 3 : 6),
                  width: q.w * 7,
                  maxWidth: q.w * 7,
                  color: c.t,
                  fontSize: q.title,
                  fontWeight: '800',
                  letterSpacing: q.title * -0.035,
                }}
              >
                {words.month(q.month)}
              </Text>
            ) : null}
            {cells.map((i) => {
              const d = first + i;
              const resting = i >= 0 && rest.has(d);
              const on = i >= 0 && !resting && layers.lit.has(d);
              if (i >= 0 && layers.mine?.has(d)) return null;
              return (
                <DayNumber
                  key={i}
                  n={i < 0 ? words.number(d) : i + 1}
                  x={at(i).x}
                  y={
                    at(i).y +
                    (up ? -up - (d === model.today ? 1.5 : 0) : i >= 0 && titles.has(d) ? 2 : 0)
                  }
                  w={q.w}
                  h={h}
                  size={NUMBER[view]}
                  color={
                    i < 0
                      ? c.t3
                      : d === model.today
                        ? c.bg
                        : resting
                          ? c.dark
                            ? '#D6D6DB'
                            : '#6B6B73'
                          : on
                            ? '#ffffff'
                            : layers.mine
                              ? c.t3
                              : c.t
                  }
                  on={on || resting}
                  today={i >= 0 && d === model.today}
                  pill={c.t}
                  out={i < 0}
                />
              );
            })}
            {cells.map((i) => {
              const f = i >= 0 ? flags.get(first + i) : undefined;
              if (!f) return null;
              const p = at(i);
              const title = titles.get(first + i);
              if (title)
                return (
                  <View
                    key={i}
                    style={{ position: 'absolute', left: p.x + 1, top: p.y + flagTop(q) }}
                  >
                    <TitleFlag of={title} w={q.w} />
                  </View>
                );
              const lost = alone.has(first + i);
              const size = lost && view < 4 ? z + 3 : z;
              return (
                <View
                  key={i}
                  style={{ position: 'absolute', left: p.x + q.w - size, top: p.y - 3 }}
                >
                  <Flag high={f === 2} alone={lost} size={size} bg={c.bg} />
                </View>
              );
            })}
          </View>
        );
      })}
      {steps.map((s) => (
        <HourText key={s.day} of={s} parts={split.get(s.day)} />
      ))}
      {marks.length || moons.length ? (
        <Svg
          testID="cal-marks"
          width={width}
          height={height}
          style={{ position: 'absolute', left: 0, top: 0 }}
        >
          {marks.map((m, i) => {
            const to = (part: number) =>
              `M${m.x.toFixed(1)} ${(m.y + 0.8).toFixed(1)}L${(m.x + m.w * part).toFixed(1)} ${(m.y + 0.8 - 1.6 * part).toFixed(1)}`;
            return (
              <G key={i}>
                {m.part < 1 ? (
                  <Path
                    d={to(1)}
                    stroke={m.rest}
                    opacity={m.soft}
                    strokeWidth={m.thick}
                    strokeLinecap="round"
                  />
                ) : null}
                {m.part ? (
                  <Path
                    d={to(m.part)}
                    stroke={m.color}
                    strokeWidth={m.thick}
                    strokeLinecap="round"
                  />
                ) : null}
              </G>
            );
          })}
          {moons.map((m, i) => (
            <Path
              key={`moon-${i}`}
              testID="cal-light"
              d={MOON}
              transform={`translate(${m.x.toFixed(1)} ${m.y.toFixed(1)}) scale(${(m.size / 24).toFixed(3)})`}
              fill={c.dark || m.on ? '#FFE9A8' : '#4A4B63'}
            />
          ))}
        </Svg>
      ) : null}
    </View>
  );
}

/** One line of months in its place, with the big name over it. It is drawn again only when something in it changes. */
const LineDrawn = memo(function LineDrawn({
  line,
  model,
  view,
  sel,
  words,
  c,
  draft,
  hours,
}: {
  line: RollLine;
  model: CalModel;
  view: MonthsSeen;
  sel: string | null;
  words: CalWords;
  c: Cl;
  draft: StrokeDraft | null;
  hours: HoursSeen;
}) {
  const year = Math.floor(line.first / 12);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: line.y }}>
      {line.name ? (
        <Text
          testID={`cal-name-${line.first}`}
          maxFontSizeMultiplier={1.2}
          numberOfLines={1}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: -46,
            color: c.t,
            fontSize: 29,
            lineHeight: 34,
            fontWeight: '800',
            letterSpacing: -1.45,
          }}
        >
          {view === 12 ? year : words.month(line.first)}
          {view !== 12 && line.first % 12 === 0 ? (
            <Text style={{ color: c.t3, fontSize: 16, fontWeight: '500', letterSpacing: -0.3 }}>
              {' '}
              {year}
            </Text>
          ) : null}
        </Text>
      ) : null}
      <MonthsDrawn
        model={model}
        quads={line.quads}
        view={view}
        sel={sel}
        words={words}
        c={c}
        draft={draft}
        hours={hours}
      />
    </View>
  );
});

const inLine = (l: RollLine, d: number) => d >= firstOf(l.first) && d < firstOf(l.first + l.months);

/** What the board has to know of the page it is on, to see what is under the finger and to make it go on. */
export interface BoardPlace {
  /** where the page is when the roll starts to pass under what stays at the top */
  stick: number;
  /** how high what stays at the top is, and where the pens (or the line over them) start */
  roof: number;
  floor: number;
  /** how high the screen is */
  screen: number;
}

/** Again at every frame, with the milliseconds since the one before, until it says no. */
const frames = (f: (ms: number) => boolean) => {
  let last = Date.now();
  const go = () => {
    const now = Date.now();
    const ms = Math.max(1, Math.min(40, now - last));
    last = now;
    if (f(ms)) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
};
/** how fast the page goes on with the finger at the edge, in points a millisecond: about a month a second */
const EDGE_SPEED = 0.42;

/**
 * The months one writes on, one under the other. With nothing in hand, or with the date, the page scrolls as always and a tap opens the
 * day (with twelve months, the month). With a pen or the eraser in hand one finger highlights (or clears) the days it passes over, two
 * fingers scroll, and a finger kept near the edge makes the page go on by itself.
 */
export function CalBoard({
  model,
  roll,
  jump,
  place,
  sel,
  hours = null,
  tool,
  restOf = 'all',
  words,
  onStroke,
  onStart,
  onDay,
  onMonth,
}: {
  model: CalModel;
  roll: Roll;
  /** where the page is about to go at once: the months there are drawn before it moves */
  jump: { to: number; n: number };
  place: BoardPlace;
  sel: string | null;
  /** in place of the number of a day, its hours: the ones of the pen taken, or all of them */
  hours?: HoursSeen;
  tool: Tool;
  /** what the Rest pen puts to rest */
  restOf?: RestOf;
  words: CalWords;
  /** false = nothing changed */
  onStroke: (stroke: StrokeDraft) => boolean;
  /** a finger starts to write */
  onStart?: () => void;
  onDay: (d: number) => void;
  onMonth: (m: number) => void;
}) {
  const c = useCl();
  const { t } = useTranslation();
  const bridge = useScrollBridge();
  const moves = useContext(PageMovesContext);
  const { view } = roll;
  const { stick, roof, floor, screen } = place;

  /* ---------------- which months are drawn ---------------- */

  const [at, setAt] = useState(jump.to);
  const [jumped, setJumped] = useState(jump.n);
  if (jump.n !== jumped) {
    setJumped(jump.n);
    setAt(jump.to);
  }
  useEffect(
    () =>
      moves?.listen((y) => {
        const now = y - stick;
        setAt((old) => {
          const a = linesNear(roll, old, screen);
          const b = linesNear(roll, now, screen);
          return a[0] === b[0] && a[1] === b[1] ? old : now;
        });
      }),
    [moves, roll, stick, screen],
  );
  const [from, to] = linesNear(roll, at, screen);
  const lines = roll.lines.slice(from, to + 1);

  /* ---------------- the stroke ---------------- */

  const [draft, setDraft] = useState<(StrokeDraft & { of: CalModel }) | null>(null);
  const stroke = useRef<{
    days: Set<number>;
    add: boolean;
    rest: RestOf | false;
    was: boolean;
    x: number;
    y: number;
    /** where the finger is on the screen, where it started, and where the page was then */
    finger: { x: number; y: number; page: number };
    from: number;
    going: boolean;
  } | null>(null);
  /** two fingers: they move the page */
  const pair = useRef<{ n: number; y: number; page: number; at: number } | null>(null);
  const gliding = useRef(0);
  const drawing =
    view !== 12 && ((tool === 'pen' && !!sel) || tool === 'eraser' || tool === 'rest');

  const dayUnder = (x: number, y: number) => {
    const l = roll.lines.find((k) => y >= k.y && y < k.y + k.h);
    return l ? dayAt(l.quads, x, y - l.y) : null;
  };
  /** the part of the roll that can be seen now: under the rest there is nothing to touch */
  const seen = (page: number): [number, number] => {
    const top = page - stick;
    return [top + 1, top + floor - roof - 1];
  };
  const show = () => {
    const s = stroke.current;
    if (s) setDraft({ days: new Set(s.days), add: s.add, rest: s.rest, of: model });
  };
  const visit = (x: number, y0: number, page: number) => {
    const s = stroke.current;
    if (!s) return;
    const [top, end] = seen(page);
    const y = Math.max(top, Math.min(end, y0));
    // a quick finger leaves no holes: from the point before to this one, in small steps
    const far = Math.hypot(x - s.x, y - s.y);
    const n = Math.max(1, Math.ceil(far / Math.max(6, (roll.lines[0]!.quads[0]!.h ?? 40) / 3)));
    let more = false;
    for (let k = 1; k <= n; k++) {
      const d = dayUnder(s.x + ((x - s.x) * k) / n, s.y + ((y - s.y) * k) / n);
      if (d === null || s.days.has(d)) continue;
      s.days.add(d);
      more = true;
    }
    s.x = x;
    s.y = y;
    if (more) {
      haptic.select();
      show();
    }
  };
  /** the finger near the edge: how fast the page goes on (1 = as fast as it can) */
  const push = (s: NonNullable<typeof stroke.current>) => {
    // where the finger is under what stays at the top
    const y = s.finger.y - (s.finger.page - stick);
    const low = floor - roof - 42;
    if (y > low && y > s.from + 14) return Math.min(1, (y - low) / 60);
    if (y < 30 && y < s.from - 14) return -Math.min(1, (30 - y) / 60);
    return 0;
  };
  const goOn = () => {
    const s = stroke.current;
    if (!s || s.going || !push(s)) return;
    s.going = true;
    let page = bridge.offset();
    frames((ms) => {
      const v = stroke.current === s ? push(s) : 0;
      if (!v) {
        s.going = false;
        return false;
      }
      page = Math.max(0, Math.min(stick + roll.height, page + v * EDGE_SPEED * ms));
      bridge.scrollTo(page);
      visit(s.finger.x, s.finger.y + page - s.finger.page, page);
      return true;
    });
  };
  /** the fingers are up: the page goes on a little, always slower */
  const glide = (v: number) => {
    const mine = ++gliding.current;
    let speed = v;
    let page = bridge.offset();
    if (Math.abs(speed) < 0.05) return;
    frames((ms) => {
      if (gliding.current !== mine) return false;
      page = Math.max(0, page + speed * ms);
      bridge.scrollTo(page);
      speed *= 0.996 ** ms;
      return page > 0 && Math.abs(speed) > 0.02;
    });
  };
  useEffect(
    () => () => {
      gliding.current++;
      stroke.current = null;
    },
    [],
  );

  const pan = usePanGesture({
    runOnJS: true,
    enabled: drawing,
    minDistance: 0,
    shouldCancelWhenOutside: false,
    onBegin: (e) => {
      gliding.current++;
      const page = bridge.offset();
      const [top, end] = seen(page);
      const d = e.y >= top && e.y <= end ? dayUnder(e.x, e.y) : null;
      bridge.lock(true);
      if (d === null) return;
      const rest = tool === 'rest' && restOf;
      stroke.current = {
        days: new Set([d]),
        // the Rest pen that starts from a rest day takes the rest away
        add: rest
          ? rest === 'all'
            ? !model.rest.has(d)
            : !model.light.has(d) || model.rest.has(d)
          : tool === 'pen',
        rest,
        was: tool === 'pen' && !!sel && model.highlighted(sel).has(d) && !model.rest.has(d),
        x: e.x,
        y: e.y,
        finger: { x: e.x, y: e.y, page },
        from: e.y - (page - stick),
        going: false,
      };
      haptic.select();
      onStart?.();
      show();
    },
    onUpdate: (e) => {
      const n = (e as { numberOfPointers?: number }).numberOfPointers ?? 1;
      const two = pair.current;
      if (n > 1 && !two) {
        // a second finger: nothing is highlighted, the page scrolls
        stroke.current = null;
        setDraft(null);
        pair.current = { n, y: e.absoluteY, page: bridge.offset(), at: 0 };
        return;
      }
      if (two) {
        // a finger more or less moves the middle of them: from there on
        if (two.n === n) {
          two.page = Math.max(0, two.page + two.y - e.absoluteY);
          bridge.scrollTo(two.page);
        } else two.at = Date.now();
        two.n = n;
        two.y = e.absoluteY;
        return;
      }
      const s = stroke.current;
      if (!s) return;
      const page = bridge.offset();
      s.finger = { x: e.x, y: e.y, page };
      visit(e.x, e.y, page);
      goOn();
    },
    onFinalize: (e) => {
      bridge.lock(false);
      const two = pair.current;
      pair.current = null;
      if (two) {
        glide(-((e as { velocityY?: number }).velocityY ?? 0) / 1000);
        return;
      }
      const s = stroke.current;
      stroke.current = null;
      if (!s) return;
      // a tap on a day already highlighted takes it away
      const off = s.add && s.was && s.days.size === 1;
      if (!onStroke({ days: s.days, add: s.add && !off, rest: s.rest }) || off) setDraft(null);
    },
  });

  // once it is saved, the days are in the model
  const now = draft?.of === model ? draft : null;
  return (
    <GestureDetector gesture={pan}>
      <View
        testID={drawing ? 'cal-grid' : undefined}
        collapsable={false}
        style={{ height: roll.height }}
      >
        {lines.map((l) => (
          <LineDrawn
            key={`${view}-${l.first}`}
            line={l}
            model={model}
            view={view}
            sel={sel}
            words={words}
            c={c}
            draft={now && [...now.days].some((d) => inLine(l, d)) ? now : null}
            hours={view === 1 ? hours : null}
          />
        ))}
        {drawing ? null : (
          <Pressable
            testID="cal-grid"
            accessibilityLabel={t('cal.calendario')}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
            onPress={(e) => {
              const { locationX: x, locationY: y } = e.nativeEvent;
              if (view === 12) {
                const l = roll.lines.find((k) => y >= k.y && y < k.y + k.h);
                const m = l ? monthAt(l.quads, x, y - l.y) : null;
                if (m !== null) onMonth(m);
                return;
              }
              const d = dayUnder(x, y);
              if (d !== null) onDay(d);
            }}
          />
        )}
      </View>
    </GestureDetector>
  );
}
