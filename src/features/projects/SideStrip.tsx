import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { dotsShown } from './family';
import type { Project } from './logic';

type DrawHead = (at: number, to: (i: number) => void) => ReactNode;
const Head = ({ at, to, draw }: { at: number; to: (i: number) => void; draw: DrawHead }) =>
  draw(at, to);

/**
 * The projects side by side, one at a time: a swipe goes to the one next to it, the dots say where one is. On the first page
 * they are the big projects; on the page of a project they are its brothers.
 */
export function SideStrip({
  testID,
  dotID,
  items,
  first,
  w,
  follow = false,
  near = false,
  dots = true,
  head,
  onMove,
  onSettle,
  children,
}: {
  testID: string;
  /** each dot is `${dotID}-${its place}` */
  dotID?: string;
  items: Project[];
  /** the one it starts from (`follow`: the strip goes there again whenever it changes) */
  first: string | null;
  w: number;
  follow?: boolean;
  /** only the ones next to the one looked at are drawn */
  near?: boolean;
  dots?: boolean;
  /** what goes above the slides: it knows which one is looked at, and can go to another */
  head?: DrawHead;
  /** it has started to move to another one */
  onMove?: () => void;
  /** it has stopped on one */
  onSettle?: (id: string) => void;
  /** a slide, and how high the one looked at is (0 for the others) */
  children: (r: Project, height: number) => ReactNode;
}) {
  const strip = useRef<ScrollViewInstance>(null);
  const place = items.findIndex((r) => r.uuid === first);
  const [now, setNow] = useState(Math.max(0, place));
  const at = Math.min(now, items.length - 1);
  // where the strip starts: it must not follow `at`, or the strip would jump under the finger
  const [start] = useState(at);
  const offset = useRef(start * w);
  useEffect(() => {
    strip.current?.scrollTo({ x: at * w, animated: false });
    // only when the page gets wider or narrower
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w]);
  // another page has been opened from somewhere else, or the order has changed
  const key = follow ? `${first} ${place}` : '';
  const [seenKey, setSeenKey] = useState(key);
  if (key !== seenKey) {
    setSeenKey(key);
    if (place >= 0) setNow(place);
  }
  useEffect(() => {
    if (follow && place >= 0 && Math.round(offset.current / w) !== place)
      strip.current?.scrollTo({ x: place * w, animated: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // a name on two lines makes its slide higher: the strip takes the height of the one looked at
  const heights = useRef(new Map<string, number>());
  const [seen, setSeen] = useState(0);
  const h = useSharedValue(0);
  const fit = useAnimatedStyle(() => (h.get() > 0 ? { height: h.get() } : {}));
  const measure = (id: string, height: number, isFirst: boolean) => {
    heights.current.set(id, height);
    if (id === items[at]?.uuid) {
      h.set(isFirst || h.get() === 0 ? height : withTiming(height, { duration: 250 }));
      setSeen(height);
    }
  };
  const go = (i: number) => {
    if (i === at) return;
    setNow(i);
    onMove?.();
    const height = heights.current.get(items[i]?.uuid ?? '');
    if (height) {
      h.set(withTiming(height, { duration: 250 }));
      setSeen(height);
    }
  };
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const x = e.nativeEvent.contentOffset.x / w;
    const r = items[Math.round(x)];
    if (r && Math.abs(x - Math.round(x)) < 0.02 && r.uuid !== first) onSettle?.(r.uuid);
  };
  const to = (i: number) => {
    strip.current?.scrollTo({ x: i * w, animated: true });
    go(i);
    if (items[i] && items[i].uuid !== first) onSettle?.(items[i].uuid);
  };
  return (
    <>
      {head ? <Head at={at} to={to} draw={head} /> : null}
      <Animated.View style={[{ overflow: 'hidden' }, fit]}>
        <ScrollView
          ref={strip}
          testID={testID}
          horizontal
          pagingEnabled
          scrollEnabled={items.length > 1}
          keyboardShouldPersistTaps="handled"
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: start * w, y: 0 }}
          scrollEventThrottle={32}
          onScroll={(e) => {
            offset.current = e.nativeEvent.contentOffset.x;
            const i = Math.round(offset.current / w);
            if (i >= 0 && i < items.length) go(i);
          }}
          onScrollEndDrag={onSettle ? settle : undefined}
          onMomentumScrollEnd={onSettle ? settle : undefined}
          contentContainerStyle={{ alignItems: 'flex-start' }}
        >
          {items.map((r, i) =>
            near && Math.abs(i - at) > 1 ? (
              <View key={r.uuid} style={{ width: w }} />
            ) : (
              <View
                key={r.uuid}
                onLayout={(e) =>
                  measure(
                    r.uuid,
                    Math.round(e.nativeEvent.layout.height),
                    !heights.current.has(r.uuid),
                  )
                }
                style={{ width: w }}
              >
                {children(r, i === at ? seen : 0)}
              </View>
            ),
          )}
        </ScrollView>
      </Animated.View>
      {dots && items.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', minHeight: 34 }}>
          {dotsShown(items.length, at).map((i) => (
            <Pressable
              key={items[i]!.uuid}
              testID={`${dotID}-${i}`}
              accessibilityRole="button"
              accessibilityLabel={items[i]!.name}
              accessibilityState={{ selected: i === at }}
              onPress={() => to(i)}
              style={{ minWidth: 15, height: 34, alignItems: 'center', justifyContent: 'center' }}
            >
              <View
                style={{
                  width: i === at ? 22 : 8,
                  height: 8,
                  marginHorizontal: i === at ? 3 : 0,
                  borderRadius: 4,
                  backgroundColor: i === at ? items[i]!.color : 'rgba(120,120,128,.36)',
                }}
              />
            </Pressable>
          ))}
        </View>
      ) : null}
    </>
  );
}
