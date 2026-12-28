import { useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import { useTranslation } from 'react-i18next';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { strokePath } from '../calGrid';
import { dow, firstOf, hm, hoursText, I, monthOf, type CalModel } from '../calModel';
import type { StudyTimes } from '../time';
import { useCal } from './api';
import { useCl, type Cl } from './look';
import { Arrow, Foot, Head, Link, Segment } from './parts';

const NAME_W = 68;
const ROOM_W = 74;
const MOST = 960;
const QUARTER = 15;
const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** One day of the week: a stroke as long as the time, that a finger makes longer or shorter. */
function DayBar({
  name,
  label,
  minutes,
  changed,
  k,
  seed,
  c,
  rest,
  onDrag,
  onDrop,
}: {
  name: string;
  label: string;
  minutes: number;
  /** not as always: orange */
  changed: boolean;
  /** points for each minute */
  k: number;
  seed: number;
  c: Cl;
  rest: string;
  onDrag: (m: number) => void;
  onDrop: () => void;
}) {
  const [grip, setGrip] = useState<{ minutes: number; k: number } | null>(null);
  const at = grip ?? { minutes, k };
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: () => setGrip({ minutes, k }),
    onUpdate: (e) => {
      const m = Math.round((at.minutes + e.translationX / at.k) / QUARTER) * QUARTER;
      onDrag(Math.max(0, Math.min(MOST, m)));
    },
    onDeactivate: () => {
      setGrip(null);
      onDrop();
    },
  });
  const w = Math.max(minutes ? 22 : 0, minutes * k);
  const color = changed ? '#A86A00' : '#0B6FD8';
  return (
    <GestureDetector gesture={pan}>
      <View
        testID={`cal-time-${seed - 2}`}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ text: minutes ? hm(minutes) : rest }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => {
          const by = e.nativeEvent.actionName === 'increment' ? QUARTER : -QUARTER;
          onDrag(Math.max(0, Math.min(MOST, minutes + by)));
          onDrop();
        }}
        style={{ flexDirection: 'row', alignItems: 'center', height: 44 }}
      >
        <Text
          maxFontSizeMultiplier={1.1}
          style={{ width: NAME_W, color: minutes ? c.t : c.t3, fontSize: 15, fontWeight: '600' }}
        >
          {name}
        </Text>
        <View style={{ flex: 1, height: 34 }}>
          {minutes ? (
            <>
              <Svg
                width={w + 4}
                height={38}
                viewBox={`-2 -2 ${w + 4} 38`}
                style={{ position: 'absolute', left: -2, top: -2 }}
              >
                <Path
                  d={strokePath(w, 34, seed)}
                  fill={color}
                  stroke={color}
                  strokeWidth={3}
                  strokeLinejoin="round"
                />
              </Svg>
              <View
                style={{
                  position: 'absolute',
                  left: w - 14,
                  top: 8,
                  width: 4,
                  height: 18,
                  borderRadius: 2,
                  backgroundColor: 'rgba(255,255,255,.8)',
                }}
              />
            </>
          ) : null}
          <Text
            maxFontSizeMultiplier={1.1}
            style={{
              position: 'absolute',
              left: minutes ? w + 10 : 0,
              top: 8,
              color: minutes ? c.t : c.t3,
              fontSize: 15,
              fontWeight: '700',
            }}
          >
            {minutes ? hm(minutes) : rest}
          </Text>
        </View>
      </View>
    </GestureDetector>
  );
}

