import { memo, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import {
  hm,
  hoursText,
  mix,
  monthOf,
  shortHours,
  strokeColor,
  wordColor,
  type CalModel,
} from '../calModel';
import {
  canTake,
  evenly,
  freeIn,
  heldBy,
  lineOf,
  mostFor,
  pour,
  pull,
  stack,
  type Glass,
} from '../share';
import { useCal } from './api';
import { FullPen, InkClock } from './Ink';
import { InkPen } from './InkPen';
import { useCl, type Cl } from './look';
import { Head, Link } from './parts';
import { UndoHere } from './UndoHere';

const round = (m: number) => Math.round(m / 5) * 5;
/** how tall the fullest day is, and the smallest one */
const TALL = 104;
const LOW = 24;
const OVER = 19;
const WIDE = 36;
const STEP = 15;
const NOBODY: ReadonlySet<number> = new Set();

/** One day of the project: how much time it has is how tall it is, and the colours say who has it. A tap picks it, a drag moves the line. */
const DayGlass = memo(function DayGlass({
  g,
  n,
  month,
  label,
  parts,
  tall,
  picked,
  asked,
  c,
  onLine,
  onDrop,
  onPick,
}: {
  g: Glass;
  n: number;
  month: string | null;
  label: string;
  /** from the top to the bottom */
  parts: { id: string; name: string; color: string; minutes: number }[];
  tall: number;
  picked: boolean;
  /** it can be taken: it is waiting for a tap */
  asked: boolean;
  c: Cl;
  /** the minutes under the finger; `by` = so many more than now */
  onLine: (d: number, minutes: number, by?: boolean) => void;
  onDrop: () => void;
  onPick: (d: number) => void;
}) {
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    activeOffsetY: [-6, 6],
    failOffsetX: [-10, 10],
    onUpdate: (e) => {
      const low = OVER + TALL - e.y;
      const m = low < 5 ? 0 : low > tall - 5 ? g.total : (low / tall) * g.total;
      onLine(g.d, m === g.total ? m : Math.min(g.total, Math.round(m / STEP) * STEP));
    },
    onDeactivate: onDrop,
  });
  const one = parts.length === 1 ? parts[0]! : null;
  const tops = parts.map(
    (_, i) => (parts.slice(0, i).reduce((n, p) => n + p.minutes, 0) / g.total) * tall,
  );
  return (
    <GestureDetector gesture={pan}>
      <Pressable
        testID={`cal-day-glass-${n}`}
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{
          text: parts.map((p) => `${hm(round(p.minutes))} ${p.name}`).join(', '),
        }}
        accessibilityState={{ selected: picked }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
        onAccessibilityAction={(e) => {
          const a = e.nativeEvent.actionName;
          if (a === 'activate') return onPick(g.d);
          onLine(g.d, a === 'increment' ? STEP : -STEP, true);
          onDrop();
        }}
        onPress={() => onPick(g.d)}
        style={{ width: WIDE, alignItems: 'center' }}
      >
        <View style={{ height: OVER + TALL, justifyContent: 'flex-end', alignItems: 'center' }}>
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            style={{
              height: OVER - 4,
              marginBottom: 4,
              color: c.t2,
              fontSize: 11,
              lineHeight: 15,
              fontWeight: '600',
              letterSpacing: -0.2,
            }}
          >
            {shortHours(round(g.total))}
          </Text>
          <View
            style={{
              width: WIDE,
              height: tall,
              borderRadius: 9,
              boxShadow:
                picked || asked
                  ? `0 0 0 2.5px ${picked ? c.t : mix(c.t, c.sheet, 0.45)}`
                  : undefined,
            }}
          >
            <View style={{ flex: 1, borderRadius: 9, overflow: 'hidden' }}>
              {parts.map((p, i) => {
                const h = (p.minutes / g.total) * tall;
                const at = tops[i]!;
                return (
                  <View
                    key={p.id}
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: at,
                      height: i === parts.length - 1 ? tall - at : h,
                      backgroundColor: p.color,
                      borderTopWidth: i ? 2 : 0,
                      borderTopColor: c.sheet,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {!one && h >= 17 ? (
                      <Text
                        maxFontSizeMultiplier={1}
                        numberOfLines={1}
                        style={{
                          color: '#fff',
                          fontSize: 11.5,
                          fontWeight: '800',
                          letterSpacing: -0.4,
                        }}
                      >
                        {shortHours(round(p.minutes))}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>
          </View>
        </View>
        <Text
          maxFontSizeMultiplier={1}
          style={{ marginTop: 5, color: c.t, fontSize: 15, lineHeight: 19, fontWeight: '700' }}
        >
          {n}
        </Text>
        <Text
          maxFontSizeMultiplier={1}
          style={{ height: 14, color: c.t2, fontSize: 11, lineHeight: 14, fontWeight: '600' }}
        >
          {month ?? ''}
        </Text>
      </Pressable>
    </GestureDetector>
  );
});

/**
 * The time of a project shared among its parts, by its days. A pen is full when its days are: to have more it takes them from the
 * others, dragging the line inside a day, or picking the days first and then pulling the pen. (foglioGiorni() on the website)
 */
export function ShareInk({ of, glasses }: { of: string; glasses: Glass[] }) {
  const { model, act, words, back, swap } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const [draft, setDraft] = useState<{ l: Glass[]; of: CalModel } | null>(null);
  const latest = useRef<Glass[] | null>(null);
  const [picks, setPicks] = useState<ReadonlySet<number>>(NOBODY);
  /** the pen in use: what is dragged in a day goes to it */
  const [active, setActive] = useState<string | null>(null);
  const [live, setLive] = useState<string | null>(null);
  /** the day under the finger */
  const [day, setDay] = useState<number | null>(null);
  /** a pen that was pulled more than its days hold */
  const [full, setFull] = useState<string | null>(null);

  const l = draft?.of === model ? draft.l : glasses;
  const can = useMemo(() => canTake(model), [model]);
  const me = model.pen(of);
  const kids = model.children(of);
  const order = stack(kids, active);
  const again = (id: string) => model.repeatedIn(id, undefined, true);
  const repeats = kids.reduce((n, k) => n + again(k), 0);
  // the hours given by hand to who has no days at all: they have no place yet
  const lost = (id: string) => (model.daysToCome(id).length || heldBy(l, id) ? 0 : model.left(id));
  const total = glasses.reduce((n, g) => n + g.total, 0) + repeats;
  const spare = l.reduce((n, g) => n + freeIn(g), 0);
  const inPen = (id: string) => heldBy(l, id) + again(id) + lost(id);

  const w = Math.max(
    46,
    Math.min(62, (Math.min(520, width) - 140 - 6 * (kids.length - 1)) / Math.max(1, kids.length)),
  );
  const h = 172;
  const cap = Math.max(60, total);
  const most = Math.max(...glasses.map((g) => g.total));

  const show = (next: Glass[]) => {
    latest.current = next;
    setDraft({ l: next, of: model });
  };
  const drop = () => {
    setLive(null);
    const next = latest.current;
    latest.current = null;
    if (next && next !== glasses) act.share(of, next);
    else setDraft(null);
  };
  const reset = () => {
    setDraft(null);
    setFull(null);
    setDay(null);
  };
  const dragPen = (id: string, minutes: number, over?: boolean) => {
    if (over && full !== id) haptic.warning();
    setFull(over && !picks.size ? id : null);
    setActive(id);
    setDay(null);
    const m = Math.max(0, minutes - again(id));
    if (Math.abs(m - heldBy(latest.current ?? glasses, id)) < 0.5) return;
    if (minutes % 300 === 0) haptic.select();
    show(pull(glasses, id, m, picks, can));
  };
  const dragDay = (d: number, minutes: number, by?: boolean) => {
    const g = glasses.find((x) => x.d === d)!;
    const line = lineOf(g, kids, active, can);
    if (!line) return;
    const had = g.own.get(line.low) ?? 0;
    const m = Math.max(0, Math.min(g.total, by ? had + minutes : minutes));
    if (d !== day) setDay(d);
    setFull(null);
    const was = (latest.current ?? glasses).find((x) => x.d === d)!.own.get(line.low) ?? 0;
    if (Math.abs(was - m) < 0.5) return;
    haptic.select();
    show(pour(glasses, d, m, line));
  };
  const pick = (d: number) => {
    haptic.tap();
    setFull(null);
    setDay(null);
    setPicks((s) => {
      const n = new Set(s);
      if (!n.delete(d)) n.add(d);
      return n;
    });
  };

  const parts = (g: Glass) => [
    ...(freeIn(g) > 2.5
      ? [{ id: of, name: me.name, color: mix(me.color, c.sheet, 0.32), minutes: freeIn(g) }]
      : []),
    ...order.flatMap((k) => {
      const minutes = g.own.get(k);
      const pen = model.pen(k);
      return minutes ? [{ id: k, name: pen.name, color: strokeColor(pen.color), minutes }] : [];
    }),
  ];
  const held = day === null ? null : l.find((g) => g.d === day);
  const chosen = l.filter((g) => picks.has(g.d));
  const [first, second] = held
    ? [
        `${words.date(held.d)}: ${parts(held)
          .reverse()
          .map((p) => `${hm(round(p.minutes))} ${p.name}`)
          .join(', ')}`,
        '',
      ]
    : full
      ? [
          heldBy(l, full)
            ? t('cal.dai_piena', { n: model.pen(full).name, h: hoursText(heldBy(l, full)) })
            : t('cal.dai_vuota', { n: model.pen(full).name }),
          t('cal.dai_tocca'),
        ]
      : chosen.length
        ? [
            chosen.length === 1
              ? t('cal.dai_uno', { d: words.date(chosen[0]!.d) })
              : t('cal.dai_piu', { n: chosen.length }),
            t('cal.dai_tira'),
          ]
        : ['', t('cal.dai_aiuto')];

  return (
    <InkClock>
      <View testID="cal-share">
        <Head
          title={
            spare < 30
              ? t('cal.ink_di_zero', { n: me.name })
              : t('cal.ink_di', { n: me.name, h: hoursText(spare) })
          }
          button={t('cal.fatto')}
          onButton={back}
        />
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 14, marginTop: 10 }}>
          <Pressable
            testID="cal-ink-up"
            accessibilityRole="button"
            accessibilityLabel={t('cal.tutte_penne')}
            onPress={() => swap({ kind: 'ink', of: model.parent(of) })}
            style={{ alignItems: 'center', gap: 2 }}
          >
            <FullPen
              color={me.color}
              minutes={total}
              cap={cap * 1.12}
              w={84}
              h={204}
              font={25}
              dark={c.dark}
              text={c.t}
            />
            <Text
              numberOfLines={1}
              style={{
                maxWidth: 100,
                color: wordColor(me.color, c.dark),
                fontSize: 14,
                fontWeight: '700',
              }}
            >
              {me.name}
            </Text>
            <Text style={{ color: c.t2, fontSize: 11.5, fontWeight: '500' }}>
              {t('cal.da_dare', { h: hoursText(spare) })}
            </Text>
          </Pressable>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{
              flexGrow: 1,
              justifyContent: 'flex-end',
              alignItems: 'flex-end',
              gap: 6,
              paddingHorizontal: 3,
            }}
          >
            {kids.map((id) => {
              const days = l.filter((g) => g.own.has(id)).length;
              const max = mostFor(glasses, id, picks, can) + again(id);
              return (
                <InkPen
                  key={id}
                  pen={model.pen(id)}
                  minutes={inPen(id)}
                  cap={cap * 1.12}
                  w={w}
                  h={h}
                  live={live === id}
                  c={c}
                  scale={cap / (h * 0.7)}
                  repeats={again(id)}
                  min={again(id)}
                  max={max}
                  limit={full === id || (picks.size && max > inPen(id) + 15) ? max : null}
                  note={
                    days
                      ? days === 1
                        ? t('cal.un_g')
                        : t('cal.n_g', { n: days })
                      : again(id)
                        ? t('cal.ogni_di')
                        : ''
                  }
                  onLive={(x) => {
                    setLive(x);
                    setActive(x);
                  }}
                  onDrag={dragPen}
                  onDrop={() => {
                    // the pen has taken: the days picked are done
                    setPicks(NOBODY);
                    drop();
                  }}
                  onTap={(x) => {
                    if (model.children(x).length) swap({ kind: 'ink', of: x });
                    else setActive(x);
                  }}
                />
              );
            })}
          </ScrollView>
        </View>
        <ScrollView
          testID="cal-share-days"
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginTop: 12, marginHorizontal: -4, borderTopWidth: 1, borderTopColor: c.line }}
          contentContainerStyle={{ gap: 6, paddingTop: 10, paddingHorizontal: 4 }}
        >
          {l.map((g, i) => (
            <DayGlass
              key={g.d}
              g={g}
              n={words.number(g.d)}
              month={
                !i || monthOf(l[i - 1]!.d) !== monthOf(g.d) ? words.month(monthOf(g.d), true) : null
              }
              label={words.date(g.d)}
              parts={parts(g)}
              tall={Math.round(LOW + (TALL - LOW) * (g.total / most))}
              picked={picks.has(g.d)}
              asked={
                full !== null &&
                !picks.size &&
                can(full, g.d) &&
                g.total - (g.own.get(full) ?? 0) > 2.5
              }
              c={c}
              onLine={dragDay}
              onDrop={drop}
              onPick={pick}
            />
          ))}
        </ScrollView>
        <View accessibilityLiveRegion="polite" style={{ minHeight: 40, marginTop: 4, gap: 1 }}>
          {first ? (
            <Text
              testID="cal-share-said"
              numberOfLines={2}
              style={{ color: c.t, fontSize: 15.5, fontWeight: '700', textAlign: 'center' }}
            >
              {first}
            </Text>
          ) : null}
          {second ? (
            <Text
              style={{
                color: c.t2,
                fontSize: 13,
                lineHeight: 17.5,
                fontWeight: '500',
                textAlign: 'center',
              }}
            >
              {second}
            </Text>
          ) : null}
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            marginTop: 6,
            paddingTop: 6,
            borderTopWidth: 1,
            borderTopColor: c.line,
          }}
        >
          <Link
            testID="cal-ink-all"
            label={t('cal.tutte_penne')}
            size={15.5}
            weight="600"
            onPress={() => swap({ kind: 'ink', of: model.parent(of) })}
          />
          <UndoHere kind="ink" testID="cal-ink-undo" onUndo={reset} />
          {kids.length > 1 ? (
            <Link
              testID="cal-ink-even"
              label={t('cal.parti_uguali')}
              size={15.5}
              weight="600"
              onPress={() => {
                reset();
                setPicks(NOBODY);
                act.share(of, evenly(glasses, kids, can));
              }}
            />
          ) : null}
        </View>
      </View>
    </InkClock>
  );
}
