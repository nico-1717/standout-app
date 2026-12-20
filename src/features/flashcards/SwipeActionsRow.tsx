import { useEffect, useRef, type ReactNode } from 'react';
import { Pressable, Text, View, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Icon } from './game/GameUi';

/** How wide each button behind the row is (.swipe-btn of fc_insert.css). */
const WIDTH = 86;
const SPRING = { damping: 20, stiffness: 240 } as const;

export type SwipeAction = {
  key: string;
  label: string;
  color: string;
  icon: string | string[];
  onPress: () => void;
};

/**
 * A row of «Big Insert» that slides to the right to show its buttons on the left (the website's .swipe-actions:
 * Delete, then Child or Detach). Only the strip at the top takes the swipe, so the fields below keep their own touches;
 * past half way it stays open, otherwise it goes back. A button closes the row and then acts.
 */
export function SwipeActionsRow(p: {
  testID: string;
  actions: SwipeAction[];
  radius: number;
  /** the card look of the row (it slides over the buttons) */
  contentStyle: ViewStyle;
  strip: ReactNode;
  children: ReactNode;
}) {
  const x = useSharedValue(0);
  const start = useSharedValue(0);
  const total = WIDTH * p.actions.length;
  const latest = useRef(p.actions);
  useEffect(() => {
    latest.current = p.actions;
  });
  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-12, 12],
    onActivate: () => {
      'worklet';
      start.set(x.get());
    },
    onUpdate: (e) => {
      'worklet';
      const v = start.get() + e.translationX;
      // past the buttons there is some resistance; to the left it does not go
      x.set(v > total ? total + (v - total) * 0.3 : Math.max(0, v));
    },
    onDeactivate: (e) => {
      'worklet';
      const open = start.get() + e.translationX > total / 2;
      x.set(withSpring(open ? total : 0, SPRING));
    },
  });
  const row = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }] }));
  const back = useAnimatedStyle(() => ({ opacity: x.get() > 2 ? 1 : 0 }));
  return (
    <View>
      <Animated.View
        style={[
          {
            position: 'absolute',
            top: 0,
            bottom: 0,
            left: 0,
            flexDirection: 'row',
            borderRadius: p.radius,
            overflow: 'hidden',
          },
          back,
        ]}
      >
        {p.actions.map((a) => (
          <Pressable
            key={a.key}
            testID={`${p.testID}-${a.key}`}
            accessibilityRole="button"
            accessibilityLabel={a.label}
            onPress={() => {
              x.set(withSpring(0, SPRING));
              latest.current.find((o) => o.key === a.key)?.onPress();
            }}
            style={({ pressed }) => ({
              width: WIDTH,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              backgroundColor: a.color,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Icon d={a.icon} size={21} color="#fff" />
            <Text style={{ color: '#fff', fontSize: 11.5, fontWeight: '800' }}>{a.label}</Text>
          </Pressable>
        ))}
      </Animated.View>
      <Animated.View style={[p.contentStyle, row]}>
        <GestureDetector gesture={pan}>
          <View>{p.strip}</View>
        </GestureDetector>
        {p.children}
      </Animated.View>
    </View>
  );
}
