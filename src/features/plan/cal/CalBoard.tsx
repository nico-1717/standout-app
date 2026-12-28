import { memo, useId, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import {
  boardHeight,
  dayAt,
  drawLayers,
  MOON,
  monthAt,
  restStrokes,
  strokeHeight,
  type MonthsSeen,
  type Quad,
  type Tool,
} from '../calGrid';
import { dow, firstOf, lengthOf, type CalModel } from '../calModel';
import { RED, useCl, type Cl } from './look';
import { strokeOf, type StrokeDraft } from './strokeOf';
import type { CalWords } from './words';

/** How big the numbers are, and the flags. */
const NUMBER: Record<MonthsSeen, number> = { 1: 16, 2: 14.5, 4: 11.5, 12: 7.5 };
const FLAG: Record<MonthsSeen, number> = { 1: 19, 2: 16, 4: 9, 12: 6 };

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
      {p.today ? (
        <View
          style={{
            position: 'absolute',
            bottom: 2,
            width: Math.min(16, p.w * 0.6),
            height: 2.5,
            borderRadius: 2,
            backgroundColor: p.color,
          }}
        />
      ) : null}
    </View>
  );
});

function Flag({ kind, size, bg }: { kind: 1 | 2; size: number; bg: string }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: kind === 2 ? RED : '#C98F00',
        boxShadow: `0 0 0 2px ${bg}`,
      }}
    >
      {size > 12 ? (
        <Svg width={size - 7} height={size - 7} viewBox="0 0 24 24">
          <Path
            d="M6 21V4.5M6 5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0"
            stroke="#fff"
            strokeWidth={2.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      ) : null}
    </View>
  );
}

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
}) {
  const a = firstOf(quads[0]!.month);
  const b = firstOf(quads[quads.length - 1]!.month + 1) - 1;
  const stroke = useMemo(() => (draft ? strokeOf(model, draft) : null), [model, draft]);
  const rest = stroke?.rest ?? model.rest;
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
    return drawLayers(model, quads, sel, days, { dark: c.dark, bg: c.bg });
  }, [model, quads, sel, stroke, draft?.add, rest, extra, a, b, c.dark, c.bg]);
  const flags = useMemo(() => model.flags(sel), [model, sel]);
  const rests = useMemo(() => restStrokes(quads, view, rest, flags), [quads, view, rest, flags]);
  const cut = useId();
  const height = boardHeight(quads);
  const width = Math.max(...quads.map((q) => q.x + q.w * 7));
  const z = FLAG[view];
  return (
    <View pointerEvents="none" style={{ height }}>
      <Svg width={width} height={height} style={{ position: 'absolute', left: 0, top: 0 }}>
        {layers.strokes.map((s, i) => (
          <Path
            key={i}
            d={s.d}
            fill={s.color}
            stroke={s.color}
            strokeWidth={s.edge}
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
        const start = view === 1 ? -off : 0;
        const h = strokeHeight(q) + 2;
        const cells = Array.from({ length: L - start }, (_, k) => k + start);
        const at = (i: number) => ({
          x: q.x + ((i + off) % 7) * q.w,
          y: q.y + Math.floor((i + off) / 7) * q.h,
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
              return (
                <DayNumber
                  key={i}
                  n={i < 0 ? words.number(d) : i + 1}
                  {...at(i)}
                  w={q.w}
                  h={h}
                  size={NUMBER[view]}
                  color={
                    i < 0 ? c.t3 : resting ? (c.dark ? '#D6D6DB' : '#6B6B73') : on ? '#ffffff' : c.t
                  }
                  on={on || resting}
                  today={i >= 0 && d === model.today}
                  out={i < 0}
                />
              );
            })}
            {cells.map((i) => {
              const f = i >= 0 ? flags.get(first + i) : undefined;
              if (!f) return null;
              const p = at(i);
              return (
                <View key={i} style={{ position: 'absolute', left: p.x + q.w - z, top: p.y - 3 }}>
                  <Flag kind={f} size={z} bg={c.bg} />
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

/**
 * The months one writes on. With the pen or the eraser in hand a finger highlights (or clears) the days it passes over, and the page
 * stays still; with nothing in hand, or with the date, a tap opens the day. With twelve months a tap opens the month.
 */
export function CalBoard({
  model,
  quads,
  view,
  sel,
  tool,
  words,
  hold,
  onStroke,
  onDay,
  onMonth,
}: {
  model: CalModel;
  quads: Quad[];
  view: MonthsSeen;
  sel: string | null;
  tool: Tool;
  words: CalWords;
  /** while the finger draws the page does not scroll */
  hold: (on: boolean) => void;
  /** false = nothing changed */
  onStroke: (stroke: StrokeDraft) => boolean;
  onDay: (d: number) => void;
  onMonth: (m: number) => void;
}) {
  const c = useCl();
  const { t } = useTranslation();
  const [draft, setDraft] = useState<(StrokeDraft & { of: CalModel }) | null>(null);
  const stroke = useRef<{
    days: Set<number>;
    add: boolean;
    rest: boolean;
    first: number;
    was: boolean;
    x: number;
    y: number;
  } | null>(null);
  const drawing =
    view !== 12 && ((tool === 'pen' && !!sel) || tool === 'eraser' || tool === 'rest');

  const show = () => {
    const s = stroke.current;
    if (s) setDraft({ days: new Set(s.days), add: s.add, rest: s.rest, of: model });
  };
  const visit = (x: number, y: number) => {
    const s = stroke.current;
    if (!s) return;
    // a quick finger leaves no holes: from the point before to this one, in small steps
    const far = Math.hypot(x - s.x, y - s.y);
    const n = Math.max(1, Math.ceil(far / Math.max(6, (quads[0]?.h ?? 40) / 3)));
    let more = false;
    for (let k = 1; k <= n; k++) {
      const d = dayAt(quads, s.x + ((x - s.x) * k) / n, s.y + ((y - s.y) * k) / n);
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
  const pan = usePanGesture({
    runOnJS: true,
    enabled: drawing,
    maxPointers: 1,
    minDistance: 0,
    shouldCancelWhenOutside: false,
    onBegin: (e) => {
      const d = dayAt(quads, e.x, e.y);
      if (d === null) return;
      hold(true);
      const rest = tool === 'rest';
      // the Rest pen that starts from a rest day takes the rest away
      const add = rest ? !model.rest.has(d) : tool === 'pen';
      stroke.current = {
        days: new Set([d]),
        add,
        rest,
        first: d,
        was: tool === 'pen' && !!sel && model.highlighted(sel).has(d) && !model.rest.has(d),
        x: e.x,
        y: e.y,
      };
      haptic.select();
      show();
    },
    onUpdate: (e) => visit(e.x, e.y),
    onFinalize: () => {
      const s = stroke.current;
      stroke.current = null;
      if (!s) return;
      hold(false);
      // a tap on a day already highlighted takes it away
      const off = s.add && s.was && s.days.size === 1;
      if (!onStroke({ days: s.days, add: s.add && !off, rest: s.rest }) || off) setDraft(null);
    },
  });

  const months = (
    <MonthsDrawn
      model={model}
      quads={quads}
      view={view}
      sel={sel}
      words={words}
      c={c}
      // once it is saved, the days are in the model
      draft={draft?.of === model ? draft : null}
    />
  );
  if (drawing)
    return (
      <GestureDetector gesture={pan}>
        <View testID="cal-grid" collapsable={false}>
          {months}
        </View>
      </GestureDetector>
    );
  return (
    <Pressable
      testID="cal-grid"
      accessibilityLabel={t('cal.calendario')}
      onPress={(e) => {
        const { locationX: x, locationY: y } = e.nativeEvent;
        if (view === 12) {
          const m = monthAt(quads, x, y);
          if (m !== null) onMonth(m);
          return;
        }
        const d = dayAt(quads, x, y);
        if (d !== null) onDay(d);
      }}
    >
      {months}
    </Pressable>
  );
}
