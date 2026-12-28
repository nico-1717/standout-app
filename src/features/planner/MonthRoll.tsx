import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import { DayIcon, dayEdge, dayFill, markInk, MonthMark } from './DateMarks';
import { dayOfMonth, monthOf } from './dates';
import type { EventView } from './events';
import { dayColor, eventLook, lookRank } from './looks';
import { minutesOf } from './model';
import {
  firstDay,
  firstMonthOf,
  itemAt,
  MONTHS_SEEN,
  MonthEvents,
  monthIndex,
  offsetsOf,
  rollItems,
  weeksOf,
  type MonthsSeen,
  type RollItem,
} from './monthsLogic';
import { LineIcon } from './PlannerIcons';
import type { PlannerTheme } from './plannerTheme';
import { PickRing } from './PickRing';
import { eventsOn, lanesOfWeek, weightOf, type Look } from './Views';

const SIDE = 8;
const GAP = 3;
const LANE = 15;

/** Quello che un mese disegnato deve sapere dei tocchi: stabile, così un mese non si ridisegna quando la pagina cambia. */
interface Touch {
  day: (d: string) => void;
  hold: (ev: EventView) => void;
  diary: (d: string) => void;
  month: (index: number) => void;
}

/** 1 · 2 · 4 · 12: quanti mesi insieme. */
export function MonthsSwitch(p: {
  pt: PlannerTheme;
  value: MonthsSeen;
  onChange: (v: MonthsSeen) => void;
}) {
  const { pt } = p;
  const { t } = useTranslation();
  return (
    <View
      testID="months-switch"
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        height: 34,
        padding: 2,
        borderRadius: 17,
        backgroundColor: pt.pill,
        borderWidth: 0.5,
        borderColor: pt.pillRing,
      }}
    >
      {MONTHS_SEEN.map((n) => {
        const on = n === p.value;
        return (
          <Pressable
            key={n}
            testID={`months-${n}`}
            accessibilityRole="radio"
            accessibilityLabel={t('planner.n_mesi_vista', { n })}
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => p.onChange(n)}
            style={{
              width: 38,
              borderRadius: 15,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? pt.ink : 'transparent',
            }}
          >
            <Text
              style={{
                color: on ? pt.page : pt.ink3,
                fontSize: 14,
                fontWeight: on ? '700' : '500',
                fontFamily: pt.sans,
              }}
            >
              {n}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * I mesi del calendario uno sotto l'altro, come nel calendario dei progetti: si scorre in giù, e se ne vedono 1, 2, 4 o 12.
 * Con uno ci sono gli eventi scritti; con due diventano lineette, con quattro pallini, con dodici restano solo i giorni
 * colorati (feste, vacanze, viaggi).
 */
export function MonthRoll(
  p: Look & {
    per: MonthsSeen;
    /** il giorno scelto nella pagina: il suo mese sta in cima */
    date: string;
    today: string;
    version: number;
    load: (from: string, to: string) => EventView[];
    diary: (month: string) => Record<string, boolean>;
    bottomPad: number;
    pullHidden: boolean;
    /** in selezione: gli eventi scelti */
    picks: Record<string, true> | null;
    onPickDay: (d: string, events: EventView[]) => void;
    onHold: (ev: EventView) => void;
    onOpenDiary: (d: string) => void;
    /** scorrendo si è arrivati a un altro mese */
    onMonth: (first: string) => void;
    /** toccato un mese quando se ne vedono dodici */
    onOpenMonth: (first: string) => void;
    onName: () => void;
    onPull: () => void;
  },
) {
  const { t } = useTranslation();
  const { pt, per, load, version, categories, calendars } = p;
  const { width: screen, height } = useWindowDimensions();
  // finché la pagina non si misura, quello che resta sotto le barre: i mesi ci sono dal primo disegno
  const [size, setSize] = useState({ w: screen, h: Math.max(300, height - 330) });
  const scale = size.w / 440;
  const wanted = monthIndex(p.date);
  // con due colonne il mese di adesso apre la sua coppia
  const [around] = useState(() => monthIndex(p.today));
  const items = useMemo(() => rollItems(per, around), [per, around]);
  const look = useMemo<Look>(() => ({ pt, categories, calendars }), [pt, categories, calendars]);
  const events = useMemo(() => {
    void version;
    return new MonthEvents(load);
  }, [load, version]);

  /** una settimana del mese da sola: cinque stanno nella pagina con il nome del mese che segue */
  const rowH =
    per === 1
      ? Math.max(74, Math.min(96, (size.h - NAME_H[1] - 20) / 6))
      : (per === 2 ? 53 : per === 4 ? 33 : 20.5) * scale;
  const heightOf = useCallback(
    (i: RollItem) => {
      if (i.kind === 'name') return per === 12 ? NAME_H[12] : NAME_H[1];
      if (per === 12) return 4 * (TITLE_H[12] + 6 * rowH + 12) + 8;
      if (per === 4) return TITLE_H[4] + 6 * rowH + 10;
      return (per === 2 ? TITLE_H[2] : 0) + weeksOf(i.months[0]!).length * rowH + 12;
    },
    [per, rowH],
  );
  const offsets = useMemo(() => offsetsOf(items, heightOf), [items, heightOf]);
  const indexOf = useCallback(
    (m: number) => {
      const at = items.findIndex(
        (i) =>
          (i.kind === 'name' &&
            (i.month === m || (per === 12 && Math.floor(m / 12) * 12 === i.month))) ||
          (per !== 1 && per !== 12 && i.kind === 'months' && i.months.includes(m)),
      );
      return Math.max(0, at);
    },
    [items, per],
  );

  const list = useRef<FlatList<RollItem>>(null);
  const [topMonth, setTopMonth] = useState(wanted);
  // il mese in cui si è arrivati scorrendo: la pagina lo sa già, non deve tornarci da sola
  const told = useRef(wanted);
  const jump = useCallback(
    (m: number) =>
      list.current?.scrollToOffset({ offset: offsets[indexOf(m)] ?? 0, animated: false }),
    [offsets, indexOf],
  );
  const placed = useRef('');
  useEffect(() => {
    const layout = `${per}|${rowH}`;
    if (told.current === wanted && placed.current === layout) return;
    placed.current = layout;
    told.current = wanted;
    jump(wanted);
  }, [per, rowH, wanted, jump]);

  const seenAt = (y: number) => firstMonthOf(items[itemAt(offsets, y + 4)]!);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const m = seenAt(e.nativeEvent.contentOffset.y);
    if (m !== topMonth) setTopMonth(m);
  };
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const m = seenAt(e.nativeEvent.contentOffset.y);
    // con più mesi in vista resta scelto quello che c'era, finché si vede
    const last = m + per - 1;
    if (told.current >= m && told.current <= last) return;
    told.current = m;
    p.onMonth(firstDay(m));
  };

  const latest = useRef(p);
  useEffect(() => {
    latest.current = p;
  });
  const touch = useMemo<Touch>(
    () => ({
      day: (d) => latest.current.onPickDay(d, eventsOn(events.of(monthIndex(d)), d)),
      hold: (ev) => latest.current.onHold(ev),
      diary: (d) => latest.current.onOpenDiary(d),
      month: (m) => latest.current.onOpenMonth(firstDay(m)),
    }),
    [events],
  );

  const monthName = (m: number) => t(`planner.mese_${(m % 12) + 1}`);
  const yearName = (m: number) => String(Math.floor(m / 12));
  const short = (m: number) => monthName(m).slice(0, 3);
  const name = (m: number, title: string, side: string) => (
    <Pressable
      testID={`month-name-${firstDay(m).slice(0, 7)}`}
      accessibilityRole="button"
      onPress={p.onName}
      style={{ flexDirection: 'row', alignItems: 'baseline', gap: 7, paddingHorizontal: 8 }}
    >
      <Text
        style={{
          color: pt.ink,
          fontSize: 26,
          lineHeight: 32,
          fontWeight: pt.style === 'standard' ? '800' : '400',
          letterSpacing: pt.style === 'standard' ? -1.2 : 0,
          fontFamily: pt.serif,
        }}
      >
        {title}
      </Text>
      <Text style={{ color: pt.ink3, fontSize: 16, fontWeight: '500', fontFamily: pt.sans }}>
        {side}
      </Text>
    </Pressable>
  );

  const extra = p.picks;
  const render = ({ item }: { item: RollItem }) => {
    if (item.kind === 'name')
      return (
        <View
          style={{
            height: heightOf(item),
            paddingHorizontal: SIDE,
            paddingTop: 6,
            backgroundColor: pt.page,
          }}
        >
          {per === 12
            ? name(item.month, yearName(item.month), '')
            : name(item.month, monthName(item.month), yearName(item.month))}
          {per === 1 ? <DayLetters pt={pt} /> : null}
        </View>
      );
    if (per === 1)
      return (
        <OneMonth
          look={look}
          month={item.months[0]!}
          events={events.of(item.months[0]!)}
          today={p.today}
          rowH={rowH}
          width={size.w}
          height={heightOf(item)}
          diary={p.diary(firstDay(item.months[0]!).slice(0, 7))}
          picks={extra}
          touch={touch}
        />
      );
    const cols = per === 12 ? 3 : per === 4 ? 2 : 1;
    const gap = per === 12 ? 12 : 16;
    const w = (size.w - 2 * 12 - (cols - 1) * gap) / cols;
    return (
      <View
        style={{
          height: heightOf(item),
          flexDirection: 'row',
          flexWrap: 'wrap',
          columnGap: gap,
          rowGap: 12,
          paddingHorizontal: 12,
        }}
      >
        {item.months.map((m) => (
          <SmallMonth
            key={m}
            look={look}
            month={m}
            title={monthName(m)}
            events={events.of(m)}
            today={p.today}
            per={per}
            rowH={rowH}
            width={w}
            touch={touch}
          />
        ))}
      </View>
    );
  };

  return (
    <View testID="month-view" style={{ flex: 1, backgroundColor: pt.page }}>
      {per === 2 || per === 4 ? (
        <View style={{ paddingHorizontal: SIDE, paddingTop: 6, paddingBottom: 6 }}>
          {name(
            topMonth,
            per === 2
              ? `${short(topMonth)}, ${short(topMonth + 1)}`
              : t('planner.mesi_da_a', { da: short(topMonth), a: short(topMonth + 3) }),
            yearName(topMonth),
          )}
        </View>
      ) : null}
      <View
        style={{ flex: 1 }}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          if (w !== size.w || h !== size.h) setSize({ w, h });
        }}
      >
        <FlatList
          key={per}
          ref={list}
          testID="month-roll"
          data={items}
          keyExtractor={(i) => i.key}
          renderItem={render}
          extraData={extra}
          getItemLayout={(_, index) => ({
            index,
            offset: offsets[index]!,
            length: offsets[index + 1]! - offsets[index]!,
          })}
          initialScrollIndex={indexOf(wanted)}
          initialNumToRender={per === 12 ? 2 : 5}
          maxToRenderPerBatch={4}
          windowSize={5}
          stickyHeaderIndices={
            per === 1 || per === 12
              ? items.flatMap((i, n) => (i.kind === 'name' ? [n] : []))
              : undefined
          }
          showsVerticalScrollIndicator={false}
          scrollEventThrottle={32}
          onScroll={onScroll}
          onMomentumScrollEnd={settle}
          onScrollEndDrag={(e) => {
            if (Math.abs(e.nativeEvent.velocity?.y ?? 0) < 0.05) settle(e);
          }}
          contentContainerStyle={{ paddingBottom: p.bottomPad }}
        />
      </View>
      <Pressable
        testID="month-pull"
        accessibilityRole="button"
        accessibilityLabel={t('planner.mostra_l_elenco_degli_eventi')}
        onPress={p.onPull}
        disabled={p.pullHidden}
        style={{
          opacity: p.pullHidden ? 0 : 1,
          position: 'absolute',
          left: '50%',
          marginLeft: -24,
          bottom: 16,
          width: 48,
          height: 48,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: pt.pill,
          borderWidth: 0.5,
          borderColor: pt.fieldRing,
        }}
      >
        <LineIcon name="chevUp" color={pt.ink2} size={26} />
      </Pressable>
    </View>
  );
}

