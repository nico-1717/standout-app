import { useMemo, useState } from 'react';
import { Pressable, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Text } from '@/ui/CappedText';

import { fitName, mix, nameColor, tint, wave, type WaveLine } from './look';

/**
 * The look of the Projects pages: no boxes, big names in their colour, the waves.
 * The same values as the website's prima.css and progetto.css.
 */
export interface Pj {
  dark: boolean;
  bg: string;
  t: string;
  t2: string;
  t3: string;
  line: string;
  link: string;
  /** the box of the note, the cards of the grid */
  box: string;
  /** a window that opens from a button */
  pop: string;
  /** a sheet from the bottom */
  sheet: string;
  /** a full button */
  btn: string;
  /** the thin line between two rows */
  row: string;
  star: string;
  red: string;
  blue: string;
  green: string;
}

export function usePj(): Pj {
  const th = useTheme();
  return useMemo(() => {
    const dark = th.scheme === 'dark';
    return {
      dark,
      bg: th.bg,
      t: th.text,
      blue: th.blue,
      green: th.green,
      ...(dark
        ? {
            t2: '#C7C7CC',
            t3: '#A1A1A8',
            line: 'rgba(255,255,255,.13)',
            link: '#64B0FF',
            box: '#131315',
            pop: '#1E1E22',
            sheet: '#18181A',
            btn: '#2C2C31',
            row: 'rgba(255,255,255,.11)',
            star: '#E8C15A',
            red: '#FF6961',
          }
        : {
            t2: '#6A6A70',
            t3: '#8A8A90',
            line: 'rgba(0,0,0,.12)',
            link: '#0063CC',
            box: '#FFFFFF',
            pop: '#FFFFFF',
            sheet: '#FFFFFF',
            btn: '#E5E5EB',
            row: 'rgba(0,0,0,.1)',
            star: '#E0A81C',
            red: th.red,
          }),
    };
  }, [th]);
}

/* ---------------- the icons ---------------- */

const PATHS = {
  star: 'M12 3.4l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z',
  plus: 'M12 5v14M5 12h14',
  ok: 'M5 12.5l4.6 4.6L19 7.4',
  down: 'm6 9 6 6 6-6',
  right: 'm9 6 6 6-6 6',
  left: 'm15 18-6-6 6-6',
  tasks:
    'M4 6.5l1.6 1.6L8.5 5M4 12.5l1.6 1.6 2.9-3.1M4 18.5l1.6 1.6 2.9-3.1M12 7h8M12 13h8M12 19h8',
  note: 'M15 3.5H6A2.5 2.5 0 0 0 3.5 6v12A2.5 2.5 0 0 0 6 20.5h8.5l6-6V6A2.5 2.5 0 0 0 18 3.5zM14.5 20.5V17a2.5 2.5 0 0 1 2.5-2.5h3.5',
  page: 'M5 4h14v16H5zM9 9h6M9 13h6',
  cards: 'M8 8h12v12H8zM16 8V4H4v12h4',
  move: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 13h6.5M13 10.5l2.5 2.5-2.5 2.5',
  repeat:
    'M17 2.5 20.5 6 17 9.5M3.5 11.5V10a4 4 0 0 1 4-4h13M7 21.5 3.5 18 7 14.5M20.5 12.5V14a4 4 0 0 1-4 4h-13',
  order: 'M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01',
  trash:
    'M3.5 6h17M8.5 6V4.5A1.5 1.5 0 0 1 10 3h4a1.5 1.5 0 0 1 1.5 1.5V6M18.5 6l-.9 13a2 2 0 0 1-2 1.9H8.4a2 2 0 0 1-2-1.9L5.5 6M10 10.5v6M14 10.5v6',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  flag: 'M5 21V4h13l-3 4 3 4H5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  close: 'M6 6l12 12M18 6 6 18',
  dots: 'M5 12h.01M12 12h.01M19 12h.01',
  open: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
  minus: 'M5 12h14',
  timer: 'M12 6a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 9.5v4l2.4 1.6M9.5 2.8h5',
  paste:
    'M8 5H6a1.5 1.5 0 0 0-1.5 1.5v12.5A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5V6.5A1.5 1.5 0 0 0 18 5h-2M9 3h6v4H9zM9 12h6M9 16h4',
  photo:
    'M4.5 8H8l1.5-2.5h5L16 8h3.5A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-8A1.5 1.5 0 0 1 4.5 8zM12 9.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z',
} as const;
export type LookIcon = keyof typeof PATHS | 'calendar' | 'target';

export function PjGlyph({
  name,
  color,
  size = 20,
  width = 2,
  fill,
}: {
  name: LookIcon;
  color: string;
  size?: number;
  width?: number;
  fill?: boolean;
}) {
  const line = {
    stroke: color,
    strokeWidth: width,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: fill ? color : 'none',
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      {name === 'calendar' ? (
        <>
          <Rect x={3.5} y={5} width={17} height={15.5} rx={3.5} {...line} />
          <Path d="M3.5 10h17M8 3v4M16 3v4" {...line} />
        </>
      ) : name === 'target' ? (
        <>
          <Circle cx={12} cy={12} r={8.5} {...line} />
          <Circle cx={12} cy={12} r={4.5} {...line} />
          <Path d="M12 12h.01" {...line} />
        </>
      ) : (
        <Path d={PATHS[name]} {...line} />
      )}
    </Svg>
  );
}