/** How much one can study: always, a month, a week. The most precise wins. */
export function TimeWindow() {
  const { model, act, words, back } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const [mode, setMode] = useState<'a' | 'm' | 'w'>('a');
  const [monday, setMonday] = useState(model.today - dow(model.today));
  const [month, setMonth] = useState(monthOf(model.today));
  /** the seven days while a finger is moving one; once they are saved they are in the model */
  const [moving, setMoving] = useState<{ days: number[]; of: CalModel } | null>(null);
  const latest = useRef<number[] | null>(null);
  const draft = moving?.of === model ? moving.days : null;
  const saved = model.times;
  const key = mode === 'm' ? I(firstOf(month)).slice(0, 7) : I(monday);
  const always = saved.a ?? model.usual();
  const base = mode === 'w' ? model.weekAt(monday + 3, saved, 'w') : always;
  const own = mode === 'a' ? null : (saved[mode][key] ?? null);
  const now = draft ?? (mode === 'a' ? always : (own ?? base));

  const write = (l: number[] | null) =>
    act.times((x): StudyTimes => {
      if (mode === 'a') return { ...x, a: l };
      const table = { ...x[mode] };
      if (l) table[key] = l;
      else delete table[key];
      return { ...x, [mode]: table };
    });
  const drag = (i: number, m: number) => {
    if (now[i] === m) return;
    haptic.select();
    latest.current = now.map((v, k) => (k === i ? m : v));
    setMoving({ days: latest.current, of: model });
  };
  const drop = () => {
    const days = latest.current;
    latest.current = null;
    if (days) write(days);
  };

  const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);
  const different = now.filter((m, i) => m !== base[i]).length;
  let inMonth = 0;
  if (mode === 'm')
    for (let d = firstOf(month); d < firstOf(month + 1); d++)
      inMonth += (saved.w[I(d - dow(d))] ?? now)[dow(d)]!;
  const k = (Math.min(620, width) - 40 - NAME_W - ROOM_W) / Math.max(360, ...now);
  const year = Math.floor(month / 12);
  const name =
    mode === 'm'
      ? words.month(month) + (year === Math.floor(monthOf(model.today) / 12) ? '' : ` ${year}`)
      : t('cal.da_a', {
          a:
            monthOf(monday) === monthOf(monday + 6)
              ? words.number(monday)
              : words.write(monday, { day: 'numeric', month: 'short' }),
          b: words.write(monday + 6, { day: 'numeric', month: 'long' }),
        });
  const go = (by: 1 | -1) => {
    setMoving(null);
    if (mode === 'm') setMonth(Math.max(monthOf(model.today), month + by));
    else setMonday(Math.max(model.today - dow(model.today), monday + 7 * by));
  };
  const monthSaved = saved.m[I(monday + 3).slice(0, 7)];

  return (
    <View testID="cal-time">
      <Head title={t('cal.quanto')} size={23.5} button={t('cal.fatto')} onButton={back} />
      <Segment
        testID="cal-time-mode"
        value={mode}
        items={[
          { id: 'a', label: t('cal.sempre') },
          { id: 'm', label: t('cal.mese') },
          { id: 'w', label: t('cal.settimana') },
        ]}
        onChange={(m) => {
          setMoving(null);
          setMode(m);
        }}
      />
      {mode === 'a' ? null : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: 52,
            marginTop: 4,
          }}
        >
          <Arrow testID="cal-time-before" to="left" onPress={() => go(-1)} />
          <View style={{ alignItems: 'center' }}>
            <Text style={{ color: c.t, fontSize: 18, fontWeight: '800', letterSpacing: -0.63 }}>
              {name}
            </Text>
            <Text style={{ color: c.t2, fontSize: 13, fontWeight: '500' }}>
              {!different
                ? t('cal.come_al_solito')
                : mode === 'w'
                  ? different === 1
                    ? t('cal.uno_diverso')
                    : t('cal.n_diversi', { n: different })
                  : t(sum(now) < sum(base) ? 'cal.meno_solito' : 'cal.piu_solito')}
            </Text>
          </View>
          <Arrow testID="cal-time-after" to="right" onPress={() => go(1)} />
        </View>
      )}
      <View style={{ marginTop: 8 }}>
        {DAYS.map((i) => (
          <DayBar
            key={i}
            name={words.weekday(i) + (mode === 'w' ? ` ${words.number(monday + i)}` : '')}
            label={words.weekday(i, true)}
            minutes={now[i]!}
            changed={mode !== 'a' && now[i] !== base[i]}
            k={k}
            seed={i + 2}
            c={c}
            rest={t('cal.riposo')}
            onDrag={(m) => drag(i, m)}
            onDrop={drop}
          />
        ))}
      </View>
      <Foot
        title={
          mode === 'a'
            ? t('cal.a_settimana', { h: hm(sum(now)) })
            : mode === 'm'
              ? t('cal.nel_mese', { h: hoursText(inMonth), m: words.month(month) })
              : t('cal.sett_h', { h: hm(sum(now)) })
        }
        sub={t(
          mode === 'a' ? 'cal.ogni_sett' : mode === 'm' ? 'cal.arancio_mese' : 'cal.arancio_sett',
        )}
      >
        {mode === 'a' ? (
          <Link
            testID="cal-time-average"
            label={t('cal.mia_media')}
            onPress={() => {
              const { weekday, weekend } = model.data.measured;
              write(DAYS.map((i) => Math.round((i < 5 ? weekday : weekend) / QUARTER) * QUARTER));
            }}
          />
        ) : own ? (
          <Link
            testID="cal-time-usual"
            label={
              mode === 'w' && monthSaved
                ? t('cal.come_mese', { m: words.month(monthOf(monday + 3)) })
                : t('cal.come_sempre')
            }
            onPress={() => write(null)}
          />
        ) : null}
      </Foot>
    </View>
  );
}
