import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { dow, hm, monthOf, N, strokeColor, wordColor, type Pen } from '../calModel';
import type { CalEvent } from '../calendar';
import { useCal } from './api';
import { RED, useCl, YELLOW } from './look';
import { Arrow, Link, Nothing, Segment, Sub } from './parts';

type Which = 'due' | 'target';
type When = 'all' | 'past' | 'today' | 'next';

interface Dated {
  key: string;
  day: number;
  name: string;
  sub: string;
  color: string;
  project?: string;
  event?: CalEvent;
}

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

/** The dates that come (deadlines and targets), and the week with its blocks. */
export function TimelineWindow() {
  const { model, words, sel, open, show } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const [page, setPage] = useState<'dates' | 'week'>('dates');
  const [which, setWhich] = useState<Which>('due');
  const [when, setWhen] = useState<When>('next');
  const [monday, setMonday] = useState(model.today - dow(model.today));
  const mine = model.root ? new Set(model.branch(model.root)) : null;

  const dates = (): Dated[] => {
    const l: Dated[] = [];
    for (const p of model.pens.values()) {
      const d = p[which];
      if (d !== null && (!mine || mine.has(p.id)))
        l.push({
          key: p.id,
          day: d,
          name: p.name,
          sub: model.where(p.id),
          color: p.color,
          project: p.id,
        });
    }
    for (const e of model.data.events) {
      if (e.high !== (which === 'due') || (mine && !(e.project && mine.has(e.project)))) continue;
      const p = e.project ? model.pens.get(e.project) : undefined;
      l.push({
        key: `${e.id}-${e.from}`,
        day: N(e.from),
        name: e.title,
        sub: p?.name ?? '',
        color: p?.color ?? (e.high ? RED : YELLOW),
        event: e,
      });
    }
    const today = model.today;
    return l
      .filter(
        (x) =>
          when === 'all' ||
          (when === 'past' ? x.day < today : when === 'today' ? x.day === today : x.day >= today),
      )
      .sort((a, b) => (when === 'past' ? b.day - a.day : a.day - b.day));
  };

  const name = (id: 'dates' | 'week', label: string) => {
    const on = page === id;
    return (
      <Pressable
        testID={`cal-timeline-${id}`}
        accessibilityRole="tab"
        accessibilityState={{ selected: on }}
        onPress={() => {
          if (!on) haptic.tap();
          setPage(id);
        }}
        style={{ minHeight: 44, justifyContent: 'center' }}
      >
        <Text
          style={{
            color: on ? c.t : c.t3,
            fontSize: 27,
            fontWeight: '800',
            letterSpacing: -1.35,
          }}
        >
          {label}
        </Text>
      </Pressable>
    );
  };

  const list = page === 'dates' ? dates() : [];
  const lines =
    page === 'week'
      ? weekLines(
          [...model.pens.values()].filter((p) => !mine || mine.has(p.id)),
          (id, i) => model.minutesOn(id, monday + i),
        )
      : [];
  return (
    <View testID="cal-timeline">
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 16 }}>
          {name('dates', t('cal.date'))}
          {name('week', t('cal.sett'))}
        </View>
        {page === 'dates' ? (
          <Link
            testID="cal-timeline-new"
            icon="plus"
            label={t('cal.nuova_data')}
            onPress={() => open({ kind: 'date', day: model.today, project: sel, only: true })}
          />
        ) : (
          <>
            <Arrow testID="cal-week-before" to="left" onPress={() => setMonday(monday - 7)} />
            <Arrow testID="cal-week-after" to="right" onPress={() => setMonday(monday + 7)} />
          </>
        )}
      </View>
      {page === 'dates' ? (
        <>
          <Segment
            testID="cal-timeline-which"
            value={which}
            items={[
              { id: 'due', label: t('cal.scadenza') },
              { id: 'target', label: t('cal.obiettivo') },
            ]}
            onChange={setWhich}
          />
          <View style={{ flexDirection: 'row', gap: 20, marginTop: 6 }}>
            {(
              [
                ['all', 'tutti'],
                ['past', 'passate'],
                ['today', 'oggi_f'],
                ['next', 'prossime'],
              ] as const
            ).map(([id, label]) => {
              const on = when === id;
              return (
                <Pressable
                  key={id}
                  testID={`cal-timeline-when-${id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => {
                    haptic.select();
                    setWhen(id);
                  }}
                  style={{ minHeight: 44, justifyContent: 'center' }}
                >
                  <Text
                    style={{
                      color: on ? c.t : c.t2,
                      fontSize: 15,
                      fontWeight: on ? '700' : '600',
                    }}
                  >
                    {t(`cal.${label}`)}
                  </Text>
                  {on ? (
                    <View
                      style={{
                        position: 'absolute',
                        left: 0,
                        right: 0,
                        bottom: 6,
                        height: 2,
                        borderRadius: 1,
                        backgroundColor: c.t,
                      }}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
          {list.map((x, i) => {
            const n = Math.abs(x.day - model.today);
            return (
              <Pressable
                key={x.key}
                testID={`cal-dated-${x.key}`}
                accessibilityRole="button"
                onPress={() =>
                  x.event
                    ? open({
                        kind: 'date',
                        day: x.day,
                        project: x.event.project,
                        event: x.event,
                      })
                    : open({ kind: 'deadline', id: x.project!, which })
                }
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 14,
                  minHeight: 80,
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: c.line,
                }}
              >
                <View style={{ minWidth: 60 }}>
                  <Text
                    style={{
                      color: wordColor(x.color, c.dark),
                      fontSize: 42,
                      lineHeight: 44,
                      fontWeight: '800',
                      letterSpacing: -2.5,
                      fontVariant: ['tabular-nums'],
                    }}
                  >
                    {n}
                  </Text>
                  <Text style={{ color: c.t2, fontSize: 13, fontWeight: '500' }}>
                    {x.day < model.today
                      ? t(n === 1 ? 'cal.giorno_fa' : 'cal.fa')
                      : t(n === 1 ? 'cal.giorno_l' : 'cal.giorni_l')}
                  </Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    numberOfLines={2}
                    style={{ color: c.t, fontSize: 18, fontWeight: '700', letterSpacing: -0.54 }}
                  >
                    {x.name}
                  </Text>
                  {x.sub ? (
                    <Text
                      numberOfLines={1}
                      style={{ color: c.t2, fontSize: 13, fontWeight: '500' }}
                    >
                      {x.sub}
                    </Text>
                  ) : null}
                </View>
                <Text style={{ color: c.t, fontSize: 15, fontWeight: '600' }}>
                  {words.date(x.day)}
                </Text>
              </Pressable>
            );
          })}
          {list.length ? null : <Nothing>{t('cal.nessuna_data')}</Nothing>}
        </>
      ) : (
        <>
          <Sub>
            {words.up(
              t('cal.da_a', {
                a:
                  monthOf(monday) === monthOf(monday + 6)
                    ? words.number(monday)
                    : words.write(monday, { day: 'numeric', month: 'long' }),
                b: words.write(monday + 6, { day: 'numeric', month: 'long' }),
              }),
            )}
          </Sub>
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
        </>
      )}
    </View>
  );
}
