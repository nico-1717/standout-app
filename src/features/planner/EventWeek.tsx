import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import { addDaysIso, dayOfMonth, mondayOf, weekdayOf } from './dates';
import type { EventView } from './events';
import { isBand } from './layout';
import { minutesOf } from './model';
import { DayIcon, dayFill, markInk, WeekMark } from './DateMarks';
import { dayColor, eventLook, lookRank } from './looks';
import { PickRing } from './PickRing';
import { useDaySwipe } from './useDaySwipe';
import { eventsOn, lanesOfWeek, type Look } from './Views';
import { wxIconName, type WxCtx } from './weather';
import { WxIcon } from './WeatherUi';

/** Una parola lunga («Compleanno») deve stare nella sua colonna senza andare a capo a metà: la scritta si stringe. */
const titleSize = (title: string): number => {
  const longest = Math.max(0, ...title.split(/\s+/).map((x) => x.length));
  return longest <= 7 ? 11.5 : Math.max(9, (11.5 * 7.2) / longest);
};

/** Altezza di una striscia di più giorni, con l'aria sotto. */
const LANE = 26;

/**
 * La settimana del calendario (`renderWeek` del sito): sette colonne da lunedì a domenica e sotto ogni giorno i suoi eventi
 * uno sotto l'altro, senza griglia delle ore; l'ora la dice ogni evento. Quello che dura più giorni è una striscia sola che
 * attraversa le colonne. Di lato si sfoglia di settimana in settimana.
 */