/** Le altezze delle righe con il nome del mese (con le lettere dei giorni) e dell'anno, e dei nomi piccoli. */
const NAME_H = { 1: 60, 12: 44 } as const;
const TITLE_H = { 2: 26, 4: 27, 12: 22 } as const;

function DayLetters({ pt }: { pt: PlannerTheme }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', paddingTop: 4 }}>
      {[1, 2, 3, 4, 5, 6, 7].map((i) => (
        <Text
          key={i}
          style={{
            flex: 1,
            textAlign: 'center',
            color: pt.ink3,
            fontSize: 9,
            letterSpacing: 1.2,
            textTransform: 'uppercase',
            fontFamily: pt.sans,
          }}
        >
          {t(`planner.gs_${i}`)}
        </Text>
      ))}
    </View>
  );
}

/** Il mese da solo: caselle tonde con gli eventi scritti, le feste che prendono tutta la casella e i viaggi a striscia. */
const OneMonth = memo(function OneMonth(p: {
  look: Look;
  month: number;
  events: EventView[];
  today: string;
  rowH: number;
  width: number;
  height: number;
  diary: Record<string, boolean>;
  picks: Record<string, true> | null;
  touch: Touch;
}) {
  const { t } = useTranslation();
  const { look, events, today, touch } = p;
  const { pt } = look;
  const cellW = (p.width - 2 * SIDE - 6 * GAP) / 7;
  const lines = Math.max(1, Math.floor((p.rowH - GAP - 24) / LANE));
  return (
    <View style={{ height: p.height, paddingHorizontal: SIDE }}>
      {weeksOf(p.month).map(({ monday, days }) => {
        const mine = days.filter((d): d is string => d !== null);
        const { lanes, barred } = lanesOfWeek(events, monday, {
          from: mine[0]!,
          to: mine[mine.length - 1]!,
        });
        return (
          <View
            key={monday}
            style={{ height: p.rowH, flexDirection: 'row', gap: GAP, paddingBottom: GAP }}
          >
            {days.map((d, col) => {
              if (!d) return <View key={col} style={{ width: cellW }} />;
              const isToday = d === today;
              const here = eventsOn(events, d);
              const list = here
                .filter((e) => !(e.days > 1 && barred.has(e.uid)))
                .sort(
                  (a, b) =>
                    lookRank[eventLook(a, look).look] - lookRank[eventLook(b, look).look] ||
                    weightOf(a) - weightOf(b) ||
                    Number(b.allDay) - Number(a.allDay) ||
                    minutesOf(a.start) - minutesOf(b.start),
                );
              const under = lanes.reduce(
                (n, lane, k) => (lane.some((b) => col >= b.col && col < b.col + b.len) ? k + 1 : n),
                0,
              );
              // una festa o una vacanza prende tutta la casella; con il suo disegno occupa due righe
              const feast = dayColor(here, look);
              const drawn = list[0] && eventLook(list[0], look).look === 'day' ? 1 : 0;
              const fits = Math.max(1, lines - under - drawn);
              const room = list.length > fits ? Math.max(1, fits - 1) : fits;
              return (
                <Pressable
                  key={d}
                  testID={`month-day-${d}`}
                  accessibilityRole="button"
                  onPress={() => touch.day(d)}
                  style={{
                    width: cellW,
                    borderRadius: 12,
                    backgroundColor: feast ? dayFill(pt, feast) : pt.card,
                    borderWidth: feast ? 1 : 0.5,
                    borderColor: feast ? dayEdge(pt, feast) : pt.hair,
                    paddingTop: 3,
                    paddingHorizontal: 3,
                    paddingBottom: 2,
                    gap: 2,
                    opacity: d < today && !p.picks ? 0.45 : 1,
                  }}
                >
                  <View
                    style={{
                      alignSelf: 'center',
                      width: 20,
                      height: 20,
                      marginVertical: -1,
                      borderRadius: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: isToday ? pt.accent : 'transparent',
                    }}
                  >
                    <Text
                      style={{
                        color: isToday ? pt.onAccent : feast ? markInk(pt, feast, 0.4) : pt.ink2,
                        fontSize: isToday ? 13.5 : 15,
                        lineHeight: 18,
                        fontWeight: isToday ? '700' : pt.style === 'standard' ? '600' : '400',
                        fontFamily: pt.serif,
                      }}
                    >
                      {dayOfMonth(d)}
                    </Text>
                  </View>
                  {under ? <View style={{ height: under * LANE - 2 }} /> : null}
                  {list.slice(0, room).map((e) => (
                    <Pressable
                      key={e.uid}
                      testID={`month-ev-${e.uid}`}
                      accessibilityLabel={e.title}
                      delayLongPress={280}
                      onLongPress={() => touch.hold(e)}
                      onPress={() => (p.picks ? touch.hold(e) : touch.day(d))}
                    >
                      <MonthMark pt={pt} title={e.title} look={eventLook(e, look)} />
                      {p.picks?.[e.uid] ? <PickRing pt={pt} radius={6} /> : null}
                    </Pressable>
                  ))}
                  {list.length > room ? (
                    <Text
                      style={{
                        color: pt.ink3,
                        fontSize: 7.5,
                        textAlign: 'center',
                        fontFamily: pt.sans,
                      }}
                    >
                      +{list.length - room}
                    </Text>
                  ) : null}
                  {p.diary[d] ? (
                    <Pressable
                      testID={`month-diary-${d}`}
                      accessibilityRole="button"
                      accessibilityLabel={t('planner.leggi_il_diario_di_questo')}
                      hitSlop={6}
                      onPress={() => touch.diary(d)}
                      style={{
                        position: 'absolute',
                        right: 4,
                        bottom: 4,
                        width: 11,
                        height: 11,
                        borderRadius: 3.5,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: pt.accentWash,
                      }}
                    >
                      <LineIcon name="book" color={pt.accentInk} size={7} />
                    </Pressable>
                  ) : null}
                </Pressable>
              );
            })}
            {lanes.map((lane, k) =>
              lane.map((b) => {
                const l = eventLook(b.ev, look);
                const start = b.opens ? 2 : 1;
                const width = b.len * cellW + (b.len - 1) * GAP - start - (b.closes ? 2 : 1);
                const past = days[b.col + b.len - 1]! < today;
                return (
                  <Pressable
                    key={`${b.ev.uid}-${k}`}
                    testID={`month-bar-${b.ev.uid}`}
                    accessibilityLabel={b.ev.title}
                    delayLongPress={280}
                    onLongPress={() => touch.hold(b.ev)}
                    onPress={(e) => {
                      if (p.picks) return touch.hold(b.ev);
                      const at = Math.floor(e.nativeEvent.locationX / (cellW + GAP));
                      touch.day(days[Math.min(b.col + b.len - 1, b.col + Math.max(0, at))]!);
                    }}
                    style={{
                      position: 'absolute',
                      top: 22 + k * LANE,
                      left: b.col * (cellW + GAP) + start,
                      width,
                      height: 13,
                      paddingHorizontal: 4,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 3,
                      borderRadius: 4.5,
                      backgroundColor: mix(l.color, pt.card, l.look === 'day' ? 0.5 : 0.34),
                      opacity: past && !p.picks ? 0.45 : 1,
                    }}
                  >
                    {b.opens && l.icon ? (
                      <DayIcon name={l.icon} color={markInk(pt, l.color)} size={9} />
                    ) : null}
                    <Text
                      numberOfLines={1}
                      style={{ color: pt.ink, fontSize: 8, fontFamily: pt.sans, flexShrink: 1 }}
                    >
                      {b.opens ? b.ev.title : `… ${b.ev.title}`}
                    </Text>
                    {p.picks?.[b.ev.uid] ? <PickRing pt={pt} radius={6} /> : null}
                  </Pressable>
                );
              }),
            )}
          </View>
        );
      })}
    </View>
  );
});

