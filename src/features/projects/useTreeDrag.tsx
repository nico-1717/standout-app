import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { View, type HostInstance, type LayoutChangeEvent } from 'react-native';
import {
  GestureDetector,
  usePanGesture,
  type PanGestureActiveEvent,
} from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { topHostY } from '@/ui/floatingDock';
import { Text } from '@/ui/CappedText';

import { useDropZones } from './DropZones';
import { mix } from './look';
import type { Pj } from './PjLook';
import { useScrollBridge } from './ScrollBridge';
import { HOLD_MS, LAND_MS, TreeDrag, type TreeDragConfig, type TreeDragUi } from './treeDrag';
import { STEP } from './treeDrop';

const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
const SLIDE = { duration: 230, easing: EASE };
const LAND = { duration: LAND_MS, easing: EASE };
/** The list is a little inside the page. */
const LEFT = 16;
const RIGHT = 6;

interface Card {
  /** how much the finger has moved: written by the gesture itself, so the card never waits for the rest */
  x: SharedValue<number>;
  y: SharedValue<number>;
  top: SharedValue<number>;
  height: SharedValue<number>;
  indent: SharedValue<number>;
  /** 0 = in the hand, 1 = landed */
  landed: SharedValue<number>;
  /** lands inside a project: it gets small and goes away */
  small: SharedValue<number>;
  /** the finger does not move it any more */
  free: SharedValue<boolean>;
}

export interface TreeDragApi {
  ui: TreeDragUi | null;
  /** changes at every drop: the list is drawn again from the beginning, already in its new order */
  turn: number;
  engine: TreeDrag;
  card: Card;
}

/** Carrying the sub-projects with a finger (the rules are in treeDrop.ts, the engine in treeDrag.ts). */
export function useTreeDrag(cfg: TreeDragConfig): TreeDragApi {
  const bridge = useScrollBridge();
  const zones = useDropZones();
  const [ui, setUi] = useState<TreeDragUi | null>(null);
  const [turn, setTurn] = useState(0);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const top = useSharedValue(0);
  const height = useSharedValue(0);
  const indent = useSharedValue(0);
  const landed = useSharedValue(0);
  const small = useSharedValue(0);
  const free = useSharedValue(true);
  const [engine] = useState(
    () =>
      new TreeDrag(
        cfg,
        bridge,
        zones,
        {
          show: (t, h) => {
            top.set(t - topHostY());
            height.set(h);
            indent.set(0);
            landed.set(0);
            small.set(0);
            x.set(0);
            y.set(0);
            free.set(false);
          },
          indent: (n) => indent.set(withTiming(n * STEP, SLIDE)),
          land: (dy, inside) => {
            free.set(true);
            y.set(withTiming(dy, LAND));
            x.set(withTiming(0, LAND));
            landed.set(withTiming(1, LAND));
            if (inside) small.set(withTiming(1, LAND));
          },
        },
        (next, again) => {
          setUi(next);
          if (again) setTurn((n) => n + 1);
        },
      ),
  );
  useEffect(() => {
    engine.update(cfg, bridge, zones);
  });
  useLayoutEffect(() => {
    if (turn) engine.settle();
  }, [turn, engine]);
  useEffect(() => () => engine.stop(), [engine]);
  return { ui, turn, engine, card: { x, y, top, height, indent, landed, small, free } };
}

type Finger = PanGestureActiveEvent;
/** What a finger does to the list: the card follows it by itself, the rest is decided in the engine. */
function useCarry(id: string, drag: TreeDragApi) {
  const { engine, card } = drag;
  const { x, y, free } = card;
  const x0 = useSharedValue(0);
  const y0 = useSharedValue(0);
  const hold = (rowY: number, screenY: number) => engine.hold(id, rowY, screenY);
  const move = (dx: number, dy: number, sx: number, sy: number) => engine.move(dx, dy, sx, sy);
  const drop = (ok: boolean) => engine.drop(ok);
  const onActivate = (e: Finger) => {
    'worklet';
    x0.set(e.translationX);
    y0.set(e.translationY);
    scheduleOnRN(hold, e.y - e.translationY, e.absoluteY - e.translationY);
  };
  const onUpdate = (e: Finger) => {
    'worklet';
    const dx = e.translationX - x0.get();
    const dy = e.translationY - y0.get();
    if (!free.get()) {
      x.set(dx);
      y.set(dy);
    }
    scheduleOnRN(move, dx, dy, e.absoluteX, e.absoluteY);
  };
  const onFinalize = (e: { canceled: boolean }) => {
    'worklet';
    scheduleOnRN(drop, !e.canceled);
  };
  return { onActivate, onUpdate, onFinalize };
}

