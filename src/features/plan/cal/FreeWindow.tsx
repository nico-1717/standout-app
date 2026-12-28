import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import Svg, { Path, Rect } from 'react-native-svg';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { MOON, rowsOf } from '../calGrid';
import { dow, firstOf, hm, hoursText, I, lengthOf, monthOf, type CalModel } from '../calModel';
import { useCal } from './api';
import { Flag, useCl, waterOf, type Cl, type Water } from './look';
import { Arrow, Ic, Link } from './parts';

const MOST = 960;
/** what a finger or a button gives at a time */
const STEP = 30;
/** the space between a line of days and the next */
const GAP = 11;
/** how long a finger stays on a day to choose it */
const HOLD_MS = 420;

const limit = (m: number) => Math.max(0, Math.min(MOST, m));
/** «2h», «2h30», «45m»: it has to stay inside a day */
export const shortHours = (m: number) =>
  m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, '0') : ''}`;

export function Moon({ size, color }: { size: number; color: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={MOON} fill={color} />
    </Svg>
  );
}

/** One day as a glass: pale = as in the usual week, bright = changed by hand. */
const Glass = memo(function Glass(p: {
  d: number;
  n: number;
  x: number;
  y: number;
  w: number;
  h: number;
  minutes: number;
  /** how high the water is */
  level: number;
  own: boolean;
  taken: boolean;
  past: boolean;
  today: boolean;
  flag: 0 | 1 | 2;
  alone: boolean;
  label: string;
  rest: string;
  c: Cl;
  water: Water;
  onStep: (d: number, by: number) => void;
  onOpen: (d: number) => void;
}) {
  const { c, water, level } = p;
  const wet = useAnimatedStyle(() => ({ height: withTiming(level, { duration: 160 }) }), [level]);
  const over = p.own && level > p.h - 15;
  return (
    <View
      testID={`cal-glass-${p.n}`}
      accessible={!p.past}
      accessibilityRole="adjustable"
      accessibilityLabel={p.label}
      accessibilityValue={{ text: p.minutes ? hm(p.minutes) : p.rest }}
      accessibilityState={{ selected: p.taken }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
      onAccessibilityAction={(e) => {
        const a = e.nativeEvent.actionName;
        if (a === 'activate') p.onOpen(p.d);
        else p.onStep(p.d, a === 'increment' ? STEP : -STEP);
      }}
      style={{
        position: 'absolute',
        left: p.x,
        top: p.y,
        width: p.w,
        height: p.h,
        borderRadius: 14,
        backgroundColor: water.glass,
        opacity: p.past ? 0.32 : 1,
        boxShadow: p.taken ? `0 0 0 2.5px ${c.t}` : undefined,
      }}
    >
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          borderRadius: 14,
          overflow: 'hidden',
          justifyContent: 'flex-end',
        }}
      >
        <Animated.View
          style={[
            {
              overflow: 'hidden',
              backgroundColor: p.own ? water.full : water.pale,
            },
            wet,
          ]}
        >
          <View style={{ height: 3, backgroundColor: p.own ? water.fullTop : water.paleTop }} />
        </Animated.View>
      </View>
      <Text
        maxFontSizeMultiplier={1}
        style={{
          marginTop: 4,
          textAlign: 'center',
          color: over ? '#fff' : c.t,
          fontSize: 14.5,
          lineHeight: 20,
          fontWeight: '700',
          textDecorationLine: p.today ? 'underline' : 'none',
        }}
      >
        {p.n}
      </Text>
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: p.minutes ? 2 : 6,
          height: 17,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {p.minutes ? (
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            style={{
              color: p.own ? '#fff' : water.paleText,
              fontSize: 13.5,
              fontWeight: '800',
              letterSpacing: -0.4,
            }}
          >
            {shortHours(p.minutes)}
          </Text>
        ) : (
          <Moon size={15} color={water.moon} />
        )}
      </View>
      {p.flag ? (
        <View style={{ position: 'absolute', top: -6, right: -6 }}>
          <Flag high={p.flag === 2} alone={p.alone} size={19} bg={c.bg} />
        </View>
      ) : null}
    </View>
  );
});

/** The usual week as seven small bars. */
function WeekBars({ week, water, off }: { week: number[]; water: Water; off: string }) {
  const most = Math.max(1, ...week);
  return (
    <Svg width={66} height={24}>
      {week.map((m, i) => {
        const h = m ? Math.max(5, (m / most) * 22) : 3;
        return (
          <Rect
            key={i}
            x={i * 9.5}
            y={24 - h}
            width={7}
            height={h}
            rx={m ? 2.5 : 1.5}
            fill={m ? water.fullTop : off}
          />
        );
      })}
    </Svg>
  );
}

interface Drag {
  kind: '' | 'level' | 'pick' | 'all';
  /** the day the finger started from, and where it is now */
  d: number;
  cur: number;
  /** the days it goes over, sideways */
  a: number;
  b: number;
  x: number;
  y: number;
  /** the last point, to leave no holes when it is quick */
  px: number;
  py: number;
  base: number;
  value: number | null;
  /** minutes a point */
  k: number;
  full: number;
  was: Map<number, number>;
  delta: number;
  /** the days it has chosen */
  seen: Set<number>;
  /** what it has changed so far */
  days: Map<number, number>;
  timer: ReturnType<typeof setTimeout> | null;
}

/**
 * The free hours: a month of glasses (foglioOre on the website). A finger up or down in a day changes it, then sideways the days beside
 * it get the same; a tap: back to the usual, a rest day; held, it chooses more days, and they all go up and down together.
 */
export function FreeWindow({ month: start }: { month: number }) {
  const { model, act, words, back, open } = useCal();
  const c = useCl();
  const water = waterOf(c.dark);
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const now = monthOf(model.today);
  const [month, setMonth] = useState(Math.max(now, start));
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);
  const [menu, setMenu] = useState<number | null>(null);
  /** what a finger is changing; once it is saved it is in the model */
  const [draft, setDraft] = useState<{ days: Map<number, number>; of: CalModel } | null>(null);
  const [live, setLive] = useState<{
    kind: Drag['kind'];
    a: number;
    b: number;
    cur: number;
    full: number;
  } | null>(null);
  const drag = useRef<Drag | null>(null);
  useEffect(
    () => () => {
      if (drag.current?.timer) clearTimeout(drag.current.timer);
    },
    [],
  );

  const first = firstOf(month);
  const last = first + lengthOf(month) - 1;
  const off = dow(first);
  const rows = rowsOf(month);
  const W = Math.min(620, width) - 40;
  const H = Math.round(
    Math.max(46, Math.min(71, (height - insets.top - insets.bottom - 40 - 330) / rows - GAP)),
  );
  const cell = W / 7;
  const flags = useMemo(() => model.flags(model.root), [model]);
  const alone = useMemo(() => model.alone(), [model]);
  const titles = useMemo(() => model.titles(model.root), [model]);

  const changing = draft?.of === model ? draft.days : null;
  const minutes = (d: number) => changing?.get(d) ?? model.freeOn(d);
  const most = () => {
    let m = 360;
    for (let d = first; d <= last; d++) m = Math.max(m, model.freeOn(d));
    return m;
  };
  const full = live?.full ?? most();
  const place = (d: number) => {
    const i = d - first + off;
    return { col: i % 7, row: Math.floor(i / 7) };
  };
  const total = (l: Iterable<number>) => {
    let n = 0;
    for (const d of l) n += minutes(d);
    return n;
  };

  /* ---------------- what changes ---------------- */

  /** like the usual week: it is no longer a day apart (a week with its own hours keeps it written) */
  const written = (d: number, m: number): [number, number | null] => [
    d,
    m === model.usualOn(d) && !model.times.w[I(d - dow(d))] ? null : m,
  ];
  const save = (l: [number, number][]) => act.freeDays(l.map(([d, m]) => written(d, m)));
  const usual = (d: number): [number, number] => [d, model.usualOn(d)];
  const step = (by: number) => {
    if (!picked) return;
    haptic.tap();
    save(
      [...picked].map((d) => {
        const m = model.freeOn(d);
        return [
          d,
          limit(by > 0 ? Math.floor(m / STEP) * STEP + STEP : Math.ceil(m / STEP) * STEP - STEP),
        ];
      }),
    );
  };
  const swap = (d: number) => {
    const s = new Set(picked);
    if (!s.delete(d)) s.add(d);
    setPicked(s.size ? s : null);
  };
  const wholeColumn = (i: number) => {
    const l: number[] = [];
    for (let d = first; d <= last; d++) if (d >= model.today && dow(d) === i) l.push(d);
    if (!l.length) return;
    haptic.select();
    setMenu(null);
    const s = new Set(picked);
    const all = l.every((d) => s.has(d));
    for (const d of l)
      if (all) s.delete(d);
      else s.add(d);
    setPicked(s.size ? s : null);
  };
  const go = (by: number) => {
    setPicked(null);
    setMenu(null);
    setMonth(Math.max(now, month + by));
  };

  /* ---------------- the finger ---------------- */

  const under = (x: number, y: number) => {
    const col = Math.floor(x / cell);
    const row = Math.floor(y / (H + GAP));
    const d = first + row * 7 + col - off;
    return col >= 0 && col < 7 && row >= 0 && d >= Math.max(first, model.today) && d <= last
      ? d
      : null;
  };
  const show = (g: Drag, days: Map<number, number>) => {
    haptic.select();
    g.days = days;
    setDraft({ days, of: model });
    setLive({ kind: g.kind, a: g.a, b: g.b, cur: g.cur, full: g.full });
  };
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    minDistance: 0,
    shouldCancelWhenOutside: false,
    onBegin: (e) => {
      const d = under(e.x, e.y);
      if (menu !== null && menu !== d) {
        setMenu(null);
        if (!picked) return;
      }
      if (d === null) return;
      const top = most();
      const g: Drag = {
        kind: '',
        d,
        cur: d,
        a: d,
        b: d,
        x: e.x,
        y: e.y,
        px: e.x,
        py: e.y,
        base: model.freeOn(d),
        value: null,
        k: top / H,
        full: top,
        was: new Map(),
        delta: 0,
        seen: new Set([d]),
        days: new Map(),
        timer: null,
      };
      g.timer = setTimeout(() => {
        if (drag.current !== g || g.kind) return;
        g.kind = 'pick';
        haptic.tap();
        setMenu(null);
        setPicked((s) => new Set(s).add(d));
      }, HOLD_MS);
      drag.current = g;
    },
    onUpdate: (e) => {
      const g = drag.current;
      if (!g) return;
      const dx = e.x - g.x;
      const dy = e.y - g.y;
      if (!g.kind) {
        if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
        if (g.timer) clearTimeout(g.timer);
        setMenu(null);
        g.kind = !picked
          ? 'level'
          : picked.has(g.d) && Math.abs(dy) > Math.abs(dx)
            ? 'all'
            : 'pick';
        g.y = e.y;
        if (g.kind === 'all') for (const d of picked!) g.was.set(d, model.freeOn(d));
        if (g.kind === 'pick') setPicked((s) => new Set(s).add(g.d));
      }
      if (g.kind === 'pick') {
        // the days the finger goes over, even when it is quick
        const n = Math.max(1, Math.ceil(Math.hypot(e.x - g.px, e.y - g.py) / 16));
        const more: number[] = [];
        for (let i = 1; i <= n; i++) {
          const d = under(g.px + ((e.x - g.px) * i) / n, g.py + ((e.y - g.py) * i) / n);
          if (d !== null) more.push(d);
        }
        g.px = e.x;
        g.py = e.y;
        if (more.every((d) => g.seen.has(d) || picked?.has(d))) return;
        for (const d of more) g.seen.add(d);
        haptic.select();
        setPicked((s) => new Set([...(s ?? []), ...more]));
        return;
      }
      if (g.kind === 'all') {
        const by = Math.round(((g.y - e.y) * g.k) / STEP) * STEP;
        if (by === g.delta) return;
        g.delta = by;
        show(g, new Map([...g.was].map(([d, m]) => [d, limit(m + by)])));
        return;
      }
      // up and down in its own day; sideways the value stays, and goes to the days beside it on the same line
      const monday = g.d - dow(g.d);
      const col = Math.max(0, Math.min(6, Math.floor(e.x / cell)));
      const d = Math.min(last, Math.max(monday + col, model.today, first));
      let v = g.value ?? g.base;
      if (d === g.d && g.cur === g.d) {
        if (g.value !== null || Math.abs(dy) >= Math.abs(dx))
          v = limit(Math.round((g.base + (g.y - e.y) * g.k) / STEP) * STEP);
      } else g.y = e.y + (v - g.base) / g.k; // coming back it goes on from here
      if (v === g.value && d === g.cur) return;
      g.value = v;
      g.cur = d;
      g.a = Math.min(d, g.d);
      g.b = Math.max(d, g.d);
      show(g, new Map(Array.from({ length: g.b - g.a + 1 }, (_, i) => [g.a + i, v])));
    },
    onFinalize: () => {
      const g = drag.current;
      drag.current = null;
      setLive(null);
      if (!g) return;
      if (g.timer) clearTimeout(g.timer);
      if (!g.kind) {
        haptic.select();
        if (picked) swap(g.d);
        else setMenu(menu === g.d ? null : g.d);
      } else if (g.kind !== 'pick') {
        const l = [...g.days].filter(([d, m]) => m !== model.freeOn(d));
        if (l.length) save(l);
        else setDraft(null);
      }
    },
  });

  /* ---------------- the words ---------------- */

  const days = (n: number) => (n === 1 ? t('cal.un_g') : t('cal.n_g', { n }));
  /** how far the next date is: it helps to decide */
  const toDate = (d: number) => {
    for (let x = d; x < d + 120; x++) {
      const e = titles.get(x);
      if (!e) continue;
      if (x === d) return t('cal.ore_e_il', { n: e.title });
      return x - d === 1
        ? t('cal.ore_un_g', { x: e.title })
        : t('cal.ore_n_g', { n: x - d, x: e.title });
    }
    return words.write(d, { weekday: 'long' });
  };
  let free = 0;
  let more = 0;
  for (let d = Math.max(first, model.today); d <= last; d++)
    free += d === model.today ? Math.max(0, minutes(d) - model.doneOn(d)) : minutes(d);
  for (const [d, m] of changing ?? []) if (d <= model.until) more += m - model.freeOn(d);
  const spare = model.spare() + more;
  const toDo = model.allTime() !== model.spare();
  const week = model.weekAt(first, model.times, 'w');
  const own = !!model.times.m[I(first).slice(0, 7)];
  const year = Math.floor(month / 12);

  const at = live && (live.kind === 'level' || live.kind === 'all') ? place(live.cur) : null;
  const many = !live ? 0 : live.kind === 'all' ? (picked?.size ?? 0) : live.b - live.a + 1;
  const tapped = menu === null ? null : { d: menu, ...place(menu) };
  const below = !!tapped && tapped.row < rows - 2;
  const middle = tapped ? (tapped.col + 0.5) * cell : 0;

  const round = (id: string, label: string, onPress: () => void, what: ReactNode) => (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 37,
        height: 37,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: 'rgba(255,255,255,.2)',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {what}
    </Pressable>
  );
  const option = (id: string, label: string, icon: ReactNode, onPress: () => void) => ({
    id,
    label,
    icon,
    onPress: () => {
      haptic.tap();
      setMenu(null);
      onPress();
    },
  });
  const ink = '#111111';
  const options = !tapped
    ? []
    : [
        ...(minutes(tapped.d) !== model.usualOn(tapped.d)
          ? [
              option(
                'cal-free-back',
                model.usualOn(tapped.d)
                  ? t('cal.torna_a', { n: hm(model.usualOn(tapped.d)) })
                  : t('cal.torna_solito'),
                <Ic name="undo" size={17} color={ink} />,
                () => save([usual(tapped.d)]),
              ),
            ]
          : []),
        ...(minutes(tapped.d)
          ? [
              option(
                'cal-free-rest',
                t('cal.giorno_libero'),
                <Moon size={17} color="#4A4B63" />,
                () => save([[tapped.d, 0]]),
              ),
            ]
          : []),
        option(
          'cal-free-more',
          t('cal.scegli_altri'),
          <Ic name="ok" size={17} width={2.8} color={ink} />,
          () => setPicked(new Set([tapped.d])),
        ),
      ];

  return (
    <View testID="cal-free-window">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: -4 }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={{
              flexShrink: 1,
              marginRight: 6,
              color: c.t,
              fontSize: 28,
              lineHeight: 34,
              fontWeight: '800',
              letterSpacing: -1.4,
            }}
          >
            {words.month(month)}
            {year !== Math.floor(now / 12) ? (
              <Text style={{ color: c.t3, fontSize: 16, fontWeight: '500', letterSpacing: -0.3 }}>
                {` ${year}`}
              </Text>
            ) : null}
          </Text>
          <Arrow testID="cal-free-before" to="left" off={month <= now} onPress={() => go(-1)} />
          <Arrow testID="cal-free-after" to="right" onPress={() => go(1)} />
        </View>
        <Link testID="cal-sheet-done" label={t('cal.fatto')} onPress={back} />
      </View>
      <Text testID="cal-free-total" style={{ color: c.t2, fontSize: 15.5, fontWeight: '500' }}>
        <Text style={{ color: c.t, fontWeight: '700' }}>
          {t('cal.ore_l', { h: hoursText(free) })}
        </Text>
        {toDo ? (
          <Text style={spare < 0 ? { color: c.no } : undefined}>
            {`, ${t(spare < 0 ? 'cal.ore_troppe' : 'cal.ore_avanza', { h: hoursText(Math.abs(spare)) })}`}
          </Text>
        ) : null}
      </Text>

      {picked ? (
        <View
          testID="cal-free-picked"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            height: 54,
            marginTop: 12,
            paddingHorizontal: 9,
            borderRadius: 20,
            backgroundColor: water.full,
          }}
        >
          {round(
            'cal-free-stop',
            t('cal.annulla'),
            () => setPicked(null),
            <Ic name="x" size={16} width={2.6} color="#fff" />,
          )}
          <View style={{ flex: 1, minWidth: 0, marginLeft: 3 }}>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
              style={{ color: '#fff', fontSize: 15.5, fontWeight: '700' }}
            >
              {days(picked.size)}
            </Text>
            <Text
              maxFontSizeMultiplier={1.1}
              style={{ color: 'rgba(255,255,255,.85)', fontSize: 13, fontWeight: '600' }}
            >
              {hm(total(picked))}
            </Text>
          </View>
          {round(
            'cal-free-usual',
            t('cal.torna_solito'),
            () => save([...picked].map(usual)),
            <Ic name="undo" size={17} color="#fff" />,
          )}
          {round(
            'cal-free-off',
            t('cal.giorno_libero'),
            () => save([...picked].map((d) => [d, 0])),
            <Moon size={17} color="#fff" />,
          )}
          {round(
            'cal-free-less',
            t('cal.meno'),
            () => step(-STEP),
            <Ic name="minus" size={17} width={2.6} color="#fff" />,
          )}
          {round(
            'cal-free-plus',
            t('cal.piu'),
            () => step(STEP),
            <Ic name="plus" size={17} width={2.6} color="#fff" />,
          )}
        </View>
      ) : (
        <Pressable
          testID="cal-free-week"
          accessibilityRole="button"
          onPress={() => {
            setMenu(null);
            open({ kind: 'week', month });
          }}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            height: 54,
            marginTop: 12,
            paddingLeft: 16,
            paddingRight: 12,
            borderRadius: 20,
            backgroundColor: water.glass,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <WeekBars week={week} water={water} off={c.t3} />
          <Text
            numberOfLines={1}
            style={{ flex: 1, color: c.t, fontSize: 16, fontWeight: '700', letterSpacing: -0.32 }}
          >
            {own ? t('cal.sett_di', { m: words.month(month) }) : t('cal.mia_sett')}
          </Text>
          <Text style={{ color: c.t2, fontSize: 15, fontWeight: '600' }}>
            {hm(week.reduce((a, b) => a + b, 0))}
          </Text>
          <View style={{ marginLeft: -6 }}>
            <Ic name="right" size={16} color={c.t2} />
          </View>
        </Pressable>
      )}

      <View style={{ flexDirection: 'row', marginTop: 6 }}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <Pressable
            key={i}
            testID={`cal-free-column-${i}`}
            accessibilityRole="button"
            accessibilityLabel={t('cal.tutti_i', { d: words.weekday(i, true) })}
            onPress={() => wholeColumn(i)}
            style={{ flex: 1, height: 36, alignItems: 'center', justifyContent: 'center' }}
          >
            <Text
              maxFontSizeMultiplier={1.1}
              style={{ color: c.t2, fontSize: 12.5, fontWeight: '600' }}
            >
              {words.weekday(i)}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={{ height: rows * (H + GAP) - GAP }}>
        <GestureDetector gesture={pan}>
          <View
            testID="cal-glasses"
            collapsable={false}
            style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
          >
            {Array.from({ length: last - first + 1 }, (_, i) => {
              const d = first + i;
              const p = place(d);
              const m = minutes(d);
              return (
                <Glass
                  key={d}
                  d={d}
                  n={i + 1}
                  x={p.col * cell + 3}
                  y={p.row * (H + GAP)}
                  w={cell - 6}
                  h={H}
                  minutes={m}
                  // never lower than the hours written in it
                  level={m ? Math.max(21, Math.round(Math.min(1, m / full) * H)) : 0}
                  own={m !== model.usualOn(d)}
                  taken={
                    !!picked?.has(d) ||
                    menu === d ||
                    (live?.kind === 'level' && d >= live.a && d <= live.b)
                  }
                  past={d < model.today}
                  today={d === model.today}
                  flag={flags.get(d) ?? 0}
                  alone={alone.has(d)}
                  label={words.write(d, { weekday: 'long', day: 'numeric' })}
                  rest={t('cal.riposo')}
                  c={c}
                  water={water}
                  onStep={(x, by) => save([[x, limit(model.freeOn(x) + by)]])}
                  onOpen={(x) => (picked ? swap(x) : setMenu(x))}
                />
              );
            })}
          </View>
        </GestureDetector>
        {at && live ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: Math.max(0, Math.min(W - 200, (at.col + 0.5) * cell - 100)),
              width: 200,
              bottom: (rows - at.row) * (H + GAP) - GAP + 10,
              alignItems:
                (at.col + 0.5) * cell < 100
                  ? 'flex-start'
                  : (at.col + 0.5) * cell > W - 100
                    ? 'flex-end'
                    : 'center',
            }}
          >
            <View
              style={{
                minWidth: 104,
                paddingHorizontal: 13,
                paddingTop: 7,
                paddingBottom: 8,
                borderRadius: 18,
                backgroundColor: '#fff',
                alignItems: 'center',
                boxShadow: '0 8px 26px rgba(0,0,0,.35)',
              }}
            >
              <Text
                testID="cal-free-bubble"
                maxFontSizeMultiplier={1.1}
                style={{ color: '#000', fontSize: 25, fontWeight: '800', letterSpacing: -1.2 }}
              >
                {minutes(live.cur) ? hm(minutes(live.cur)) : t('cal.giorno_libero')}
              </Text>
              <Text
                maxFontSizeMultiplier={1.1}
                numberOfLines={1}
                style={{ color: '#5C5C63', fontSize: 12.5, fontWeight: '600' }}
              >
                {many > 1
                  ? `${days(many)}, ${hm(live.kind === 'all' && picked ? total(picked) : many * minutes(live.cur))}`
                  : toDate(live.cur)}
              </Text>
            </View>
          </View>
        ) : null}
        {tapped ? (
          <>
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                left: middle - 9,
                width: 18,
                height: 18,
                borderRadius: 4,
                backgroundColor: '#F6F6F9',
                transform: [{ rotate: '45deg' }],
                ...(below
                  ? { top: (tapped.row + 1) * (H + GAP) - 4 }
                  : { bottom: (rows - tapped.row) * (H + GAP) - GAP + 7 }),
              }}
            />
            <View
              testID="cal-free-menu"
              accessibilityViewIsModal
              style={{
                position: 'absolute',
                left: Math.max(0, Math.min(W - 214, middle - 107)),
                width: 214,
                borderRadius: 20,
                backgroundColor: '#F6F6F9',
                boxShadow: '0 10px 34px rgba(0,0,0,.4)',
                ...(below
                  ? { top: (tapped.row + 1) * (H + GAP) + 2 }
                  : { bottom: (rows - tapped.row) * (H + GAP) - GAP + 13 }),
              }}
            >
              {options.map((o, i) => (
                <Pressable
                  key={o.id}
                  testID={o.id}
                  accessibilityRole="button"
                  onPress={o.onPress}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 48,
                    marginHorizontal: 16,
                    borderTopWidth: i ? 1 : 0,
                    borderTopColor: 'rgba(0,0,0,.12)',
                    opacity: pressed ? 0.5 : 1,
                  })}
                >
                  {o.icon}
                  <Text
                    numberOfLines={1}
                    style={{ flex: 1, color: ink, fontSize: 16, fontWeight: '600' }}
                  >
                    {o.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}
      </View>
      <Text
        style={{
          marginTop: 14,
          color: c.t2,
          fontSize: 13.5,
          fontWeight: '500',
          textAlign: 'center',
        }}
      >
        {t(picked ? 'cal.ore_aiuto2' : 'cal.ore_aiuto')}
      </Text>
    </View>
  );
}