export function EventWeek(
  p: Look & {
    date: string;
    today: string;
    version: number;
    load: (from: string, to: string) => EventView[];
    bottomPad: number;
    weather?: WxCtx;
    onStep: (weeks: number) => void;
    onPickDay: (d: string) => void;
    onOpen: (ev: EventView) => void;
    /** tenuto premuto: comincia (o cambia) la selezione */
    onHold: (ev: EventView) => void;
    /** in selezione: gli eventi scelti */
    picks: Record<string, true> | null;
    onCreate: (date: string) => void;
  },
) {
  const { t } = useTranslation();
  const { pt, load, version, picks } = p;
  const tap = picks ? p.onHold : p.onOpen;
  // di solito è larga quanto lo schermo: le strisce ci sono dal primo disegno
  const { width } = useWindowDimensions();
  const [w, setW] = useState(width);
  const col = w / 7;
  const first = mondayOf(p.date);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysIso(first, i)), [first]);
  const { events, lanes, barred } = useMemo(() => {
    void version;
    const list = load(first, addDaysIso(first, 6));
    return { events: list, ...lanesOfWeek(list, first) };
  }, [load, version, first]);
  const swipe = useDaySwipe(p.onStep);
  const fill = (e: EventView) => mix(eventLook(e, p).color, pt.card, 0.5);
  /** il colore dei giorni di festa o di vacanza: prende tutta la colonna */
  const feasts = days.map((d) => dayColor(eventsOn(events, d), p));
  // il posto delle strisce solo nelle colonne che attraversano: un viaggio di sabato non spinge giù il lunedì
  const under = days.map((_, i) =>
    lanes.reduce(
      (n, lane, k) => (lane.some((b) => i >= b.col && i < b.col + b.len) ? k + 1 : n),
      0,
    ),
  );

  return (
    <View
      testID="week-view"
      style={{ flex: 1, backgroundColor: pt.page, paddingTop: 4 }}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      {...swipe}
    >
      <View style={{ flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: pt.hair2 }}>
        {days.map((d, i) => {
          const isToday = d === p.today;
          const feast = feasts[i];
          const wx = p.weather?.wx.giorni[d];
          return (
            <Pressable
              key={d}
              testID={`week-head-${d}`}
              accessibilityRole="button"
              accessibilityLabel={`${t(`planner.gg_${weekdayOf(d)}`)} ${dayOfMonth(d)}`}
              onPress={() => p.onPickDay(d)}
              style={{
                flex: 1,
                alignItems: 'center',
                gap: 3,
                paddingTop: 6,
                paddingBottom: 7,
                borderLeftWidth: i ? 0.5 : 0,
                borderLeftColor: pt.hair,
                backgroundColor: feast
                  ? dayFill(pt, feast)
                  : isToday
                    ? pt.accentSoft
                    : 'transparent',
              }}
            >
              <Text
                style={{
                  color: pt.ink2,
                  fontSize: 10,
                  fontWeight: '500',
                  letterSpacing: 0.5,
                  textTransform: 'uppercase',
                  fontFamily: pt.sans,
                }}
              >
                {t(`planner.gg_${weekdayOf(d)}`).slice(0, 3)}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 20 }}>
                <Text
                  style={{
                    color: isToday ? pt.accentInk : feast ? markInk(pt, feast, 0.4) : pt.ink,
                    fontSize: 16.5,
                    fontWeight: isToday ? '700' : '500',
                    fontVariant: ['tabular-nums'],
                    fontFamily: pt.sans,
                  }}
                >
                  {dayOfMonth(d)}
                </Text>
                {wx ? (
                  <WxIcon
                    name={wxIconName(wx.icon, wx, false, new Date(), wx.tmax)}
                    size={13}
                    dark={pt.dark}
                  />
                ) : null}
              </View>
              {d === p.date ? (
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: 0,
                    height: 2.5,
                    backgroundColor: pt.ink,
                  }}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <ScrollView
        testID="week-vscroll"
        showsVerticalScrollIndicator={false}
        style={{ flex: 1 }}
        contentContainerStyle={{ flexGrow: 1 }}
      >
        <View style={{ flexGrow: 1, flexDirection: 'row' }}>
          {days.map((d, i) => {
            const list = eventsOn(events, d)
              .filter((e) => !(e.days > 1 && barred.has(e.uid)))
              .sort(
                (a, b) =>
                  lookRank[eventLook(a, p).look] - lookRank[eventLook(b, p).look] ||
                  Number(isBand(b)) - Number(isBand(a)) ||
                  minutesOf(a.start) - minutesOf(b.start),
              );
            return (
              <Pressable
                key={d}
                testID={`week-col-${d}`}
                accessibilityRole="button"
                accessibilityLabel={t('planner.nuovo_evento')}
                onPress={() => p.onCreate(d)}
                style={{
                  flex: 1,
                  gap: 4,
                  paddingTop: 8 + under[i]! * LANE,
                  paddingHorizontal: 2.5,
                  paddingBottom: p.bottomPad,
                  borderLeftWidth: i ? 0.5 : 0,
                  borderLeftColor: pt.hair,
                  backgroundColor: feasts[i]
                    ? dayFill(pt, feasts[i]!)
                    : d === p.today
                      ? pt.accentWash
                      : 'transparent',
                }}
              >
                {list.map((e) => {
                  const look = eventLook(e, p);
                  const faded = e.done || d < p.today ? 0.55 : 1;
                  if (look.look !== 'plain')
                    return (
                      <Pressable
                        key={e.uid}
                        testID={`week-ev-${e.uid}`}
                        accessibilityRole="button"
                        accessibilityLabel={isBand(e) ? e.title : `${e.start} ${e.title}`}
                        onPress={() => tap(e)}
                        onLongPress={() => p.onHold(e)}
                        delayLongPress={280}
                        style={{ opacity: faded }}
                      >
                        <WeekMark
                          pt={pt}
                          title={e.title || t('planner.senza_titolo')}
                          time={isBand(e) ? null : e.start}
                          look={look}
                          size={titleSize(e.title)}
                        />
                        {picks?.[e.uid] ? <PickRing pt={pt} radius={10} /> : null}
                      </Pressable>
                    );
                  return (
                    <Pressable
                      key={e.uid}
                      testID={`week-ev-${e.uid}`}
                      accessibilityRole="button"
                      accessibilityLabel={e.allDay ? e.title : `${e.start} ${e.title}`}
                      onPress={() => tap(e)}
                      onLongPress={() => p.onHold(e)}
                      delayLongPress={280}
                      style={{
                        borderRadius: 7,
                        paddingTop: 5,
                        paddingBottom: 6,
                        paddingLeft: 4,
                        paddingRight: 2,
                        gap: 2,
                        backgroundColor: fill(e),
                        opacity: faded,
                      }}
                    >
                      {isBand(e) ? null : (
                        <Text
                          style={{
                            color: pt.ink,
                            opacity: 0.86,
                            fontSize: 10.5,
                            fontWeight: '600',
                            fontVariant: ['tabular-nums'],
                            fontFamily: pt.sans,
                          }}
                        >
                          {e.start}
                        </Text>
                      )}
                      <Text
                        numberOfLines={5}
                        style={{
                          color: pt.ink,
                          fontSize: titleSize(e.title),
                          lineHeight: 13.5,
                          fontWeight: '700',
                          letterSpacing: -0.4,
                          fontFamily: pt.sans,
                          textDecorationLine: e.done ? 'line-through' : 'none',
                        }}
                      >
                        {e.title || t('planner.senza_titolo')}
                      </Text>
                      {picks?.[e.uid] ? <PickRing pt={pt} radius={9} /> : null}
                    </Pressable>
                  );
                })}
              </Pressable>
            );
          })}
          {col
            ? lanes.map((lane, k) =>
                lane.map((b) => (
                  <Pressable
                    key={`${b.ev.uid}-${k}`}
                    testID={`week-bar-${b.ev.uid}`}
                    accessibilityRole="button"
                    onPress={() => tap(b.ev)}
                    onLongPress={() => p.onHold(b.ev)}
                    delayLongPress={280}
                    style={{
                      position: 'absolute',
                      top: 8 + k * LANE,
                      left: b.col * col + (b.opens ? 2.5 : 0),
                      width: b.len * col - (b.opens ? 2.5 : 0) - (b.closes ? 2.5 : 0),
                      height: 22,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                      paddingHorizontal: 5,
                      borderTopLeftRadius: b.opens ? 7 : 0,
                      borderBottomLeftRadius: b.opens ? 7 : 0,
                      borderTopRightRadius: b.closes ? 7 : 0,
                      borderBottomRightRadius: b.closes ? 7 : 0,
                      backgroundColor: fill(b.ev),
                    }}
                  >
                    {b.opens && eventLook(b.ev, p).icon ? (
                      <DayIcon
                        name={eventLook(b.ev, p).icon!}
                        color={markInk(pt, eventLook(b.ev, p).color)}
                        size={13}
                      />
                    ) : null}
                    <Text
                      numberOfLines={1}
                      style={{
                        flexShrink: 1,
                        color: pt.ink,
                        fontSize: 11,
                        fontWeight: '700',
                        letterSpacing: -0.2,
                        fontFamily: pt.sans,
                      }}
                    >
                      {b.opens ? b.ev.title : `… ${b.ev.title}`}
                    </Text>
                    {picks?.[b.ev.uid] ? <PickRing pt={pt} radius={9} /> : null}
                  </Pressable>
                )),
              )
            : null}
        </View>
      </ScrollView>
    </View>
  );
}