/** The wheel of all the colours: six slices of a circle. */
export function Rainbow({ size = 26 }: { size?: number }) {
  const slices = ['#FF453A', '#FFD60A', '#30D158', '#64D2FF', '#0A84FF', '#BF5AF2'];
  const at = (i: number) => {
    const a = ((i * 60 - 90) * Math.PI) / 180;
    return `${(13 + 13 * Math.cos(a)).toFixed(2)} ${(13 + 13 * Math.sin(a)).toFixed(2)}`;
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 26 26">
      {slices.map((x, i) => (
        <Path key={x} d={`M13 13L${at(i)}A13 13 0 0 1 ${at(i + 1)}Z`} fill={x} />
      ))}
    </Svg>
  );
}

/** The round button that starts the Pomodoro, in the colour of the project. */
export function PlayRound({
  testID,
  color,
  size,
  label,
  onPress,
  style,
}: {
  testID: string;
  color: string;
  size: number;
  label: string;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const icon = size >= 56 ? 22 : size >= 46 ? 19 : size >= 38 ? 14 : 13;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={size < 44 ? 7 : 0}
      onPress={onPress}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: tint(color).full,
          transform: [{ scale: pressed ? 0.92 : 1 }],
        },
        style,
      ]}
    >
      <Svg width={icon} height={icon} viewBox="0 0 24 24">
        <Path d="M7 4.5v15l12.5-7.5z" fill="#FFFFFF" />
      </Svg>
    </Pressable>
  );
}

/* ---------------- the wave ---------------- */

/** A wave, lit up to `at` (0…1), how far the project has got. */
export function WaveView({
  line,
  w,
  h,
  below,
  at,
  color,
  stroke,
}: {
  line: WaveLine;
  w: number;
  h: number;
  below: number;
  at: number;
  color: string;
  stroke: number;
}) {
  const { dark } = usePj();
  const d = useMemo(() => wave(line, w, h, below, at), [line, w, h, below, at]);
  const full = tint(color).full;
  if (w <= 0) return null;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, top: 0, width: w, height: h }}
    >
      <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
        <Path d={d.area} fill={color} opacity={dark ? 0.2 : 0.22} />
        <Path
          d={d.line}
          fill="none"
          stroke={color}
          strokeOpacity={0.6}
          strokeWidth={stroke}
          strokeLinecap="round"
        />
      </Svg>
      {at > 0 ? (
        <View
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            width: w * at,
            height: h,
            overflow: 'hidden',
          }}
        >
          <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
            <Path d={d.area} fill={full} />
            <Path
              d={d.line}
              fill="none"
              stroke={dark ? mix(color, '#ffffff', 0.85) : full}
              strokeWidth={stroke + 0.4}
            />
          </Svg>
        </View>
      ) : null}
    </View>
  );
}

/** Where the point of a wave is: how far across, never cut by the edges. */
export const pointX = (w: number, at: number, edge: number) =>
  Math.max(edge, Math.min(w - edge, w * at));

/** The white point ringed with the colour. */
export function PointDot({ color, size, ring }: { color: string; size: number; ring: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: '#FFFFFF',
        borderWidth: ring,
        borderColor: color,
      }}
    />
  );
}

/* ---------------- a big name ---------------- */

/**
 * A name as big as its room: 54, smaller until it fits on one line, 34 on two lines when it is very long. The real width
 * is measured on a hidden copy; until then it is guessed from the letters. The letters of the iPhone get a little wider as they get
 * smaller, so some room is left, and if it is not enough the phone makes the name smaller: it never ends with dots.
 */
export function BigName({
  name,
  color,
  room,
  lines = 2,
  dim,
  testID,
}: {
  name: string;
  color: string;
  room: number;
  /** how many lines a very long name can take; 0 = all it needs */
  lines?: number;
  dim?: boolean;
  testID?: string;
}) {
  const [seen, setSeen] = useState<{ name: string; w: number } | null>(null);
  const at54 = seen?.name === name ? seen.w : name.length * 26;
  const { size, long } = fitName(at54, room * 0.96);
  const base: TextStyle = { fontWeight: '800', color };
  return (
    <View>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', left: 0, top: 0, width: 6000, flexDirection: 'row' }}
      >
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          onLayout={(e) => {
            const w = Math.ceil(e.nativeEvent.layout.width);
            setSeen((cur) =>
              cur && cur.name === name && Math.abs(cur.w - w) < 2 ? cur : { name, w },
            );
          }}
          style={[base, { fontSize: 54, letterSpacing: -3.24, opacity: 0 }]}
        >
          {name}
        </Text>
      </View>
      <Text
        testID={testID}
        maxFontSizeMultiplier={1}
        numberOfLines={long ? lines : 1}
        adjustsFontSizeToFit={!long}
        minimumFontScale={0.6}
        style={[
          base,
          {
            fontSize: size,
            lineHeight: Math.round(size * (long ? 1.08 : 1.12)),
            letterSpacing: size * (long ? -0.05 : -0.06),
            paddingRight: 4,
            opacity: dim ? 0.55 : 1,
          },
        ]}
      >
        {name}
      </Text>
    </View>
  );
}

/** The colour of a project's name on this page. */
export const useNameColor = (color: string) => nameColor(color, usePj().dark);
