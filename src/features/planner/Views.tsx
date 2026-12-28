import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { addDaysIso, dayOfMonth, monthOf, monthStart, mondayOf, weekdayOf } from './dates';
import type { EventView } from './events';
import { minutesOf } from './model';
import { DayIcon } from './DateMarks';
import { eventLook } from './looks';
import { LineIcon } from './PlannerIcons';
import type { PlannerTheme } from './plannerTheme';
import type { Calendar, Category } from './repo';
import { isBand } from './layout';

export interface Look {
  pt: PlannerTheme;
  categories: Category[];
  calendars: Calendar[];
}

const DAY_MS = 86_400_000;
/** Giorni da `a` a `b` (b dopo a = positivo). */
const diffDays = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

/** Gli eventi che toccano un giorno (anche quelli che cominciano prima e finiscono dopo). */
export function eventsOn(events: EventView[], day: string): EventView[] {
  return events.filter((e) => e.date <= day && e.endDate >= day);
}

const WEIGHT: Record<string, number> = { highest: 0, high: 1, normal: 2, low: 3 };
export const weightOf = (e: EventView) => WEIGHT[e.importance] ?? 2;

/* ------------------------------------------------------------------ */
/* Mese: caselle arrotondate, barre degli eventi lunghi, elenco       */
/* ------------------------------------------------------------------ */
/** Le sei settimane che il mese occupa (e quelle intorno), da lunedì a domenica: sempre 6 righe, come il sito. */
export function monthGrid(anyDay: string): string[][] {
  const start = mondayOf(monthStart(anyDay));
  return Array.from({ length: 6 }, (_, r) =>
    Array.from({ length: 7 }, (_, c) => addDaysIso(start, r * 7 + c)),
  );
}

export interface Bar {
  ev: EventView;
  col: number;
  len: number;
  opens: boolean;
  closes: boolean;
}

/** Su che corsia sta ogni barra degli eventi di più giorni in una settimana (al massimo 3, come sul sito). */
export function lanesOfWeek(
  events: EventView[],
  first: string,
  /** solo questi giorni della settimana (la settimana a cavallo di due mesi) */
  only?: { from: string; to: string },
): { lanes: Bar[][]; barred: Set<string> } {
  const lo = only?.from ?? first;
  const hi = only?.to ?? addDaysIso(first, 6);
  const seen = new Set<string>();
  const pieces: Bar[] = [];
  for (const e of events) {
    if (e.days < 2 || seen.has(e.uid)) continue;
    if (e.endDate < lo || e.date > hi) continue;
    seen.add(e.uid);
    const from = e.date > lo ? e.date : lo;
    const to = e.endDate < hi ? e.endDate : hi;
    pieces.push({
      ev: e,
      col: diffDays(first, from),
      len: diffDays(from, to) + 1,
      opens: from === e.date,
      closes: to === e.endDate,
    });
  }
  pieces.sort((a, b) => a.col - b.col || b.len - a.len || a.ev.uid.localeCompare(b.ev.uid));
  const lanes: Bar[][] = [];
  const barred = new Set<string>();
  for (const bar of pieces) {
    const free = lanes.find((l) =>
      l.every((q) => !(bar.col < q.col + q.len && q.col < bar.col + bar.len)),
    );
    if (free) {
      free.push(bar);
      barred.add(bar.ev.uid);
    } else if (lanes.length < 3) {
      lanes.push([bar]);
      barred.add(bar.ev.uid);
    }
  }
  return { lanes, barred };
}

