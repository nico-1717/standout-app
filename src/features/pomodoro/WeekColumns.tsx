import { useEffect, useState } from 'react';
import { PanResponder, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { Ic } from '@/ui/thin';

import { useGlassTint } from './Glass';
import { moveMinutes, short } from './pageLogic';
import { nums } from './PageParts';
import { dayName } from './repeatText';

/** the highest column */
const TOP = 164;
/** the finger for one step of the minutes */
const STEP = 13;

interface Cb {
  minutes: number;
  /** the minutes put with a tap */
  base: number;
  set: (minutes: number) => void;
  hold: (held: boolean) => void;
}
/** Follows the finger on a column: up and down changes the minutes, a tap puts the day or takes it off. */
class ColumnGesture {
  private cb: Cb;
  private from = 0;
  private moved = false;
  /** what was there before a tap took it off */
  private gone = 0;
  readonly responder;
  constructor(cb: Cb) {
    this.cb = cb;
    this.responder = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        this.from = this.cb.minutes;
        this.moved = false;
        this.cb.hold(true);
      },
      onPanResponderMove: (_, g) => {
        if (!this.moved && Math.abs(g.dy) < 6) return;
        this.moved = true;
        const m = moveMinutes(this.from, Math.round(-g.dy / STEP));
        if (m !== this.cb.minutes) this.cb.set(m);
      },
      onPanResponderRelease: () => {
        this.cb.hold(false);
        if (!this.moved) this.tap();
      },
      onPanResponderTerminate: () => this.cb.hold(false),
    });
  }
  tap() {
    const now = this.cb.minutes;
    if (now) this.gone = now;
    this.cb.set(now ? 0 : this.gone || this.cb.base);
  }
  update(cb: Cb) {
    this.cb = cb;
  }
}

function Column({
  day,
  minutes,
  base,
  most,
  today,
  onSet,
  onHold,
}: {
  /** 0 = Monday */
  day: number;
  minutes: number;
  base: number;
  /** the minutes of the highest column */
  most: number;
  today: boolean;
  onSet: (minutes: number) => void;
  onHold: (held: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const [held, setHeld] = useState(false);
  const cb: Cb = {
    minutes,
    base,
    set: (m) => {
      haptic.select();
      onSet(m);
    },
    hold: (h) => {
      setHeld(h);
      onHold(h);
    },
  };
  const [g] = useState(() => new ColumnGesture(cb));
  useEffect(() => {
    g.update(cb);
  });
  const tint = useGlassTint();
  const target = minutes ? Math.max(20, Math.round((minutes / most) * TOP)) : 44;
  const h = useSharedValue(target);
  useEffect(() => {
    h.set(withTiming(target, { duration: held ? 60 : 220, reduceMotion: ReduceMotion.System }));
  }, [h, target, held]);
  const size = useAnimatedStyle(() => ({ height: h.get() }));
  return (
    <View
      testID={`week-day-${day}`}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t('pomodoro.pp_minuti_di', {
        giorno: dayName(day, i18n.language, 'long'),
      })}
      accessibilityValue={{ text: minutes ? short(minutes * 60) : '0' }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }, { name: 'activate' }]}
      onAccessibilityAction={(e) => {
        const a = e.nativeEvent.actionName;
        if (a === 'activate') g.tap();
        else cb.set(moveMinutes(minutes, a === 'increment' ? 1 : -1));
      }}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}
      {...g.responder.panHandlers}
    >
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1}
        style={[{ color: '#fff', fontSize: 13.5, fontWeight: '700', letterSpacing: -0.3 }, nums]}
      >
        {minutes ? short(minutes * 60) : ''}
      </Text>
      <Animated.View
        style={[
          { width: '100%', borderRadius: 14, alignItems: 'center' },
          minutes
            ? {
                backgroundColor: today
                  ? '#fff'
                  : held
                    ? 'rgba(255,255,255,.42)'
                    : 'rgba(255,255,255,.3)',
                boxShadow: today ? undefined : 'inset 0 1px 0 rgba(255,255,255,.45)',
              }
            : {
                justifyContent: 'center',
                borderWidth: 1.5,
                borderStyle: 'dashed',
                borderColor: 'rgba(255,255,255,.42)',
              },
          size,
        ]}
      >
        {minutes ? (
          <View
            style={{
              width: 18,
              height: 3,
              marginTop: 8,
              borderRadius: 2,
              opacity: today ? 0.6 : 0.75,
              backgroundColor: today ? tint.b : '#fff',
            }}
          />
        ) : (
          <Ic name="plus" color={tint.soft} size={17} width={2.2} />
        )}
      </Animated.View>
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.1}
        style={{
          color: today ? '#fff' : tint.soft,
          fontSize: 12.5,
          fontWeight: today ? '700' : '600',
        }}
      >
        {dayName(day, i18n.language, 'short')}
      </Text>
    </View>
  );
}

/** A column for each day of the week: drag it up or down, tap it to put the day or take it off. */
export function WeekColumns({
  week,
  base,
  today,
  onChange,
  onHold,
}: {
  week: number[];
  /** the minutes of a day put with a tap */
  base: number;
  /** 0 = Monday */
  today: number;
  onChange: (week: number[]) => void;
  onHold: (held: boolean) => void;
}) {
  const most = Math.max(60, ...week);
  return (
    <View
      testID="week-columns"
      style={{ flexDirection: 'row', gap: 6, height: 218, marginTop: 14 }}
    >
      {week.map((m, i) => (
        <Column
          key={i}
          day={i}
          minutes={m}
          base={base}
          most={most}
          today={i === today}
          onSet={(v) => onChange(week.map((x, j) => (j === i ? v : x)))}
          onHold={onHold}
        />
      ))}
    </View>
  );
}