interface GrabProps {
  id: string;
  drag: TreeDragApi;
  children: ReactNode;
}
/** The part of a row one holds to carry it. */
export function TreeGrab({ id, drag, children }: GrabProps) {
  const { onActivate, onUpdate, onFinalize } = useCarry(id, drag);
  const pan = usePanGesture({
    testID: `grab-${id}`,
    activateAfterLongPress: HOLD_MS,
    maxPointers: 1,
    shouldCancelWhenOutside: false,
    onActivate,
    onUpdate,
    onFinalize,
  });
  return <GestureDetector gesture={pan}>{children}</GestureDetector>;
}
/** The three lines of «Drag to reorder»: they carry it at once. */
export function TreeGrip({ id, drag, children }: GrabProps) {
  const { onActivate, onUpdate, onFinalize } = useCarry(id, drag);
  const pan = usePanGesture({
    testID: `grip-${id}`,
    minDistance: 1,
    maxPointers: 1,
    shouldCancelWhenOutside: false,
    onActivate,
    onUpdate,
    onFinalize,
  });
  return <GestureDetector gesture={pan}>{children}</GestureDetector>;
}

/** A row of the list: it slides to make room, and it is not seen while it is in the hand. */
export function TreeRowSlot(p: { id: string; drag: TreeDragApi; children: ReactNode }) {
  const { ui, engine } = p.drag;
  const moving = !!ui?.moving;
  const shift = ui?.shifts.get(p.id) ?? 0;
  const seen = !moving || ui.shifts.has(p.id);
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: moving ? withTiming(shift, SLIDE) : 0 }],
  }));
  return (
    <Animated.View
      testID={`drag-item-${p.id}`}
      ref={(v: HostInstance | null) => engine.attachRow(p.id, v)}
      pointerEvents={ui ? 'none' : 'auto'}
      onLayout={(e: LayoutChangeEvent) =>
        engine.layout(p.id, e.nativeEvent.layout.y, e.nativeEvent.layout.height)
      }
      style={[slide, { opacity: seen ? (ui?.still.has(p.id) ? 0.34 : 1) : 0 }]}
    >
      {p.children}
    </Animated.View>
  );
}

/** The row in the hand, over the whole page. */
export function TreeCard(p: {
  drag: TreeDragApi;
  c: Pj;
  /** where it goes, when it is not a row that lights up */
  caption: string | null;
  children: ReactNode;
}) {
  const { ui, card } = p.drag;
  const { c } = p;
  const { x, y, top, height, indent, landed, small } = card;
  const moving = !!ui?.moving;
  const many = moving ? (ui?.ids.length ?? 1) : 1;
  const base = LEFT + (ui?.startLevel ?? 0) * STEP;
  const box = useAnimatedStyle(() => ({
    top: top.get(),
    height: height.get(),
    left: base + indent.get(),
    opacity: 1 - small.get(),
    transform: [
      { translateY: y.get() },
      { translateX: Math.max(-14, Math.min(14, x.get() * 0.12)) },
      { rotate: `${moving ? -1.2 * (1 - landed.get()) : 0}deg` },
      { scale: 1 - small.get() * 0.7 },
    ],
  }));
  const lift = useAnimatedStyle(() => ({ opacity: 1 - landed.get() }));
  if (!ui) return null;
  return (
    <Animated.View
      testID="sub-card"
      pointerEvents="none"
      style={[{ position: 'absolute', right: RIGHT }, box]}
    >
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }, lift]}>
        {many > 1 ? (
          <View
            style={{
              position: 'absolute',
              left: 5,
              right: 5,
              top: 8,
              bottom: -5,
              borderRadius: 18,
              backgroundColor: mix(c.pop, c.dark ? '#ffffff' : '#000000', 0.88),
            }}
          />
        ) : null}
        <View
          style={{
            flex: 1,
            borderRadius: 18,
            backgroundColor: c.pop,
            boxShadow: '0 14px 34px rgba(0,0,0,.38)',
          }}
        />
      </Animated.View>
      {p.children}
      {p.caption ? (
        <View
          style={{
            position: 'absolute',
            right: 10,
            top: '50%',
            marginTop: -14,
            height: 28,
            justifyContent: 'center',
            paddingHorizontal: 11,
            borderRadius: 14,
            backgroundColor: c.blue,
          }}
        >
          <Text
            testID="sub-card-caption"
            numberOfLines={1}
            style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}
          >
            {`↳ ${p.caption}`}
          </Text>
        </View>
      ) : null}
      {many > 1 ? (
        <Animated.View
          style={[
            {
              position: 'absolute',
              left: -6,
              top: -10,
              minWidth: 28,
              height: 28,
              paddingHorizontal: 6,
              borderRadius: 14,
              borderWidth: 2.5,
              borderColor: c.bg,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.blue,
            },
            lift,
          ]}
        >
          <Text
            testID="sub-card-count"
            maxFontSizeMultiplier={1.1}
            style={{ color: '#fff', fontSize: 13.5, fontWeight: '800' }}
          >
            {many}
          </Text>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}
