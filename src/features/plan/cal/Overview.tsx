import { useId, type ReactNode } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { ClipPath, Defs, Path } from 'react-native-svg';

import { Text } from '@/ui/CappedText';

import { strokePath } from '../calGrid';
import {
  hm,
  hoursText,
  mix,
  monthOf,
  strokeColor,
  wordColor,
  type CalModel,
  type ComingDate,
  type NextStep,
} from '../calModel';
import { useCal } from './api';
import { FollowPlan } from './Follow';
import { TitleFlag, useCl, type Cl } from './look';
import { Head, Nothing } from './parts';
import type { CalWords } from './words';

const HIGH = 32;
/** the line with the dots, at the left */
const LINE = 26;

type T = (key: string, values?: Record<string, unknown>) => string;

/** «4 to 11 Jan», «11 and 12 Jan», «now, until 3 Jan». */
function whenText(s: NextStep, today: number, words: CalWords, t: T): string {
  const short = (d: number) => words.write(d, { day: 'numeric', month: 'short' }).replace('.', '');
  const to = short(s.to);
  if (s.from === today) return s.to === today ? t('cal.pan_oggi') : t('cal.pan_ora', { d: to });
  if (s.from === s.to) return to;
  const from = monthOf(s.from) === monthOf(s.to) ? String(words.number(s.from)) : short(s.from);
  if (s.to === s.from + 1) return t('cal.pan_e', { a: from, b: to });
  const some = s.days < s.to - s.from + 1 - s.rests;
  return t('cal.pan_dal', { a: from, b: to }) + (some ? `, ${t('cal.n_g', { n: s.days })}` : '');
}

/** A row on the line: its dot, and the line that goes on to the next one. */
function Row({
  first,
  last,
  dot,
  dotTop,
  testID,
  onPress,
  c,
  children,
}: {
  first: boolean;
  last: boolean;
  /** null = an empty dot: a date */
  dot: string | null;
  dotTop: number;
  testID: string;
  onPress: () => void;
  c: Cl;
  children: ReactNode;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        paddingLeft: LINE,
        paddingBottom: 16,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {first && last ? null : (
        <View
          style={{
            position: 'absolute',
            left: 6,
            top: first ? dotTop + 6 : 0,
            width: 2,
            ...(last ? { height: dotTop + 6 } : { bottom: 0 }),
            backgroundColor: c.line,
          }}
        />
      )}
      <View
        style={{
          position: 'absolute',
          left: -4,
          top: dotTop - 4,
          width: 22,
          height: 22,
          borderRadius: 11,
          padding: 4,
          backgroundColor: c.sheet,
        }}
      >
        <View
          style={{
            flex: 1,
            borderRadius: 7,
            backgroundColor: dot ?? c.sheet,
            borderWidth: dot ? 0 : 3,
            borderColor: c.t,
          }}
        />
      </View>
      {children}
    </Pressable>
  );
}

/** The stroke of a step: when, how much a day, and how much of it is done. */
function StepBar({
  of,
  w,
  seed,
  when,
  each,
  c,
  model,
}: {
  of: NextStep;
  w: number;
  seed: number;
  when: string;
  each: string;
  c: Cl;
  model: CalModel;
}) {
  const key = useId();
  const color = strokeColor(model.pen(of.id).color);
  const some = of.done >= 5;
  const at = (of.done / Math.max(1, of.done + of.left)) * w;
  const path = strokePath(w, HIGH, seed);
  const word = { color: '#ffffff', fontSize: 13.5 } as const;
  return (
    <View
      style={{
        height: HIGH,
        marginTop: 5,
        paddingLeft: 15,
        paddingRight: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      }}
    >
      <Svg width={w} height={HIGH} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Defs>
          <ClipPath id={key}>
            <Path d={path} />
          </ClipPath>
        </Defs>
        <Path
          d={path}
          fill={some && c.dark ? mix(color, c.sheet, 0.45) : color}
          stroke={some && c.dark ? mix(color, c.sheet, 0.45) : color}
          strokeWidth={3}
          strokeLinejoin="round"
        />
        {some ? (
          <Path
            clipPath={`url(#${key})`}
            d={`M-4 -4H${(at + 4).toFixed(1)}L${(at - 4).toFixed(1)} ${HIGH + 4}H-4Z`}
            fill={c.dark ? color : mix(color, '#000000', 0.72)}
          />
        ) : null}
      </Svg>
      <Text numberOfLines={1} style={{ ...word, flexShrink: 1, fontWeight: '700' }}>
        {when}
      </Text>
      <Text style={{ ...word, fontWeight: '600' }}>{each}</Text>
    </View>
  );
}