/** Un mese piccolo (due, quattro o dodici insieme): i numeri, i giorni colorati e, se c'è posto, un segno per evento. */
const SmallMonth = memo(function SmallMonth(p: {
  look: Look;
  month: number;
  title: string;
  events: EventView[];
  today: string;
  per: MonthsSeen;
  rowH: number;
  width: number;
  touch: Touch;
}) {
  const { look, events, today, per, touch, rowH } = p;
  const { pt } = look;
  const cell = p.width / 7;
  const gap = per === 12 ? 1.2 : 2;
  const font = per === 2 ? 16 : per === 4 ? 12.5 : 9;
  const now =
    monthOf(today) - 1 === p.month % 12 && today.startsWith(firstDay(p.month).slice(0, 7));
  const inside = (
    <>
      <Text
        style={{
          height: TITLE_H[per as 2 | 4 | 12],
          paddingLeft: 2,
          color: now ? pt.accentInk : pt.ink,
          fontSize: per === 2 ? 17 : per === 4 ? 16 : 13.5,
          fontWeight: pt.style === 'standard' ? '700' : '400',
          letterSpacing: -0.4,
          fontFamily: pt.serif,
        }}
      >
        {p.title}
      </Text>
      {weeksOf(p.month).map(({ monday, days }) => (
        <View key={monday} style={{ height: rowH, flexDirection: 'row' }}>
          {days.map((d, i) => {
            if (!d) return <View key={i} style={{ width: cell }} />;
            const here = events.length ? eventsOn(events, d) : [];
            const looks = here.map((e) => ({ e, l: eventLook(e, look) }));
            const feast = here.length ? dayColor(here, look) : null;
            const single = looks.find((x) => x.l.look === 'day' && !x.e.multiday)?.l;
            const marks = looks.filter((x) => x.l.look !== 'day').map((x) => x.l.color);
            const isToday = d === today;
            const number = (
              <View
                style={{
                  minWidth: font * 1.64,
                  height: font * 1.64,
                  borderRadius: font,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: isToday ? pt.accent : 'transparent',
                }}
              >
                <Text
                  maxFontSizeMultiplier={1.1}
                  style={{
                    color: isToday ? pt.onAccent : feast ? markInk(pt, feast, 0.45) : pt.ink,
                    fontSize: font,
                    fontWeight: isToday ? '700' : '600',
                    fontVariant: ['tabular-nums'],
                    fontFamily: pt.sans,
                  }}
                >
                  {dayOfMonth(d)}
                </Text>
              </View>
            );
            const box = {
              flex: 1,
              borderRadius: Math.min(11, rowH * 0.28),
              alignItems: 'center',
              justifyContent: per === 2 ? 'flex-start' : 'center',
              paddingTop: per === 2 ? 1 : 0,
              backgroundColor: feast ? mix(feast, pt.card, 0.3) : 'transparent',
              borderWidth: feast ? 0.8 : 0,
              borderColor: feast ? dayEdge(pt, feast) : 'transparent',
              opacity: d < today ? 0.45 : 1,
            } as const;
            const body = (
              <View style={box}>
                {number}
                {per === 2 && single?.icon ? (
                  <DayIcon name={single.icon} color={single.color} size={11} />
                ) : null}
                {marks.length && per === 2 ? (
                  <View style={{ position: 'absolute', left: 6, right: 6, bottom: 5, gap: 2 }}>
                    {marks.slice(0, single ? 1 : 3).map((c, k) => (
                      <View key={k} style={{ height: 4, borderRadius: 2, backgroundColor: c }} />
                    ))}
                  </View>
                ) : null}
                {marks.length && per === 4 ? (
                  <View style={{ position: 'absolute', bottom: 2, flexDirection: 'row', gap: 2 }}>
                    {marks.slice(0, 3).map((c, k) => (
                      <View
                        key={k}
                        style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: c }}
                      />
                    ))}
                  </View>
                ) : null}
              </View>
            );
            const place = { width: cell, paddingRight: gap, paddingBottom: gap } as const;
            return per === 12 ? (
              <View key={d} style={place}>
                {body}
              </View>
            ) : (
              <Pressable
                key={d}
                testID={`month-day-${d}`}
                accessibilityRole="button"
                onPress={() => touch.day(d)}
                style={place}
              >
                {body}
              </Pressable>
            );
          })}
        </View>
      ))}
    </>
  );
  const size = {
    width: p.width,
    height: TITLE_H[per as 2 | 4 | 12] + (per === 2 ? weeksOf(p.month).length : 6) * rowH,
  };
  // con dodici i giorni sono troppo piccoli per un dito: si tocca il mese
  return per === 12 ? (
    <Pressable
      testID={`month-open-${firstDay(p.month).slice(0, 7)}`}
      accessibilityRole="button"
      accessibilityLabel={p.title}
      onPress={() => touch.month(p.month)}
      style={size}
    >
      {inside}
    </Pressable>
  ) : (
    <View style={size}>{inside}</View>
  );
});
