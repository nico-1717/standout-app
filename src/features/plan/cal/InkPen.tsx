import { memo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { Text } from '@/ui/CappedText';

import { hoursText, wordColor, type Pen } from '../calModel';
import { FullPen } from './Ink';
import type { Cl } from './look';

/** the hours go one by one */
export const HOUR = 60;

/** One pen that is filled and emptied with a finger. A tap opens its parts. */
export const InkPen = memo(function InkPen({
  pen,
  minutes,
  cap,
  w,
  h,
  note,
  repeats,
  live,
  c,
  /** minutes for each point of the finger */
  scale,
  min,
  max,
  limit,
  onLive,
  onDrag,
  onDrop,
  onTap,
}: {
  pen: Pen;
  minutes: number;
  cap: number;
  w: number;
  h: number;
  note: string;
  /** how much of it is for what repeats */
  repeats: number;
  live: boolean;
  c: Cl;
  scale: number;
  /** what repeats in it: it does not go under that */
  min: number;
  max: number;
  /** a dotted line: up to where it can go */
  limit?: number | null;
  onLive: (id: string | null) => void;
  /** `over` = the finger goes on and there is nothing more to take */
  onDrag: (id: string, minutes: number, over?: boolean) => void;
  onDrop: (id: string) => void;
  onTap: (id: string) => void;
}) {
  // what it had when the finger took it
  const [grip, setGrip] = useState<{ minutes: number; scale: number; max: number } | null>(null);
  const at = grip ?? { minutes, scale, max };
  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,
    activeOffsetY: [-6, 6],
    failOffsetX: [-10, 10],
    onActivate: () => {
      setGrip({ minutes, scale, max });
      onLive(pen.id);
    },
    onUpdate: (e) => {
      const m = at.minutes - e.translationY * at.scale;
      onDrag(
        pen.id,
        Math.max(min, Math.min(at.max, Math.round(m / HOUR) * HOUR)),
        m > at.max + HOUR / 3,
      );
    },
    onDeactivate: () => {
      setGrip(null);
      onDrop(pen.id);
    },
  });
  const step = (by: 1 | -1) => {
    const m = minutes + by * HOUR;
    if (m < 0 || (m > max && minutes >= max)) {
      if (m > max) onDrag(pen.id, max, true);
      return;
    }
    onDrag(pen.id, Math.min(m, max));
    onDrop(pen.id);
  };
  return (
    <GestureDetector gesture={pan}>
      <Pressable
        testID={`cal-ink-${pen.id}`}
        accessibilityRole="adjustable"
        accessibilityLabel={pen.name}
        accessibilityValue={{ text: hoursText(minutes) }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
        onPress={() => onTap(pen.id)}
        style={{ alignItems: 'center', gap: 2 }}
      >
        <FullPen
          color={pen.color}
          minutes={minutes}
          cap={cap}
          w={w}
          h={h}
          font={15}
          handle
          repeats={repeats}
          live={live}
          dark={c.dark}
          text={c.t}
        />
        {limit ? (
          <View
            testID={`cal-ink-limit-${pen.id}`}
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: -3,
              width: w + 6,
              // where the ink would be with so many minutes (FullPen)
              top:
                (44 * w) / 52 +
                (h - (44 * w) / 52) * (1 - Math.min(1, limit / Math.max(1, cap))) -
                7,
              flexDirection: 'row',
              justifyContent: 'space-between',
            }}
          >
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <View
                key={i}
                style={{ width: 3, height: 3, borderRadius: 1.5, backgroundColor: c.t }}
              />
            ))}
          </View>
        ) : null}
        <Text
          numberOfLines={1}
          style={{
            maxWidth: w,
            color: wordColor(pen.color, c.dark),
            fontSize: 12.5,
            fontWeight: '700',
            letterSpacing: -0.25,
          }}
        >
          {pen.name}
        </Text>
        <Text style={{ color: c.t2, fontSize: 11.5, fontWeight: '500' }}>{note || ' '}</Text>
      </Pressable>
    </GestureDetector>
  );
});
