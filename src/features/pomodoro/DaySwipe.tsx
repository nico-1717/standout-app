import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated,
  FlatList,
  PanResponder,
  Pressable,
  useWindowDimensions,
  View,
  type FlatListInstance,
} from 'react-native';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { Dot, useThin } from '@/ui/thin';

import { addDays, monday } from './historyLogic';
import type { Words } from './historyText';

const GAP = 2;
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/** The days in a row, to scroll sideways: from the first session (at least a year) to the end of this week. */
export function DayStrip({
  x,
  day,
  full,
  onDay,
}: {
  x: Words;
  day: string;
  /** the days with something in them */
  full: ReadonlySet<string>;
  onDay: (g: string) => void;
}) {
  const c = useThin();
  const { today } = x;
  const { width: win } = useWindowDimensions();
  const [width, setWidth] = useState(Math.max(280, win - 24));
  const step = (width - 6 * GAP) / 7 + GAP;
  const list = useRef<FlatListInstance>(null);
  const offset = useRef<number | null>(null);

  const first = useMemo(() => {
    let g = addDays(today, -364);
    for (const f of full) if (f < g) g = f;
    return monday(day < g ? day : g);
  }, [full, today, day]);
  const days = useMemo(
    () =>
      Array.from({ length: daysBetween(first, addDays(monday(today), 6)) + 1 }, (_, i) =>
        addDays(first, i),
      ),
    [first, today],
  );

  const at = daysBetween(first, day);
  const week = daysBetween(first, monday(day));
  // chosen with the arrows or turning the page: if it cannot be seen, its week comes into view
  useEffect(() => {
    const from = offset.current ?? week * step;
    const seen = at * step >= from - 2 && (at + 1) * step - GAP <= from + width + 2;
    if (!seen) list.current?.scrollToOffset({ offset: week * step, animated: true });
  }, [at, week, step, width]);

  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ marginTop: 8, marginHorizontal: -8 }}
    >
      <FlatList
        ref={list}
        testID="day-strip"
        horizontal
        data={days}
        extraData={[day, full, c]}
        keyExtractor={(g) => g}
        showsHorizontalScrollIndicator={false}
        initialScrollIndex={week}
        initialNumToRender={14}
        windowSize={7}
        snapToInterval={step}
        getItemLayout={(_, index) => ({ length: step, offset: step * index, index })}
        scrollEventThrottle={32}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.x;
        }}
        renderItem={({ item: g }) => {
          const on = g === day;
          const off = g > today;
          return (
            <Pressable
              testID={`strip-${g}`}
              accessibilityRole="button"
              accessibilityLabel={x.dayLong(g)}
              accessibilityState={{ selected: on, disabled: off }}
              disabled={off}
              onPress={() => onDay(g)}
              style={{
                width: step - GAP,
                marginRight: GAP,
                minHeight: 60,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                backgroundColor: on ? c.blue : 'transparent',
                opacity: off ? 0.32 : 1,
              }}
            >
              <Text style={{ color: on ? '#fff' : c.t3, fontSize: 12.5, fontWeight: '600' }}>
                {/* the first of the month says the month: scrolling far one knows where one is */}
                {g.endsWith('-01')
                  ? x.date(g, { month: 'short' }).replace('.', '')
                  : x.dayLetter(g)}
              </Text>
              <Text style={{ color: on ? '#fff' : c.t, fontSize: 16, fontWeight: '800' }}>
                {+g.slice(8)}
              </Text>
              <Dot size={5} color={full.has(g) ? (on ? '#fff' : c.orange) : 'transparent'} />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

interface Turn {
  /** after today there is nothing: it resists */
  last: boolean;
  width: number;
  onTurn: (by: 1 | -1) => void;
}

/** The page follows the finger; past 56 points it goes away and the new one comes in from the other side. */
class TurnGesture {
  private cfg: Turn;
  readonly responder;
  constructor(
    private readonly x: Animated.Value,
    cfg: Turn,
  ) {
    this.cfg = cfg;
    this.responder = PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) =>
        Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_e, g) => this.x.setValue(this.pull(g.dx)),
      onPanResponderRelease: (_e, g) => this.leave(g.dx),
      onPanResponderTerminate: () => this.leave(0),
    });
  }
  private pull(dx: number) {
    return dx < 0 && this.cfg.last ? dx / 4 : dx;
  }
  private to(value: number, duration: number, then?: () => void) {
    Animated.timing(this.x, { toValue: value, duration, useNativeDriver: true }).start(then);
  }
  private leave(dx: number) {
    if (Math.abs(dx) < 56 || (dx < 0 && this.cfg.last)) {
      this.to(0, 160);
      return;
    }
    const by = dx < 0 ? 1 : -1;
    this.to(-by * this.cfg.width, 140, () => {
      this.cfg.onTurn(by);
      this.x.setValue(by * this.cfg.width * 0.6);
      this.to(0, 180);
    });
  }
  update(cfg: Turn) {
    this.cfg = cfg;
  }
}

/** The hours of a day: a swipe to the left goes to the day after, to the right to the day before. */
export function TurnDay({
  day,
  today,
  onDay,
  children,
}: {
  day: string;
  today: string;
  onDay: (g: string) => void;
  children: ReactNode;
}) {
  const { width } = useWindowDimensions();
  const [x] = useState(() => new Animated.Value(0));
  const cfg: Turn = {
    last: day >= today,
    width,
    onTurn: (by) => {
      haptic.select();
      onDay(addDays(day, by));
    },
  };
  const [gesture] = useState(() => new TurnGesture(x, cfg));
  useEffect(() => {
    gesture.update(cfg);
  });
  return (
    <View testID="day-turn" {...gesture.responder.panHandlers}>
      <Animated.View style={{ transform: [{ translateX: x }] }}>{children}</Animated.View>
    </View>
  );
}
