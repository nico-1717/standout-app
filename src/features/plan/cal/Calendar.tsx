import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Reanimated, { SlideInDown, useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import type { SqlDb } from '@/core/db/sqldb';
import { getState, setState } from '@/core/sync/engine';
import { useToast } from '@/features/pomodoro/ChoiceSheet';
import { LowSheet } from '@/features/projects/LowSheet';
import { PageMovesContext, useScrollBridge } from '@/features/projects/ScrollBridge';
import { Text } from '@/ui/CappedText';
import { useFloatingDock, useFloatingTop } from '@/ui/floatingDock';
import { haptic } from '@/ui/motion';

import {
  layRoll,
  samePlace,
  monthAtTop,
  placeOf,
  ROLL,
  rollFrom,
  VIEWS,
  type MonthsSeen,
  type Tool,
} from '../calGrid';
import { fullTime, GLASS_FOOT, glassHeight, weekHeights } from '../dayGlass';
import {
  CalModel,
  firstOf,
  hm,
  hoursText,
  I,
  mix,
  monthOf,
  N,
  wordColor,
  type Pen,
} from '../calModel';
import { CalContext, useCalActions, type CalApi, type CalPage } from './api';
import { CalBoard } from './CalBoard';
import { DateWindow, DeadlineWindow } from './DateWindow';
import { DayWindow, PriorityWindow, TodayWindow, UntilWindow } from './DayWindows';
import { ForMeWindow } from './ForMe';
import { FreeWindow } from './FreeWindow';
import { Bottle, InkClock } from './Ink';
import { InkWindow } from './InkWindow';
import { useCl } from './look';
import { OverviewWindow } from './Overview';
import { Go, Ic } from './parts';
import { Pens, TRAY_H } from './Pens';
import { PickWindow } from './PickWindow';
import { RestBubble } from './RestBubble';
import { strokeOf, type RestOf, type StrokeDraft } from './strokeOf';
import { TimelineWindow } from './Timeline';
import { WeekWindow } from './WeekWindow';
import { useCalWords, type CalWords } from './words';

const VIEW_KEY = 'calendar.months';
const LEFTOVERS_KEY = 'calendar.leftovers';
const REST_KEY = 'calendar.rest';
const TIME_KEY = 'calendar.time';
const EDGE = 20;
/** the measures of the page: today's line, the month's name, the names of the days, the line under the month */
const TODAY_H = 66;
const TITLE_H = 60;
const DAYS_H = 32;
/** the line over the pens: the pen taken, undo, the bottle */
const INFO_H = 71;
/** how much of the plan is read around the month one looks at, and how far one goes before it is read again */
const AROUND = 14;
const AWAY = 9;
/** the longest Pomodoro */
const MOST = 600;

const yearOf = (month: number) => Math.floor(month / 12);

const savedView = (db: SqlDb): MonthsSeen => {
  const v = Number(getState(db, VIEW_KEY));
  return VIEWS.find((x) => x === v) ?? 1;
};

function Window({ page, top }: { page: CalPage; top: boolean }) {
  switch (page.kind) {
    case 'today':
      return <TodayWindow />;
    case 'day':
      return <DayWindow day={page.day} />;
    case 'pick':
      return <PickWindow {...page} />;
    case 'date':
      return <DateWindow {...page} />;
    case 'ink':
      return <InkWindow of={page.of} />;
    case 'until':
      return <UntilWindow />;
    case 'free':
      return <FreeWindow month={page.month ?? 0} />;
    case 'week':
      return <WeekWindow month={page.month} />;
    case 'overview':
      return <OverviewWindow />;
    case 'timeline':
      return <TimelineWindow />;
    case 'deadline':
      return <DeadlineWindow id={page.id} which={page.which} />;
    case 'forme':
      return <ForMeWindow top={top} />;
    case 'priority':
      return <PriorityWindow />;
  }
}

/** Today in a line: what is left, what comes first, and a bar for each thing to do. */
function TodayLine({ api }: { api: CalApi }) {
  const c = useCl();
  const { t } = useTranslation();
  const { model } = api;
  const list = model.todo();
  const left = list.reduce((n, x) => n + x.left, 0);
  const next = list.find((x) => x.left);
  const bars = [...list].sort((a, b) => b.done / b.goal - a.done / a.goal);
  return (
    <Pressable
      testID="cal-recap"
      accessibilityRole="button"
      onPress={() => api.open({ kind: 'today' })}
      style={{ height: TODAY_H }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <Text style={{ color: c.t2, fontSize: 15, fontWeight: '600' }}>{t('cal.oggi')}</Text>
        <Text style={{ flex: 1, color: c.t, fontSize: 15, fontWeight: '700' }} numberOfLines={1}>
          {!list.length
            ? t('cal.oggi_niente')
            : left
              ? t('cal.resta_oggi', { h: hm(left) })
              : t('cal.oggi_fatto')}
        </Text>
        {next ? (
          <>
            <Text
              numberOfLines={1}
              style={{
                flexShrink: 1,
                color: wordColor(next.pen.own, c.dark),
                fontSize: 15,
                fontWeight: '600',
              }}
            >
              {next.pen.name}, {hm(next.left)}
            </Text>
            <Go
              testID="cal-recap-go"
              color={next.pen.own}
              label={t('cal.avvia', { n: next.pen.name })}
              onPress={() => api.start(next.project, next.left)}
            />
          </>
        ) : null}
      </View>
      {list.length ? (
        <View style={{ flexDirection: 'row', gap: 3, marginTop: 4 }}>
          {bars.map((x) => (
            <View
              key={x.project}
              style={{
                flex: x.goal,
                minWidth: 6,
                height: 6,
                borderRadius: 3,
                overflow: 'hidden',
                backgroundColor: mix(x.pen.own, c.bg, 0.36),
              }}
            >
              <View
                style={{
                  width: `${x.left ? (x.done / x.goal) * 100 : 100}%`,
                  height: 6,
                  backgroundColor: mix(x.pen.own, c.dark ? '#ffffff' : '#000000', 0.92),
                }}
              />
            </View>
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

/** What is said of the pen taken, or of everybody: the hours left, on how many days. */
function pencilText(
  model: CalModel,
  pen: Pen | null,
  t: (k: string, v?: Record<string, unknown>) => string,
): {
  title: string;
  hours?: string;
  sub: string;
  bad?: boolean;
  /** the hours highlighted, on the days to come */
  lit?: string;
} {
  if (!pen) {
    if (!model.pens.size) return { title: '', sub: t('cal.vuoto') };
    const few = model.tooFewDays();
    const spare = model.spare();
    // when everything fits there is nothing to say
    if (!few && spare >= 0) return { title: '', sub: '' };
    return {
      title: few
        ? `${few.name}, ${t('cal.ore_corto', { h: hoursText(few.short) })}`
        : t('cal.non_ci_sta'),
      bad: true,
      sub: t('cal.da_fare_tempo', {
        a: hoursText(model.taken()),
        b: hoursText(model.allTime()),
      }),
    };
  }
  const left = model.left(pen.id);
  const list = model.daysToCome(pen.id);
  const days = list.length;
  const lit = days ? hoursText(list.reduce((n, d) => n + model.hoursOn(pen.id, d), 0)) : undefined;
  const hours = left ? hoursText(left) : undefined;
  // if it does not all fit, that is the thing to know
  if (left && days && pen.short >= 30)
    return {
      title: pen.name,
      hours,
      bad: true,
      lit,
      sub: t('cal.ore_corto', { h: hoursText(pen.short) }),
    };
  // what repeats has its hours already: how much, not «give it some hours»
  const again =
    !left && pen.week
      ? pen.week.every((m) => m === pen.week![0])
        ? t('cal.ogni_giorno', { h: hm(pen.week[0]!) })
        : t('cal.a_settimana', { h: hm(pen.week.reduce((a, b) => a + b, 0)) })
      : null;
  const sub = days
    ? days === 1
      ? t('cal.un_g')
      : t('cal.n_g', { n: days })
    : (again ?? t(left ? 'cal.evidenzia' : 'cal.dai_ore'));
  return { title: pen.name, hours, sub, lit };
}

/** The name of the month, how many are seen, the overview and the timeline. It is there twice: in the page, and still at the top while the page scrolls. */
function MonthBar({
  name,
  year,
  free,
  view,
  still,
  onView,
  onOpen,
  onFree,
}: {
  name: string;
  /** null = there is no room for it */
  year: number | null;
  /** the free hours left in the months seen: the way in to change them; null = they are over */
  free: string | null;
  view: MonthsSeen;
  still?: boolean;
  onView: (v: MonthsSeen) => void;
  onOpen: (page: 'overview' | 'timeline') => void;
  onFree: () => void;
}) {
  const c = useCl();
  const { t } = useTranslation();
  const id = (x: string) => (still ? `cal-top-${x}` : `cal-${x}`);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
        height: TITLE_H,
        paddingTop: 4,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          testID={id('month')}
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.65}
          style={{ color: c.t, fontSize: 29, fontWeight: '800', letterSpacing: -1.45 }}
        >
          {name}
          {year !== null ? (
            <Text style={{ color: c.t3, fontSize: 16, fontWeight: '500', letterSpacing: -0.3 }}>
              {' '}
              {year}
            </Text>
          ) : null}
        </Text>
        {free !== null ? (
          <Pressable
            testID={id('free')}
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 12, right: 16 }}
            onPress={onFree}
            style={({ pressed }) => ({
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 2,
              height: 18,
              marginTop: -3,
              opacity: pressed ? 0.5 : 1,
            })}
          >
            <Text
              maxFontSizeMultiplier={1.1}
              style={{ color: c.link, fontSize: 13.5, fontWeight: '700' }}
            >
              {free}
            </Text>
            <Ic name="right" size={13} width={2.8} color={c.link} />
          </Pressable>
        ) : null}
      </View>
      <View
        accessibilityLabel={t('cal.mesi')}
        style={{ flexDirection: 'row', padding: 2, borderRadius: 18, backgroundColor: c.soft }}
      >
        {VIEWS.map((v) => {
          const on = v === view;
          return (
            <Pressable
              key={v}
              testID={id(`months-${v}`)}
              accessibilityRole="button"
              accessibilityLabel={t(v === 1 ? 'cal.un_mese' : 'cal.n_mesi', { n: v })}
              accessibilityState={{ selected: on }}
              hitSlop={{ top: 6, bottom: 6 }}
              onPress={() => {
                haptic.select();
                onView(v);
              }}
              style={{
                width: 30,
                height: 32,
                borderRadius: 16,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? c.t : 'transparent',
              }}
            >
              <Text
                maxFontSizeMultiplier={1}
                style={{ color: on ? c.bg : c.t2, fontSize: 13.5, fontWeight: '700' }}
              >
                {v}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {(
        [
          ['overview', t('cal.panoramica'), 'M5 19v-6M10 19V5M15 19v-9M20 19v-4'],
          ['timeline', t('cal.linea'), 'M4 6h9M8 12h11M5 18h7'],
        ] as const
      ).map(([page, label, d]) => (
        <Pressable
          key={page}
          testID={id(`open-${page}`)}
          accessibilityRole="button"
          accessibilityLabel={label}
          hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
          onPress={() => onOpen(page)}
          style={({ pressed }) => ({
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: c.soft,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          })}
        >
          <Svg width={17} height={17} viewBox="0 0 24 24">
            <Path d={d} stroke={c.t} strokeWidth={2.6} strokeLinecap="round" fill="none" />
          </Svg>
        </Pressable>
      ))}
    </View>
  );
}

function WeekDays({ words }: { words: CalWords }) {
  const c = useCl();
  return (
    <View
      accessibilityElementsHidden
      style={{ flexDirection: 'row', height: DAYS_H, alignItems: 'center' }}
    >
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <Text
          key={i}
          maxFontSizeMultiplier={1}
          style={{
            flex: 1,
            color: c.t3,
            fontSize: 11.5,
            fontWeight: '600',
            textAlign: 'center',
          }}
        >
          {words.weekday(i)}
        </Text>
      ))}
    </View>
  );
}

/** For a page that says nothing of how it moves. */
const NO_MOVES = new Animated.Value(0);

/**
 * The calendar of the projects, like one on a table with the highlighters (calendario.js on the website). The pens are the projects:
 * one takes one, passes it over the days, puts it down. Highlighting is enough: the hours of the project are shared among its days
 * by themselves. In a project (`root`) its pen is already the first.
 *
 * The months are one under the other: the page scrolls, what is over them goes away and the name of the month stays at the top; the line
 * of the pen taken and the pens are always over them.
 */
export function Calendar({
  root,
  head,
  screen,
  pages,
  onPages,
  under,
}: {
  root: string | null;
  /** where its part of the page starts */
  head: number;
  /** how high the screen is, down to the bar of the pages */
  screen: number;
  /** the windows open, one over the other; the page that hosts the calendar opens some of them too */
  pages: CalPage[];
  onPages: (next: CalPage[] | ((old: CalPage[]) => CalPage[])) => void;
  /** inside another page (the planner): the height of the bar that stays over it. Then there is only the calendar, without «Today» */
  under?: number;
}) {
  const c = useCl();
  const { t } = useTranslation();
  const router = useRouter();
  const bridge = useScrollBridge();
  const moves = useContext(PageMovesContext);
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const { services, version, changed } = useApp();
  const { plan, projects, planner, db } = services!;
  const window = useWindowDimensions();
  const [W, setW] = useState(window.width - 2 * EDGE);

  const thisMonth = monthOf(N(plan.today()));
  const [view, setView] = useState<MonthsSeen>(() => savedView(db));
  /** the month at the top, and the one the roll starts from */
  const [month, setMonth] = useState(() =>
    view === 12 ? thisMonth - (thisMonth % 12) : thisMonth,
  );
  const [first, setFirst] = useState(month);
  /** the plan is read around this month */
  const [centre, setCentre] = useState(month);
  if (Math.abs(month - centre) > AWAY) setCentre(month);
  /** the month one was looking at before the whole year: there one goes back, not to January */
  const [before, setBefore] = useState(thisMonth);
  const [sel, setSel] = useState<string | null>(root);
  /** the pen put back last: nothing is taken, but the pens stay the ones one was looking at */
  const [shelf, setShelf] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>(null);
  /** the month shows the hours of the highlighted days */
  const [hours, setHours] = useState(false);
  /** the clock near the tank: all the time of each day, until it is tapped again */
  const [time, setTime] = useState(() => getState(db, TIME_KEY) === '1');
  /** what the Rest pen puts to rest: the last choice stays */
  const [restOf, setRestOf] = useState<RestOf>(() =>
    getState(db, REST_KEY) === 'repeats' ? 'repeats' : 'all',
  );
  /** the bubble over the Rest pen, where one chooses */
  const [bubble, setBubble] = useState(false);

  /* every morning, and after every change, what was not done goes to the days after */
  useEffect(() => {
    // once: the days marked by the old Plan page
    let cleaned = false;
    if (getState(db, LEFTOVERS_KEY) !== '1') {
      cleaned = plan.dropLeftovers();
      setState(db, LEFTOVERS_KEY, '1');
    }
    if (plan.redistribute() || cleaned) changed();
  }, [plan, db, version, changed]);

  const from = Math.min(centre, thisMonth) - AROUND;
  const to = Math.max(centre, thisMonth) + 24 + AROUND;
  const model = useMemo(() => {
    void version;
    return new CalModel(plan.calendar(I(firstOf(from)), I(firstOf(to))), root);
  }, [plan, version, from, to, root]);
  const words = useCalWords(model.today);
  // a project that is gone takes its pen away
  if (sel && !model.pens.has(sel)) setSel(root && model.pens.has(root) ? root : null);
  if (shelf && !model.pens.has(shelf)) setShelf(null);
  const pen = sel ? (model.pens.get(sel) ?? null) : null;
  const allTime = time && view === 1 && !(hours && pen);
  const act = useCalActions({ plan, projects, planner }, model, changed);

  /* ---------------- where everything goes ---------------- */

  const [top, setTop] = useState(0);
  /** where the name of the month is in the page */
  const bare = under !== undefined;
  /** what is over the name of the month when it stays at the top: the clock, or the bar of the page around */
  const cap = under ?? insets.top;
  const nameAt = head + top + (root || bare ? 0 : TODAY_H);
  const above = nameAt + TITLE_H;
  // the website's page is a little longer: there the bar of the pens has the menu in it
  const tall = screen + 26;
  const low = Math.max(0, Math.min(44, Math.min(above + DAYS_H, 380) + 542 - tall));
  const roomFor = (v: MonthsSeen) =>
    Math.max(
      v === 12 ? 420 : low || root ? 205 : 250,
      tall - Math.min(above + (v === 1 ? DAYS_H : 0), 380) - (v === 1 ? 292 : 222) + low,
    );
  const room = roomFor(view);
  // the lines with a date leave room for its flag: the roll changes only when these days do
  const datedKey = useMemo(() => [...model.titles(root).keys()].sort().join(), [model, root]);
  const dated = useMemo(() => new Set(datedKey ? datedKey.split(',').map(Number) : []), [datedKey]);
  /** the time of every day: each week is as tall as its tallest day; the roll changes only when these heights do */
  const weeksKey = useMemo(
    () => (allTime ? JSON.stringify(weekHeights(model, first, ROLL, dated)) : ''),
    [allTime, model, first, dated],
  );
  const tallest = glassHeight(fullTime(model));
  const roll = useMemo(
    () =>
      layRoll(
        W,
        view,
        first,
        room,
        dated,
        weeksKey
          ? { tall: tallest, foot: GLASS_FOOT, weeks: JSON.parse(weeksKey) as number[][] }
          : null,
      ),
    [W, view, first, room, dated, weeksKey, tallest],
  );
  /** the page is here when the name of the month gets to the top, and stays there */
  const stick = Math.max(0, nameAt - cap);
  const roof = cap + TITLE_H + (view === 1 ? DAYS_H : 0);
  const floor = screen - TRAY_H + low - (view === 1 ? INFO_H : -30);
  const place = useMemo(() => ({ stick, roof, floor, screen }), [stick, roof, floor, screen]);

  /* ---------------- going to a month ---------------- */

  const [jump, setJump] = useState({ to: 0, n: 0 });
  /** where the page has to go as soon as the new months are there */
  const goal = useRef<number | null>(null);
  /** while the page is on its way the name is already the one of the month it goes to */
  const going = useRef<{ month: number; y: number; until: number } | null>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(
    () =>
      moves?.listen((y) => {
        setStuck(y >= stick - 0.5);
        const g = going.current;
        if (g && (Math.abs(g.y - y) < 2 || Date.now() > g.until)) going.current = null;
        if (!going.current) setMonth(monthAtTop(roll, y - stick));
      }),
    [moves, roll, stick],
  );
  useEffect(() => {
    if (goal.current === null) return;
    bridge.scrollTo(goal.current);
    goal.current = null;
  }, [jump, bridge]);
  // the page starts from its top, and gives it back when one leaves
  useEffect(() => {
    bridge.scrollTo(0);
    return () => bridge.scrollTo(0);
  }, [bridge]);

  // when the weeks get taller (or lower) the one at the top stays there
  const rolled = useRef(roll);
  useEffect(() => {
    const old = rolled.current;
    rolled.current = roll;
    if (old === roll || old.view !== 1 || roll.view !== 1) return;
    if (old.lines[0]!.first !== roll.lines[0]!.first) return;
    if (!old.lines[0]!.quads[0]!.glass && !roll.lines[0]!.quads[0]!.glass) return;
    const page = bridge.offset();
    if (page <= stick || goal.current !== null) return;
    bridge.scrollTo(Math.max(0, Math.round(stick + samePlace(old, roll, page - stick))));
  }, [roll, stick, bridge]);

  /** A month at the top. The first of the roll is seen with the top of the page; before it the roll starts again from there. */
  const goTo = (which: number, v: MonthsSeen, softly = false, clock = allTime) => {
    const m = v === 12 ? which - (which % 12) : which;
    const same = v === view;
    const inside = same && m >= first && m < first + ROLL - 2 * v;
    const start = inside ? first : same && m < first ? m : rollFrom(v, m, thisMonth);
    const next =
      inside && clock === allTime
        ? roll
        : layRoll(
            W,
            v,
            start,
            roomFor(v),
            dated,
            clock && v === 1
              ? {
                  tall: tallest,
                  foot: GLASS_FOOT,
                  weeks: weekHeights(model, start, ROLL, dated),
                }
              : null,
          );
    const at = placeOf(next, m);
    const y = at ? Math.round(stick + at) : 0;
    const far = Math.abs(m - month) > 3 * v;
    setView(v);
    setFirst(start);
    setMonth(m);
    going.current = { month: m, y, until: Date.now() + (softly ? 1500 : 300) };
    if (inside && softly && !far && !still) {
      bridge.scrollTo(y, true);
      return;
    }
    goal.current = y;
    setJump((j) => ({ to: y ? y - stick : -stick, n: j.n + 1 }));
  };
  const seeMonths = (v: MonthsSeen, which?: number, clock = v === 1 && time) => {
    setState(db, VIEW_KEY, String(v));
    if (v === 12 && view !== 12) setBefore(month);
    goTo(
      which ?? (view === 12 && yearOf(before) === yearOf(month) ? before : month),
      v,
      false,
      clock,
    );
  };

  /** with a tool in hand the whole month has to be seen: if the pens cover a part of it, the page goes up */
  const inSight = () => {
    if (view === 12) return;
    const page = bridge.offset();
    const last = roll.lines.findLast((l) => l.first >= month && l.first < month + view);
    if (!last) return;
    const end = stick + roof + last.y + last.h - page;
    const up = Math.min(end - floor, stick - page);
    if (up > 4) bridge.scrollTo(page + up, true);
  };

  /* ---------------- the windows and what they can do ---------------- */

  const showMonth = useRef<(m: number) => void>(() => undefined);
  useEffect(() => {
    showMonth.current = (m) => goTo(m, view);
  });
  const toast = useToast(pages.length ? 24 : 60);
  const { show: say } = toast;
  const start = useCallback(
    (id: string, minutes: number) => {
      onPages([]);
      router.push({
        pathname: '/pomodoro',
        params: {
          project: id,
          ...(minutes ? { min: String(Math.max(1, Math.min(MOST, minutes))), auto: '1' } : {}),
        },
      });
    },
    [onPages, router],
  );
  const api = useMemo(
    (): CalApi => ({
      model,
      repo: plan,
      act,
      words,
      sel,
      open: (p) => onPages((l) => [...l, p]),
      swap: (p) => onPages((l) => [...l.slice(0, -1), p]),
      back: () => onPages((l) => l.slice(0, -1)),
      close: () => onPages([]),
      show: (id, day) => {
        onPages([]);
        setSel(id);
        setShelf(null);
        setTool(null);
        if (day !== undefined && view !== 12) showMonth.current(monthOf(day));
      },
      start,
      say,
    }),
    [model, plan, act, words, sel, onPages, view, start, say],
  );

  const pick = (key: string) => {
    // what one has in hand goes back to its place: nothing stays chosen, the month has its own colours again. The pens stay where they
    // are; only one of the first level without parts goes back among the others at once: they are all there already
    const inHand = tool === 'pen' ? sel : tool ? `*${tool}` : null;
    if (key === inHand) {
      const at = shelf ?? sel;
      setShelf(at && at !== root && (model.parent(at) || model.children(at).length) ? at : null);
      setSel(root);
      setTool(null);
      setHours(false);
      return;
    }
    if (key === '*all') {
      setSel(null);
      setShelf(null);
      setTool(null);
      setHours(false);
      return;
    }
    if (key === '*me') {
      setTool(null);
      api.open({ kind: 'forme' });
      return;
    }
    let next: Tool = 'pen';
    if (key === '*eraser' || key === '*date' || key === '*rest') {
      next = key.slice(1) as 'eraser' | 'date' | 'rest';
    } else {
      setSel(key);
      setShelf(null);
    }
    setTool(next);
    setBubble(next === 'rest');
    inSight();
  };

  const stroke = (s: StrokeDraft): boolean => {
    const { rest, light, marks } = strokeOf(model, s, sel);
    const days = [...marks];
    const rested = act.restDays(rest, light);
    const marked = days.length ? act.mark(sel, days, s.add) : false;
    if (rested || marked) return true;
    // a pen on a rest day alone: it says why nothing happens
    if (s.add && !s.rest && !days.length) say(t('cal.e_riposo'));
    // the eraser on days that only repeat: they are changed where they are made
    if (!s.add) {
      const again = (sel ? model.branch(sel) : [...model.pens.keys()]).find((id) =>
        days.some((d) => model.repeatsOn(id, d)),
      );
      if (again) say(t('cal.si_ripete', { n: model.pen(again).name }));
    }
    return false;
  };

  /* ---------------- the page ---------------- */

  /** with a tool in hand the line over the pens says what it does */
  const inHand =
    tool === 'eraser'
      ? {
          title: t('cal.gomma'),
          sub: pen ? t('cal.m_gomma', { n: pen.name }) : t('cal.m_gomma_tutti'),
        }
      : tool === 'date'
        ? { title: t('cal.data'), sub: t('cal.m_data') }
        : tool === 'rest'
          ? {
              title: t('cal.penna_riposo'),
              sub: t(restOf === 'all' ? 'cal.m_riposo' : 'cal.m_riposo_ogni'),
            }
          : null;
  const trayW = Math.min(W + 2 * 12, window.width);
  const last = month + view - 1;
  const year = yearOf(month);
  const name =
    view === 1
      ? words.month(month)
      : view === 2
        ? `${words.month(month, true)}, ${words.month(last, true)}`
        : view === 4
          ? t('cal.da_a', { a: words.month(month, true), b: words.month(last, true) })
          : String(year);
  const nameRoom = W - 128 - 72 - 21;
  const said: ReturnType<typeof pencilText> =
    inHand ?? pencilText(model, pen, (k, v) => String(t(k as 'cal.oggi', v as never)));
  const spare = model.spare();
  const all = model.allTime();

  /** the free hours are on the page's own colour */
  const glasses = ['free', 'week'].includes(pages.at(-1)?.kind ?? '');

  const bar = {
    name,
    year: view === 1 && name.length * 15 + 46 <= nameRoom ? year : null,
    free:
      firstOf(month + view) > model.today
        ? t('cal.ore_l', {
            h: hoursText(model.freeBetween(firstOf(month), firstOf(month + view) - 1)),
          })
        : null,
    onFree: () => {
      haptic.tap();
      api.open({ kind: 'free', month });
    },
    view,
    onView: (v: MonthsSeen) => seeMonths(v),
    onOpen: (kind: 'overview' | 'timeline') => {
      haptic.tap();
      api.open({ kind });
    },
  };
  /** the line over the pens */
  const info =
    view === 1 ? (
      <View
        pointerEvents="box-none"
        style={{
          // the row of pens comes up over it: its buttons have to stay under the finger
          zIndex: 1,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          minHeight: INFO_H,
          marginHorizontal: EDGE,
          paddingTop: 9,
          borderTopWidth: 1,
          borderTopColor: c.line,
        }}
      >
        <View pointerEvents="box-none" style={{ flex: 1, minWidth: 0 }}>
          {tool === 'rest' ? (
            // the bubble comes back from here
            <Pressable
              testID="cal-rest-of"
              accessibilityRole="button"
              accessibilityState={{ expanded: bubble }}
              hitSlop={8}
              onPress={() => {
                haptic.tap();
                setBubble(!bubble);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
            >
              <Text testID="cal-said" style={{ color: c.t, fontSize: 16, fontWeight: '700' }}>
                {`${said.title} `}
                <Text style={{ color: c.t2, fontWeight: '600' }}>
                  {t(restOf === 'all' ? 'cal.riposo_tutto' : 'cal.riposo_ogni').toLowerCase()}
                </Text>
              </Text>
              <Ic name="down" size={14} width={2.6} color={c.t2} />
            </Pressable>
          ) : (
            <Text
              testID="cal-said"
              numberOfLines={2}
              style={{
                color: inHand ? c.t : pen ? wordColor(pen.color, c.dark) : said.bad ? c.no : c.t,
                fontSize: 16,
                fontWeight: '700',
              }}
            >
              {said.title}
              {said.hours ? (
                <Text style={{ color: c.t, fontWeight: '600' }}>{`  ${said.hours}`}</Text>
              ) : null}
            </Text>
          )}
          <View
            pointerEvents="box-none"
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              marginTop: pen && said.lit ? 3 : 1,
            }}
          >
            <Text
              testID="cal-hint"
              style={{
                flexShrink: 1,
                color: pen && said.bad ? c.no : c.t2,
                fontSize: 13,
                lineHeight: 17,
                fontWeight: '500',
              }}
            >
              {said.sub}
            </Text>
            {pen && said.lit ? (
              // the hours highlighted are a button: the month shows them in place of the days
              <Pressable
                testID="cal-hours"
                accessibilityRole="button"
                accessibilityLabel={t('cal.vedi_ore', { h: said.lit })}
                accessibilityState={{ selected: hours }}
                hitSlop={8}
                onPress={() => {
                  haptic.tap();
                  setHours(!hours);
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 5,
                  height: 28,
                  paddingHorizontal: 11,
                  borderRadius: 14,
                  backgroundColor: hours ? wordColor(pen.color, c.dark) : c.soft,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                })}
              >
                <Svg width={14} height={14} viewBox="0 0 24 24">
                  <Path
                    d="M12 3a9 9 0 1 0 .01 0zM12 7v5l3 2"
                    stroke={hours ? (c.dark ? '#111' : '#fff') : wordColor(pen.color, c.dark)}
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    fill="none"
                  />
                </Svg>
                <Text
                  maxFontSizeMultiplier={1.2}
                  style={{
                    color: hours ? (c.dark ? '#111' : '#fff') : c.t,
                    fontSize: 14,
                    fontWeight: '700',
                  }}
                >
                  {said.lit}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
        <Pressable
          testID="cal-undo"
          accessibilityRole="button"
          accessibilityLabel={t('cal.disfa')}
          accessibilityState={{ disabled: !act.canUndo }}
          disabled={!act.canUndo}
          onPress={() => {
            haptic.tap();
            act.undo();
          }}
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: c.soft,
            opacity: act.canUndo ? 1 : 0.35,
          }}
        >
          <Ic name="undo" size={19} width={2} color={c.t} />
        </Pressable>
        <Pressable
          testID="cal-time"
          accessibilityRole="button"
          accessibilityLabel={t('cal.vedi_tempo')}
          accessibilityState={{ selected: allTime }}
          onPress={() => {
            haptic.tap();
            setHours(false);
            setTime(!allTime);
            setState(db, TIME_KEY, allTime ? '0' : '1');
            // the hours are written in the days only with one month at a time
            if (!allTime && view !== 1) seeMonths(1, undefined, true);
          }}
          style={({ pressed }) => ({
            width: 42,
            height: 42,
            borderRadius: 21,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: allTime ? c.t : c.soft,
            transform: [{ scale: pressed ? 0.95 : 1 }],
          })}
        >
          <Svg width={20} height={20} viewBox="0 0 24 24">
            <Path
              d="M12 3a9 9 0 1 0 .01 0zM12 7v5l3 2"
              stroke={allTime ? c.bg : c.t}
              strokeWidth={2.3}
              strokeLinecap="round"
              fill="none"
            />
          </Svg>
        </Pressable>
        <Pressable
          testID="cal-bottle"
          accessibilityRole="button"
          accessibilityLabel={t('cal.tuo_ink')}
          onPress={() => api.open({ kind: 'ink', of: null })}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            height: 44,
            paddingLeft: 11,
            paddingRight: 15,
            borderRadius: 22,
            backgroundColor: c.soft,
            transform: [{ scale: pressed ? 0.95 : 1 }],
          })}
        >
          <InkClock>
            <Bottle
              minutes={Math.max(0, spare)}
              cap={Math.max(60, all) * 0.5}
              w={26}
              h={36}
              font={0}
              dark={c.dark}
              text={c.t}
            />
          </InkClock>
          <View>
            <Text
              style={{
                color: spare < 0 ? c.no : c.t,
                fontSize: 17,
                fontWeight: '800',
                letterSpacing: -0.5,
                lineHeight: 19,
              }}
            >
              {hoursText(Math.abs(spare))}
            </Text>
            <Text style={{ color: c.t2, fontSize: 11.5, fontWeight: '600' }}>
              {t(spare < 0 ? 'cal.troppo' : 'cal.rimasto')}
            </Text>
          </View>
        </Pressable>
      </View>
    ) : null;
  useFloatingDock(
    <>
      {/* behind the pens there is nothing to see or to touch */}
      <View
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: view === 1 ? 0 : 40,
          bottom: 0,
          backgroundColor: c.bg,
        }}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[`${c.bg}00`, c.bg]}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: view === 1 ? -22 : -6,
          height: view === 1 ? 22 : 46,
        }}
      />
      {info}
      <Pens
        key={root ?? 'all'}
        model={model}
        sel={sel}
        shelf={shelf}
        tool={tool}
        width={trayW}
        low={low}
        onPick={pick}
        onUndo={view !== 1 && act.canUndo ? act.undo : null}
      />
      {tool === 'rest' && bubble && view !== 12 ? (
        <RestBubble
          now={restOf}
          right={(window.width - trayW) / 2 + 10}
          bottom={TRAY_H - low - 3}
          onChoose={(of) => {
            setState(db, REST_KEY, of);
            setRestOf(of);
            setBubble(false);
          }}
        />
      ) : null}
      {pages.length ? null : toast.node}
    </>,
    true,
  );
  const shown = useMemo(
    () =>
      (moves?.y ?? NO_MOVES).interpolate({
        inputRange: [stick - 1, stick],
        outputRange: [0, 1],
        extrapolate: 'clamp',
      }),
    [moves, stick],
  );
  useFloatingTop(
    <>
      {/* under the clock the months are not seen */}
      <View
        pointerEvents="none"
        style={{ height: cap, backgroundColor: bare ? 'transparent' : c.bg }}
      />
      <Animated.View
        testID="cal-top"
        pointerEvents={stuck ? 'auto' : 'none'}
        accessibilityElementsHidden={!stuck}
        style={{ opacity: shown, paddingHorizontal: EDGE, backgroundColor: c.bg }}
      >
        <MonthBar {...bar} still />
        {view === 1 ? <WeekDays words={words} /> : null}
      </Animated.View>
    </>,
  );

  return (
    <CalContext.Provider value={api}>
      <View
        testID="calendar"
        onLayout={(e) => {
          setTop(e.nativeEvent.layout.y);
          setW(Math.floor(e.nativeEvent.layout.width) - 2 * EDGE);
        }}
        style={{ paddingHorizontal: EDGE, paddingBottom: TRAY_H - low + 10 }}
      >
        {root || bare ? null : <TodayLine api={api} />}
        <MonthBar {...bar} />
        {view === 1 ? <WeekDays words={words} /> : null}
        <CalBoard
          model={model}
          roll={roll}
          jump={jump}
          place={place}
          sel={sel}
          tool={tool}
          restOf={restOf}
          hours={hours && pen ? 'pen' : time ? 'all' : null}
          words={words}
          onStroke={stroke}
          onStart={() => setBubble(false)}
          onDay={(d) =>
            api.open(
              tool === 'date' ? { kind: 'date', day: d, project: sel } : { kind: 'day', day: d },
            )
          }
          onMonth={(m) => seeMonths(1, m)}
        />
      </View>
      {pages.length ? (
        <LowSheet
          testID="cal-sheet"
          label={t('cal.calendario')}
          least={pages.some((p) => p.kind === 'pick') ? screen * 0.78 : undefined}
          onClose={api.close}
          style={
            glasses
              ? {
                  backgroundColor: c.bg,
                  borderWidth: c.dark ? 1 : 0,
                  borderBottomWidth: 0,
                  borderColor: c.line,
                }
              : undefined
          }
        >
          {/* inside a window the gestures need their own root */}
          <GestureHandlerRootView style={{ flexGrow: 0, flexShrink: 1 }}>
            <View style={{ flexShrink: 1 }}>
              {pages.map((p, i) => {
                const over = i === pages.length - 1;
                if (p.kind === 'week')
                  // over the month, which can still be seen behind it
                  return (
                    <View
                      key={`${i}-week`}
                      style={{ position: 'absolute', left: 0, right: 0, top: -14, bottom: 0 }}
                    >
                      <Pressable
                        testID="cal-week-out"
                        accessibilityRole="button"
                        accessibilityLabel={t('comune.chiudi')}
                        onPress={api.back}
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          top: 0,
                          bottom: -insets.bottom,
                          borderTopLeftRadius: 30,
                          borderTopRightRadius: 30,
                          backgroundColor: 'rgba(0,0,0,.6)',
                        }}
                      />
                      <Reanimated.View
                        entering={SlideInDown.duration(280)}
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          bottom: -insets.bottom,
                          paddingTop: 24,
                          paddingHorizontal: EDGE,
                          paddingBottom: insets.bottom + 16,
                          borderTopLeftRadius: 30,
                          borderTopRightRadius: 30,
                          backgroundColor: c.sheet,
                        }}
                      >
                        <Window page={p} top={over} />
                      </Reanimated.View>
                    </View>
                  );
                const seen = over || pages[i + 1]?.kind === 'week';
                return (
                  <View
                    // a window stays as it was while another one is over it
                    key={`${i}-${p.kind}-${p.kind === 'ink' ? p.of : ''}`}
                    style={seen ? { flexShrink: 1 } : { display: 'none' }}
                    accessibilityElementsHidden={!over}
                    importantForAccessibility={over ? 'auto' : 'no-hide-descendants'}
                  >
                    {p.kind === 'pick' ? (
                      <View
                        style={{ height: screen * 0.78, paddingTop: 4, paddingHorizontal: EDGE }}
                      >
                        <Window page={p} top={over} />
                      </View>
                    ) : (
                      <ScrollView
                        // the glasses are filled up and down: the window stays still
                        bounces={p.kind !== 'free'}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        automaticallyAdjustKeyboardInsets={false}
                        contentContainerStyle={{
                          paddingTop: 14,
                          paddingHorizontal: EDGE,
                          paddingBottom: 24,
                        }}
                      >
                        <Window page={p} top={over} />
                      </ScrollView>
                    )}
                  </View>
                );
              })}
            </View>
          </GestureHandlerRootView>
          {toast.node}
        </LowSheet>
      ) : null}
    </CalContext.Provider>
  );
}
