import { useRef, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { firstOf, hm, I, shortHours, type CalModel } from '../calModel';
import type { StudyTimes } from '../time';
import { useCal } from './api';
import { Moon } from './FreeWindow';
import { useCl, waterOf, type Cl, type Water } from './look';
import { Head, Link, Segment } from './parts';

const MOST = 960;
const QUARTER = 15;
const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** A day of the week: a tall glass, that a finger fills. */
function TallGlass({
  i,
  name,
  label,
  minutes,
  full,
  h,
  c,
  water,
  rest,
  onDrag,
  onDrop,
}: {
  i: number;
  name: string;
  label: string;
  minutes: number;
  /** the minutes of a glass that is full */
  full: number;
  h: number;
  c: Cl;
  water: Water;
  rest: string;
  onDrag: (m: number) => void;
  onDrop: () => void;
}) {
  const [grip, setGrip] = useState<{ minutes: number; k: number } | null>(null);
  const at = grip ?? { minutes, k: full / h };
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    activeOffsetY: [-5, 5],
    onActivate: () => setGrip({ minutes, k: full / h }),
    onUpdate: (e) => {
      const m = Math.round((at.minutes - e.translationY * at.k) / QUARTER) * QUARTER;
      onDrag(Math.max(0, Math.min(MOST, m)));
    },
    onDeactivate: () => {
      setGrip(null);
      onDrop();
    },
  });
  const level = Math.min(h, (minutes / full) * h);
  const wet = useAnimatedStyle(() => ({ height: withTiming(level, { duration: 120 }) }), [level]);
  return (
    <GestureDetector gesture={pan}>
      <View
        testID={`cal-week-${i}`}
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
        style={{ flex: 1, alignItems: 'center' }}
      >
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          style={{ height: 22, color: c.t, fontSize: 14, fontWeight: '700', letterSpacing: -0.4 }}
        >
          {minutes ? shortHours(minutes) : ''}
        </Text>
        <View
          style={{
            alignSelf: 'stretch',
            height: h,
            borderRadius: 14,
            overflow: 'hidden',
            justifyContent: 'flex-end',
            backgroundColor: 'rgba(120,120,128,.2)',
          }}
        >
          {minutes ? null : (
            <View
              style={{ position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' }}
            >
              <Moon size={17} color={water.moon} />
            </View>
          )}
          <Animated.View
            style={[{ overflow: 'hidden', backgroundColor: water.full, alignItems: 'center' }, wet]}
          >
            <View style={{ alignSelf: 'stretch', height: 3, backgroundColor: water.fullTop }} />
            <View
              style={{
                width: 18,
                height: 4,
                marginTop: 8,
                borderRadius: 2,
                backgroundColor: '#fff',
              }}
            />
          </Animated.View>
        </View>
        <Text
          maxFontSizeMultiplier={1.1}
          style={{ marginTop: 7, color: c.t2, fontSize: 12.5, fontWeight: '600' }}
        >
          {name}
        </Text>
      </View>
    </GestureDetector>
  );
}

/** The usual week, over the month: always, or only for that month. It fills the days one does not touch (foglioSettimana on the website). */
export function WeekWindow({ month }: { month: number }) {
  const { model, act, words, back } = useCal();
  const c = useCl();
  const water = waterOf(c.dark);
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const key = I(firstOf(month)).slice(0, 7);
  const saved = model.times;
  const [mode, setMode] = useState<'a' | 'm'>(saved.m[key] ? 'm' : 'a');
  /** the seven days while a finger is moving one; once they are saved they are in the model */
  const [moving, setMoving] = useState<{ days: number[]; full: number; of: CalModel } | null>(null);
  const latest = useRef<number[] | null>(null);
  const draft = moving?.of === model ? moving : null;
  const always = saved.a ?? model.usual();
  const own = mode === 'm' ? saved.m[key] : undefined;
  const base = own ?? always;
  const now = draft?.days ?? base;
  const full = draft?.full ?? Math.max(360, ...base);

  const write = (l: number[] | null) =>
    act.times((x): StudyTimes => {
      if (mode === 'a') return { ...x, a: l };
      const m = { ...x.m };
      if (l) m[key] = l;
      else delete m[key];
      return { ...x, m };
    }, 'time');
  const drag = (i: number, m: number) => {
    if (now[i] === m) return;
    haptic.select();
    latest.current = now.map((v, k) => (k === i ? m : v));
    setMoving({ days: latest.current, full, of: model });
  };
  const drop = () => {
    const days = latest.current;
    latest.current = null;
    if (days) write(days);
  };

  return (
    <View testID="cal-week">
      <Head
        title={mode === 'm' ? t('cal.sett_di', { m: words.month(month) }) : t('cal.mia_sett')}
        sub={t('cal.riempie', { h: hm(now.reduce((a, b) => a + b, 0)) })}
        button={t('cal.fatto')}
        onButton={back}
      />
      <Segment
        testID="cal-week-mode"
        value={mode}
        items={[
          { id: 'a', label: t('cal.sempre') },
          { id: 'm', label: t('cal.solo_m', { m: words.month(month) }) },
        ]}
        onChange={(m) => {
          setMoving(null);
          setMode(m);
        }}
      />
      <View style={{ flexDirection: 'row', gap: 9, marginTop: 16 }}>
        {DAYS.map((i) => (
          <TallGlass
            key={i}
            i={i}
            name={words.weekday(i)}
            label={words.weekday(i, true)}
            minutes={now[i]!}
            full={full}
            h={Math.round(Math.max(130, Math.min(200, height * 0.24)))}
            c={c}
            water={water}
            rest={t('cal.riposo')}
            onDrag={(m) => drag(i, m)}
            onDrop={drop}
          />
        ))}
      </View>
      <View style={{ minHeight: 44, marginTop: 6, alignItems: 'center' }}>
        {mode === 'a' ? (
          <Link
            testID="cal-week-average"
            label={t('cal.mia_media')}
            onPress={() => {
              const { weekday, weekend } = model.data.measured;
              write(DAYS.map((i) => Math.round((i < 5 ? weekday : weekend) / QUARTER) * QUARTER));
            }}
          />
        ) : own ? (
          <Link
            testID="cal-week-usual"
            label={t('cal.come_sempre')}
            onPress={() => {
              write(null);
              setMode('a');
            }}
          />
        ) : null}
      </View>
    </View>
  );
}
