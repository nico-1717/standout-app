import { memo, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';

import { dow, hm, strokeColor, type ComingDate, type Pen } from '../calModel';
import { useCal } from './api';
import { TitleFlag, useCl } from './look';
import { Nothing } from './parts';

/** how many weeks can be scrolled, before and after this one (the plan is always read that far) */
const BACK = 60;
const AHEAD = 160;
/** the sides of the window */
const SIDE = 20;

const firstWeek = (today: number) => today - dow(today) - 7 * BACK;

/** The Monday some weeks away from another, never past the ends. */
export const weekBy = (today: number, monday: number, by: number) => {
  const first = firstWeek(today);
  return Math.max(first, Math.min(first + 7 * (BACK + AHEAD), monday + 7 * by));
};

/** A project for some days in a row of the week. */
export interface WeekBlock {
  pen: Pen;
  from: number;
  to: number;
  minutes: number[];
}

/** The blocks of a week, in as few lines as possible, the longest first. */
export function weekLines(pens: Pen[], minutes: (id: string, i: number) => number): WeekBlock[][] {
  const blocks: WeekBlock[] = [];
  for (const pen of pens) {
    let open: WeekBlock | null = null;
    for (let i = 0; i <= 7; i++) {
      const m = i < 7 ? minutes(pen.id, i) : 0;
      if (m) {
        if (!open) blocks.push((open = { pen, from: i, to: i, minutes: [] }));
        open.to = i;
        open.minutes.push(m);
      } else open = null;
    }
  }
  const lines: WeekBlock[][] = [];
  for (const b of blocks.sort((x, y) => y.to - y.from - (x.to - x.from) || x.from - y.from)) {
    const line = lines.find((l) => l.every((o) => b.to < o.from || b.from > o.to));
    if (line) line.push(b);
    else lines.push([b]);
  }
  return lines;
}

/** The dates of a week on their days, the most important first (then the one without a project). (bandiereSett() on the website) */
export const weekFlags = (dates: ComingDate[], monday: number): ComingDate[][] =>
  [0, 1, 2, 3, 4, 5, 6].map((i) =>
    dates
      .filter((x) => x.day === monday + i)
      .sort((a, b) => Number(b.high) - Number(a.high) || Number(b.alone) - Number(a.alone)),
  );

/** The flags of a week under their days, as on the month. A tap opens the date, or the day if there are more. */
function WeekFlags({ monday, width }: { monday: number; width: number }) {
  const { model, words, open } = useCal();
  const c = useCl();
  const dates = model.datesIn(monday, monday + 6);
  if (!dates.length) return null;
  return (
    <View testID="cal-week-flags" style={{ flexDirection: 'row', marginTop: 4, height: 40 }}>
      {weekFlags(dates, monday).map((l, i) => {
        const x = l[0];
        if (!x) return <View key={i} style={{ flex: 1 }} />;
        return (
          <Pressable
            key={i}
            testID={`cal-week-flag-${i}`}
            accessibilityRole="button"
            accessibilityLabel={[...l.map((y) => y.title), words.date(x.day)].join(', ')}
            hitSlop={{ top: 0, bottom: 4 }}
            onPress={() =>
              l.length > 1
                ? open({ kind: 'day', day: x.day })
                : x.event
                  ? open({ kind: 'date', day: x.day, project: x.event.project, event: x.event })
                  : open({ kind: 'deadline', id: x.project!, which: x.which! })
            }
            style={{ flex: 1, paddingLeft: 1, paddingTop: 2 }}
          >
            <TitleFlag
              of={{ title: x.title, high: x.high, alone: x.alone, n: l.length }}
              w={Math.min(62, width / 7)}
              on={c.sheet}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

/** A week: its days, the flags of its dates, and the projects with their blocks. */
const WeekPage = memo(function WeekPage({ monday, width }: { monday: number; width: number }) {
  const { model, words, open, show } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const mine = model.root ? new Set(model.branch(model.root)) : null;
  // of the days to come, who takes their time; of the ones gone by, what was planned
  const week = [0, 1, 2, 3, 4, 5, 6].map((i) =>
    monday + i < model.today
      ? null
      : new Map(model.agenda(monday + i).map((x) => [x.id, x.minutes])),
  );
  const lines = weekLines(
    [...model.pens.values()].filter((p) => !mine || mine.has(p.id)),
    (id, i) => {
      const day = week[i];
      return day ? (day.get(id) ?? 0) : model.minutesOn(id, monday + i);
    },
  );
  return (
    <View>
      <View style={{ flexDirection: 'row', marginTop: 10 }}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const now = monday + i === model.today;
          return (
            <Pressable
              key={i}
              testID={`cal-week-day-${i}`}
              accessibilityRole="button"
              onPress={() => open({ kind: 'day', day: monday + i })}
              style={{ flex: 1, minHeight: 56, alignItems: 'center', gap: 4 }}
            >
              <Text style={{ color: c.t2, fontSize: 12, fontWeight: '600' }}>
                {words.weekday(i)}
              </Text>
              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: now ? c.t : 'transparent',
                }}
              >
                <Text
                  style={{
                    color: now ? c.bg : c.t,
                    fontSize: 16,
                    fontWeight: now ? '800' : '600',
                  }}
                >
                  {words.number(monday + i)}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <WeekFlags monday={monday} width={width} />
      {lines.length ? (
        <View style={{ gap: 6, marginTop: 8 }}>
          {lines.map((l, k) => (
            <View key={k} style={{ height: 48 }}>
              {l.map((b) => {
                const lo = Math.min(...b.minutes);
                const hi = Math.max(...b.minutes);
                const text = lo === hi ? hm(lo) : `${hm(lo)} – ${hm(hi)}`;
                const one = b.from === b.to;
                return (
                  <Pressable
                    key={`${b.pen.id}-${b.from}`}
                    testID={`cal-week-${b.pen.id}-${b.from}`}
                    accessibilityRole="button"
                    onPress={() => show(b.pen.id, monday + 3)}
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: `${(b.from / 7) * 100}%`,
                      width: `${((b.to - b.from + 1) / 7) * 100}%`,
                      paddingHorizontal: 2,
                    }}
                  >
                    <View
                      style={{
                        flex: 1,
                        justifyContent: 'center',
                        paddingLeft: one ? 5 : 10,
                        paddingRight: one ? 3 : 10,
                        borderRadius: 14,
                        backgroundColor: strokeColor(b.pen.color),
                      }}
                    >
                      <Text
                        maxFontSizeMultiplier={1}
                        numberOfLines={1}
                        style={{
                          color: '#fff',
                          fontSize: one ? 11 : 14.5,
                          fontWeight: '700',
                          letterSpacing: -0.3,
                        }}
                      >
                        {b.pen.name}
                      </Text>
                      <Text
                        maxFontSizeMultiplier={1}
                        numberOfLines={1}
                        style={{
                          color: 'rgba(255,255,255,.86)',
                          fontSize: one ? 11 : 12.5,
                          letterSpacing: one ? -0.3 : 0,
                        }}
                      >
                        {one ? text : t('cal.al_giorno', { h: text })}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      ) : (
        <Nothing>{t('cal.sett_vuota')}</Nothing>
      )}
    </View>
  );
});

/**
 * The weeks one beside the other: they scroll sideways, one at a time. Only the near ones are drawn, and the height goes from one to
 * the other with the finger. (nastro() on the website)
 */
export function WeekPager({
  monday,
  onMonday,
}: {
  monday: number;
  onMonday: (monday: number) => void;
}) {
  const { model } = useCal();
  const still = useReducedMotion();
  const wide = Math.min(620, useWindowDimensions().width);
  const first = firstWeek(model.today);
  const index = (monday - first) / 7;

  const row = useRef<React.ComponentRef<typeof ScrollView>>(null);
  /** the week the row is on, and the one an arrow is taking it to */
  const at = useRef(index);
  const going = useRef<number | null>(null);
  /** under another window the row has no size: once back it returns to its week */
  const placed = useRef(0);
  const place = useSharedValue(index);
  const heights = useSharedValue<Record<number, number>>({});
  // only where it starts: from then on it is the row that says where it is
  const [start] = useState({ x: index * wide, y: 0 });
  // the near ones come after the first has said how high it is
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (at.current === index) return;
    at.current = index;
    going.current = index;
    row.current?.scrollTo({ x: index * wide, animated: !still });
  }, [index, wide, still]);

  const tall = useAnimatedStyle(() => {
    const p = place.get();
    const h = heights.get();
    const i = Math.floor(p);
    const a = h[i] ?? h[i + 1];
    if (a === undefined) return {};
    return { height: a + ((h[i + 1] ?? a) - a) * (p - i) };
  });

  const near = ready ? 2 : 0;
  const pages: number[] = [];
  for (let i = Math.max(0, index - near); i <= Math.min(BACK + AHEAD, index + near); i++)
    pages.push(i);
  return (
    <Animated.View style={[{ marginHorizontal: -SIDE, overflow: 'hidden' }, tall]}>
      <ScrollView
        ref={row}
        testID="cal-weeks"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        contentOffset={start}
        contentContainerStyle={{ width: (BACK + AHEAD + 1) * wide, alignItems: 'flex-start' }}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w && placed.current !== wide)
            row.current?.scrollTo({ x: at.current * wide, animated: false });
          placed.current = w ? wide : 0;
        }}
        onScrollBeginDrag={() => {
          going.current = null;
        }}
        onScroll={(e) => {
          if (!e.nativeEvent.layoutMeasurement.width) return;
          const p = Math.max(0, Math.min(BACK + AHEAD, e.nativeEvent.contentOffset.x / wide));
          place.set(p);
          if (going.current !== null) {
            if (Math.abs(p - going.current) < 0.02) going.current = null;
            return;
          }
          const i = Math.round(p);
          if (i === at.current) return;
          at.current = i;
          onMonday(first + 7 * i);
        }}
      >
        <View style={{ width: pages[0]! * wide }} />
        {pages.map((i) => (
          <View
            key={i}
            accessibilityElementsHidden={i !== index}
            importantForAccessibility={i === index ? 'auto' : 'no-hide-descendants'}
            onLayout={(e) => {
              const h = e.nativeEvent.layout.height;
              if (!h) return;
              heights.set({ ...heights.get(), [i]: h });
              setReady(true);
            }}
            style={{ width: wide, paddingHorizontal: SIDE }}
          >
            <WeekPage monday={first + 7 * i} width={wide - 2 * SIDE} />
          </View>
        ))}
      </ScrollView>
    </Animated.View>
  );
}