/** What comes next: the projects in order from today, with the important dates between them. */
export function OverviewWindow() {
  const { model, words, back, open, show } = useCal();
  const c = useCl();
  const { t: translate } = useTranslation();
  const t: T = (k, v) => String(translate(k as 'cal.oggi', v as never));
  const w = Math.min(620, useWindowDimensions().width) - 40 - LINE;
  const steps = model.nextSteps();
  type Line = { day: number; step?: NextStep; date?: ComingDate };
  const rows: Line[] = [
    ...model.comingDates().map((date) => ({ day: date.day, date })),
    ...steps.map((step) => ({ day: step.from, step })),
  ].sort((a, b) => a.day - b.day);

  const again = model
    .repeating(model.root)
    .filter((p) => p.until === null || p.until >= model.today);
  const even = again.every((p) => p.week!.every((m) => m === p.week![0]));
  const lost = model.withoutDays();

  const small = (text: string, bad: boolean) => (
    <Text style={{ color: bad ? c.no : c.t2, fontSize: 13.5, lineHeight: 18, fontWeight: '500' }}>
      {text}
    </Text>
  );
  const foot = (title: string, list: ReactNode[]) =>
    list.length ? (
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'baseline',
          columnGap: 16,
          rowGap: 4,
          marginTop: 4,
          marginBottom: 8,
          paddingTop: 12,
          borderTopWidth: 1,
          borderTopColor: c.line,
        }}
      >
        <Text style={{ color: c.t2, fontSize: 14, fontWeight: '500' }}>{title}</Text>
        {list}
      </View>
    ) : null;

  return (
    <View testID="cal-overview">
      <Head
        title={t('cal.pan_t')}
        sub={rows.length ? t('cal.pan_s') : ''}
        button={t('cal.fatto')}
        onButton={back}
      />
      {rows.length ? (
        <View style={{ marginTop: 16 }}>
          {rows.map(({ step: s, date: d }, i) => {
            const place = { first: i === 0, last: i === rows.length - 1, c };
            if (s) {
              const p = model.pen(s.id);
              const none = s.left < 3 && s.done < 5;
              return (
                <Row
                  key={`${s.id}-${s.from}`}
                  {...place}
                  testID={`cal-overview-${s.id}`}
                  dot={strokeColor(p.color)}
                  dotTop={4}
                  onPress={() => show(s.id, s.from)}
                >
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                    <Text
                      numberOfLines={1}
                      style={{
                        flexShrink: 1,
                        color: wordColor(p.color, c.dark),
                        fontSize: 17,
                        fontWeight: '700',
                        letterSpacing: -0.34,
                      }}
                    >
                      {p.name}
                    </Text>
                    <Text style={{ color: c.t, fontSize: 17, fontWeight: '700' }}>
                      {hoursText(s.left)}
                    </Text>
                  </View>
                  <StepBar
                    of={s}
                    w={w}
                    seed={i + 5}
                    model={model}
                    c={c}
                    when={whenText(s, model.today, words, t)}
                    each={
                      s.days > 1 && s.left >= 3
                        ? t('cal.pan_al_giorno', {
                            h: hm(Math.max(5, Math.round(s.left / s.days / 5) * 5)),
                          })
                        : ''
                    }
                  />
                  {none || p.short >= 30 ? (
                    <View style={{ marginTop: 3 }}>
                      {small(
                        none ? t('cal.pan_zero') : t('cal.ore_corto', { h: hoursText(p.short) }),
                        true,
                      )}
                    </View>
                  ) : null}
                </Row>
              );
            }
            const n = d!.day - model.today;
            const h = d!.project && n > 0 ? model.plannedBefore(d!.project, d!.day, steps) : null;
            // almost nothing for it before the day: it is said
            const few = h !== null && h < 60;
            return (
              <Row
                key={`${d!.event?.id ?? `${d!.project}-${d!.which}`}`}
                {...place}
                testID={`cal-overview-date-${i}`}
                dot={null}
                dotTop={12}
                onPress={() =>
                  d!.event
                    ? open({ kind: 'date', day: d!.day, project: d!.project, event: d!.event })
                    : open({ kind: 'deadline', id: d!.project!, which: d!.which! })
                }
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}>
                  <TitleFlag
                    of={{ title: d!.title, high: d!.high, alone: d!.alone, n: 1 }}
                    w={90}
                    on={c.sheet}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: c.t, fontSize: 15.5, fontWeight: '700' }}>
                      {words.date(d!.day)}
                    </Text>
                    {small(
                      few
                        ? h < 3
                          ? t('cal.pan_niente')
                          : t('cal.pan_solo', { h: hm(Math.round(h / 5) * 5) })
                        : n === 0
                          ? words.up(t('cal.oggi_stesso'))
                          : n === 1
                            ? t('cal.manca_uno')
                            : t('cal.mancano', { n }),
                      few,
                    )}
                  </View>
                </View>
              </Row>
            );
          })}
        </View>
      ) : (
        <Nothing>{t('cal.pan_vuoto')}</Nothing>
      )}
      {foot(
        even ? words.up(t('cal.ogni_di')) : t('cal.pan_ripete'),
        again.map((p) => (
          <Text
            key={p.id}
            style={{ color: wordColor(p.own, c.dark), fontSize: 15, fontWeight: '700' }}
          >
            {`${p.name} ${
              even
                ? hm(p.week![0]!)
                : p.week!.every((m) => m === p.week![0])
                  ? t('cal.ogni_giorno', { h: hm(p.week![0]!) })
                  : t('cal.a_settimana', { h: hm(p.week!.reduce((a, b) => a + b, 0)) })
            }`}
          </Text>
        )),
      )}
      {foot(
        t('cal.pan_senza'),
        lost.map((p) => (
          <Pressable
            key={p.id}
            testID={`cal-overview-${p.id}`}
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => show(p.id)}
          >
            <Text style={{ color: wordColor(p.color, c.dark), fontSize: 15, fontWeight: '700' }}>
              {`${p.name} ${hoursText(p.hours - p.done)}`}
            </Text>
          </Pressable>
        )),
      )}
      <FollowPlan w={w + LINE} />
    </View>
  );
}
