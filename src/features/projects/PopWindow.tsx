import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import type { Anchor } from './FirstPage';
import { usePj } from './PjLook';

const OUT_MS = 130;

/** How long to wait, after a window is closed, before opening another one: on the iPhone two cannot swap at the same moment. */
export const SWAP_MS = 60;

/**
 * A window that opens from a button at the right of the page: under it, or above it when there is more room there. It grows from
 * the button, as on the website. A tap outside closes it.
 *
 * It comes and goes with its own animation (the Modal has none): when it is taken away it is gone at once, and another window can
 * open after `SWAP_MS`.
 */
export function PopWindow({
  from,
  width,
  gap = 6,
  color,
  padding,
  radius,
  onClose,
  testID,
  label,
  children,
}: {
  from: Anchor;
  width: number;
  gap?: number;
  color?: string;
  padding: number | { h: number; top: number; bottom: number };
  radius: number;
  onClose: () => void;
  testID: string;
  label: string;
  /** `room` = how high the window can be; `close` = closes it with its animation */
  children: (room: number, close: () => void) => ReactNode;
}) {
  const c = usePj();
  const { t } = useTranslation();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const below = win.height - (from.y + from.h);
  const down = below > 320 || below > from.y;
  const room = down ? below - gap - 20 - insets.bottom : from.y - gap - 20 - insets.top;
  const W = Math.min(width, win.width - 24);
  const right = Math.max(12, win.width - (from.x + from.w) - 6);
  const grow = useSharedValue(0);
  useEffect(() => {
    grow.set(
      withTiming(1, {
        duration: 200,
        easing: Easing.out(Easing.back(1.1)),
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [grow]);
  const [leaving, setLeaving] = useState(false);
  const close = () => {
    if (leaving) return;
    setLeaving(true);
    grow.set(withTiming(0, { duration: OUT_MS, reduceMotion: ReduceMotion.System }));
    setTimeout(onClose, OUT_MS);
  };
  const veil = useAnimatedStyle(() => ({ opacity: Math.min(1, grow.get()) }));
  const anim = useAnimatedStyle(() => ({
    opacity: Math.min(1, grow.get() * 1.6),
    transform: [{ scale: 0.92 + 0.08 * grow.get() }],
  }));
  const pad = typeof padding === 'number' ? { h: padding, top: padding, bottom: padding } : padding;
  return (
    <Modal visible transparent animationType="none" onRequestClose={close}>
      <View style={{ flex: 1 }}>
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,.5)' }, veil]}
        />
        <Pressable
          testID={`${testID}-out`}
          accessibilityRole="button"
          accessibilityLabel={t('comune.chiudi')}
          style={StyleSheet.absoluteFill}
          onPress={close}
        />
        <Animated.View
          testID={testID}
          accessibilityViewIsModal
          accessibilityLabel={label}
          style={[
            {
              position: 'absolute',
              right,
              width: W,
              maxHeight: room,
              ...(down ? { top: from.y + from.h + gap } : { bottom: win.height - from.y + gap }),
              transformOrigin: down ? 'top right' : 'bottom right',
              paddingHorizontal: pad.h,
              paddingTop: pad.top,
              paddingBottom: pad.bottom,
              borderRadius: radius,
              backgroundColor: color ?? c.pop,
              boxShadow: c.dark
                ? '0 20px 60px rgba(0,0,0,.75), 0 0 0 1px rgba(255,255,255,.07)'
                : '0 20px 60px rgba(0,0,0,.35)',
            },
            anim,
          ]}
        >
          {children(room - pad.top - pad.bottom, close)}
        </Animated.View>
      </View>
    </Modal>
  );
}