/* ------------------------------------------------------------------ */
/* L'elenco che sale dal basso nella vista mese (.pl-magenda)          */
/* ------------------------------------------------------------------ */
export function MonthAgenda(
  p: Look & {
    from: string;
    today: string;
    version: number;
    height: number;
    load: (from: string, to: string) => EventView[];
    onOpen: (ev: EventView) => void;
    onGoDay: (d: string) => void;
    onClose: () => void;
  },
) {
  const { t } = useTranslation();
  const { pt } = p;
  const [rise] = useState(() => new Animated.Value(p.height));
  useEffect(() => {
    Animated.timing(rise, {
      toValue: 0,
      duration: 380,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [rise]);

  const { load, version, from } = p;
  const days = useMemo(() => {
    void version;
    const all = load(from, addDaysIso(from, 29));
    const out: { date: string; list: EventView[] }[] = [];
    for (let i = 0; i < 30; i++) {
      const date = addDaysIso(from, i);
      const list = eventsOn(all, date).sort(
        (a, b) => Number(isBand(b)) - Number(isBand(a)) || minutesOf(a.start) - minutesOf(b.start),
      );
      if (list.length) out.push({ date, list });
    }
    return out;
  }, [load, version, from]);

  const label = (d: string) =>
    d === p.today
      ? t('comune.oggi')
      : d === addDaysIso(p.today, 1)
        ? t('comune.domani')
        : d === addDaysIso(p.today, -1)
          ? t('planner.ieri_t')
          : t(`planner.gg_${weekdayOf(d)}`);
  const short = (d: string) => `${dayOfMonth(d)}/${monthOf(d)}`;

  const header = (d: string, first: boolean) => (
    <View
      key={`h-${d}`}
      style={{
        paddingTop: first ? 6 : 14,
        paddingBottom: 8,
        borderTopWidth: first ? 0 : 0.5,
        borderTopColor: pt.hair,
      }}
    >
      <Pressable
        testID={`agenda-go-${d}`}
        accessibilityRole="button"
        accessibilityLabel={t('planner.vai_a', { giorno: `${label(d)} ${short(d)}` })}
        onPress={() => p.onGoDay(d)}
        style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}
      >
        <Text
          style={{
            color: d < p.today ? pt.ink3 : pt.accentInk,
            fontSize: 11,
            fontWeight: '600',
            letterSpacing: 1.5,
            textTransform: 'uppercase',
            fontFamily: pt.sans,
          }}
        >
          {label(d)}
        </Text>
        <Text style={{ color: pt.ink3, fontSize: 11, fontFamily: pt.sans }}>{short(d)}</Text>
      </Pressable>
    </View>
  );

  return (
    <Animated.View
      testID="month-agenda"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: p.height,
        backgroundColor: pt.card,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        boxShadow: '0 -10px 40px rgba(0,0,0,.28)',
        transform: [{ translateY: rise }],
        zIndex: 52,
      }}
    >
      <Pressable
        testID="agenda-close"
        accessibilityRole="button"
        accessibilityLabel={t('planner.chiudi_l_elenco')}
        onPress={p.onClose}
        style={{ alignItems: 'center', paddingTop: 14, paddingBottom: 10 }}
      >
        <LineIcon name="chevDown" color={pt.ink3} size={30} />
      </Pressable>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}>
        {days.length ? (
          days.map(({ date, list }, di) => (
            <View key={date}>
              {header(date, di === 0)}
              {list.map((e) => {
                const cat = p.categories.find((c) => c.uuid === e.categoryUuid);
                const look = eventLook(e, p);
                const idx = diffDays(e.date, date) + 1;
                return (
                  <Pressable
                    key={`${e.uid}-${date}`}
                    testID={`agenda-ev-${e.uid}`}
                    accessibilityRole="button"
                    onPress={() => p.onOpen(e)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'flex-start',
                      gap: 10,
                      paddingVertical: 8,
                    }}
                  >
                    <View style={{ width: 13, alignItems: 'center', marginTop: look.icon ? 2 : 5 }}>
                      {look.icon ? (
                        <DayIcon name={look.icon} color={look.color} size={15} />
                      ) : (
                        <View
                          style={{
                            width: 9,
                            height: 9,
                            borderRadius: 5,
                            backgroundColor: look.color,
                          }}
                        />
                      )}
                    </View>
                    {e.allDay ? (
                      <View
                        style={{
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                          borderRadius: 999,
                          backgroundColor: pt.paper2,
                        }}
                      >
                        <Text style={{ color: pt.ink2, fontSize: 11, fontFamily: pt.sans }}>
                          {t('planner.tutto_il_giorno_l')}
                        </Text>
                      </View>
                    ) : (
                      <Text
                        style={{
                          minWidth: 82,
                          color: pt.ink2,
                          fontSize: 11.5,
                          fontVariant: ['tabular-nums'],
                          fontFamily: pt.sans,
                        }}
                      >
                        {e.start} – {e.end}
                        {e.days > 1 ? ` (${idx}/${e.days})` : ''}
                      </Text>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text
                        style={{
                          color: e.done ? pt.ink3 : pt.ink,
                          fontSize: 14.5,
                          lineHeight: 19,
                          fontFamily: pt.sans,
                          textDecorationLine: e.done ? 'line-through' : 'none',
                        }}
                      >
                        {e.title}
                      </Text>
                      {cat ? (
                        <Text style={{ color: pt.ink3, fontSize: 11.5, fontFamily: pt.sans }}>
                          {cat.name}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ))
        ) : (
          <View>
            {header(p.from, true)}
            <Text
              style={{
                color: pt.ink3,
                fontSize: 14,
                fontStyle: 'italic',
                fontFamily: pt.serif,
                paddingTop: 4,
                paddingBottom: 10,
              }}
            >
              {t('planner.niente_in_programma_nei_prossimi')}
            </Text>
          </View>
        )}
      </ScrollView>
    </Animated.View>
  );
}

export { weekdayOf };
