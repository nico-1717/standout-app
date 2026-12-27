import { useMemo, useState, type ReactNode, type Ref } from 'react';
import {
  Animated,
  Pressable,
  View,
  type ScrollViewInstance,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/core/theme/ThemeProvider';

import { Text } from './CappedText';

/** The «thin lines» look of the website's pomodoro history and project selector: text and hairlines, no boxes. */

const rgbOf = (hex: string): [number, number, number] | null => {
  const m = /^#([0-9a-f]{6})$/i.exec(
    /^#[0-9a-f]{3}$/i.test(hex) ? `#${[...hex.slice(1)].map((x) => x + x).join('')}` : hex,
  );
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** color-mix(in srgb, a pct%, b). A colour that is not #RRGGBB comes back as it is. */
export function blend(a: string, b: string, pct: number): string {
  const x = rgbOf(a);
  const y = rgbOf(b);
  if (!x || !y) return a;
  const k = pct / 100;
  return `#${x
    .map((v, i) =>
      Math.round(v * k + y[i]! * (1 - k))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
}

export interface Thin {
  dark: boolean;
  /** the page */
  bg: string;
  /** a sheet on top of the page */
  sheet: string;
  /** the full grey of round buttons and pills */
  full: string;
  t: string;
  t2: string;
  t3: string;
  line: string;
  blue: string;
  red: string;
  green: string;
  orange: string;
}

export function useThin(): Thin {
  const th = useTheme();
  return useMemo(
    () => ({
      dark: th.scheme === 'dark',
      bg: th.surface,
      sheet: blend(th.surface, th.text, 95),
      full: blend(th.surface, th.text, 86),
      t: th.text,
      t2: blend(th.text, th.surface, 80),
      t3: blend(th.text, th.surface, 60),
      line: th.hairline,
      blue: th.blue,
      red: th.red,
      green: th.green,
      orange: '#FF9F0A',
    }),
    [th],
  );
}

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  close: 'M18 6 6 18M6 6l12 12',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  down: 'm6 9 6 6 6-6',
  up: 'm6 15 6-6 6 6',
  search: 'm21 21-4.3-4.3M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Z',
  filter: 'M4 6h16M7 12h10M10 18h4',
  check: 'm5 12 5 5 9-10',
  calendar: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  play: 'M8 5.5v13l10.5-6.5z',
  star: 'm12 3 2.7 5.8 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3.1 1.2-6.2L3 9.6l6.3-.8z',
} as const;
export type ThinIcon = keyof typeof PATHS;

export function Ic({
  name,
  color,
  size = 18,
  width,
  fill,
}: {
  name: ThinIcon;
  color: string;
  size?: number;
  width?: number;
  fill?: boolean;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d={PATHS[name]}
        stroke={color}
        strokeWidth={width ?? (name === 'dots' ? 3.4 : 2.2)}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={fill ? color : 'none'}
      />
    </Svg>
  );
}

export function Dot({ color, size = 9 }: { color: string; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        flexShrink: 0,
      }}
    />
  );
}

/** A button that is only its text (and maybe an icon before it). */
export function TextBtn({
  testID,
  label,
  onPress,
  tone = 'plain',
  icon,
  disabled,
  selected,
  size = 16,
  style,
  textStyle,
}: {
  testID?: string;
  label: string;
  onPress: () => void;
  tone?: 'plain' | 'blue' | 'red';
  icon?: ThinIcon;
  disabled?: boolean;
  selected?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  const c = useThin();
  const color = tone === 'blue' ? c.blue : tone === 'red' ? c.red : c.t2;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          opacity: disabled ? 0.32 : pressed ? 0.5 : 1,
        },
        style,
      ]}
    >
      {icon ? <Ic name={icon} color={color} size={size + 1} width={2.6} /> : null}
      <Text
        numberOfLines={2}
        style={[
          { flexShrink: 1, color, fontSize: size, fontWeight: tone === 'blue' ? '700' : '600' },
          textStyle,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** A bare icon to tap, 44 high. */
export function IconBtn({
  testID,
  icon,
  label,
  onPress,
  color,
  size,
  disabled,
  style,
  children,
}: {
  testID?: string;
  icon: ThinIcon;
  label: string;
  onPress: () => void;
  color?: string;
  size?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const c = useThin();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minWidth: 40,
          minHeight: 44,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 5,
          opacity: disabled ? 0.32 : pressed ? 0.5 : 1,
        },
        style,
      ]}
    >
      <Ic name={icon} color={color ?? c.t2} size={size} />
      {children}
    </Pressable>
  );
}

/** A vertical scroll whose thin bar is always there when there is more to see (iPhone hides its own). */
export function BarScroll({
  children,
  maxHeight,
  scrollRef,
  inset = 0,
  testID,
}: {
  children: ReactNode;
  maxHeight?: number;
  scrollRef?: Ref<ScrollViewInstance>;
  /** how far the bar goes into the margin on the right */
  inset?: number;
  testID?: string;
}) {
  const c = useThin();
  const [y] = useState(() => new Animated.Value(0));
  const [box, setBox] = useState(0);
  const [all, setAll] = useState(0);
  const more = box > 0 && all > box + 2;
  const thumb = more ? Math.max(28, (box * box) / all) : 0;
  return (
    <View style={maxHeight ? { maxHeight } : { flex: 1 }}>
      <Animated.ScrollView
        ref={scrollRef as never}
        testID={testID}
        nestedScrollEnabled
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onLayout={(e) => setBox(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => setAll(h)}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
          useNativeDriver: true,
        })}
        contentContainerStyle={{ paddingBottom: 20 }}
      >
        {children}
      </Animated.ScrollView>
      {more ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            right: -inset,
            top: 0,
            width: 4,
            height: thumb,
            borderRadius: 2,
            backgroundColor: blend(c.t, c.bg, 32),
            transform: [
              {
                translateY: y.interpolate({
                  inputRange: [0, all - box],
                  outputRange: [0, box - thumb],
                  extrapolate: 'clamp',
                }),
              },
            ],
          }}
        />
      ) : null}
    </View>
  );
}
