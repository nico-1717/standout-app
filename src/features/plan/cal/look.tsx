import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { usePj, type Pj } from '@/features/projects/PjLook';
import { Text } from '@/ui/CappedText';

import { FLAG_H, titleLines } from '../calGrid';
import type { FlagTitle } from '../calModel';

/** The colours of the calendar's pages (calendario.css): those of the Projects pages, with a few of its own. */
export interface Cl extends Pj {
  yes: string;
  no: string;
  /** a round button, a pill */
  soft: string;
  /** a round button inside a window */
  key: string;
  /** what asks for something: a date without a project */
  call: string;
}

export function useCl(): Cl {
  const c = usePj();
  return useMemo(
    () => ({
      ...c,
      key: 'rgba(120,120,128,.2)',
      ...(c.dark
        ? {
            t2: '#98989F',
            t3: '#74747B',
            line: 'rgba(255,255,255,.1)',
            yes: '#5FDC7E',
            no: '#FF7A6B',
            soft: '#1E1E22',
            call: '#FFD60A',
          }
        : {
            t2: '#6A6A70',
            t3: '#9A9AA0',
            line: 'rgba(0,0,0,.1)',
            yes: '#1F8A3B',
            no: '#C9302C',
            soft: '#ECECF0',
            call: '#8A6100',
          }),
    }),
    [c],
  );
}

/** The water of the free hours: full = a day changed by hand, pale = one of the usual week. */
export interface Water {
  glass: string;
  full: string;
  fullTop: string;
  pale: string;
  paleTop: string;
  paleText: string;
  moon: string;
}
const DEEP: Water = {
  glass: '#1B1B1F',
  full: '#0F7FA8',
  fullTop: '#63CDFF',
  pale: '#27495C',
  paleTop: '#4A7C94',
  paleText: '#CFE2EC',
  moon: '#FFE08A',
};
const CLEAR: Water = {
  glass: '#EDEDF1',
  full: '#0B7AA3',
  fullTop: '#53C3EF',
  pale: '#C9E3F0',
  paleTop: '#86BFDB',
  paleText: '#24566E',
  moon: '#6E6A9E',
};
export const waterOf = (dark: boolean) => (dark ? DEEP : CLEAR);

/** Red and yellow: a deadline or a very important date, a target or an important one. */
export const RED = '#FF453A';
export const YELLOW = '#E0A800';

/**
 * A date with its title, on a real flag: the pole at the left of its day, never wider than the day. Red = very important, yellow =
 * important, only the edge = it is not of a project yet. More dates on the same day: another one comes out behind it.
 */
/** `on` = what is behind it, if it is not the page. */
export function TitleFlag({ of, w, on }: { of: FlagTitle; w: number; on?: string }) {
  const c = useCl();
  const bg = on ?? c.bg;
  const W = Math.min(w - 2, 104);
  const font = W > 74 ? 11 : 9;
  const more = of.n > 1 ? 3 : 0;
  const end = W - 2 - more;
  const lines = titleLines(of.title, (W - 6 - more) / font);
  const full = of.high ? '#C9302C' : '#966C00';
  const color = of.alone && c.dark ? (of.high ? '#FF7A6B' : '#FFCC33') : full;
  const cloth = (dx: number, dy: number) => {
    const at = (x: number, y: number) => `${(x + dx).toFixed(1)} ${y + dy}`;
    return (
      `M${at(3.5, 4.5)}C${at(end * 0.36, 1)} ${at(end * 0.66, 9)} ${at(end, 4.5)}V${26 + dy}` +
      `C${at(end * 0.66, 30.5)} ${at(end * 0.36, 22.5)} ${at(3.5, 26)}Z`
    );
  };
  return (
    <View testID={of.alone ? 'cal-title-alone' : 'cal-title'} style={{ width: W, height: FLAG_H }}>
      <Svg width={W} height={FLAG_H} style={{ position: 'absolute', overflow: 'visible' }}>
        {more ? (
          <Path d={cloth(3, -3)} fill={color} stroke={bg} strokeWidth={1.6} opacity={0.6} />
        ) : null}
        <Path
          d="M2 4V35"
          stroke={c.dark ? '#fff' : '#3A3A42'}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
        <Path
          d={cloth(0, 0)}
          fill={of.alone ? bg : color}
          stroke={of.alone ? color : bg}
          strokeWidth={1.6}
          strokeDasharray={of.alone ? [3.2, 2.4] : undefined}
        />
      </Svg>
      <View
        style={{
          position: 'absolute',
          left: 4,
          width: end - 3,
          top: 4,
          height: 22.5,
          justifyContent: 'center',
        }}
      >
        {lines.map((l, i) => (
          <Text
            key={i}
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            ellipsizeMode="clip"
            style={{
              color: of.alone ? color : '#fff',
              fontSize: font,
              lineHeight: font + 0.5,
              fontWeight: '800',
              letterSpacing: font * -0.02,
              textAlign: 'center',
            }}
          >
            {l}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** The flag of a date: red = very important, yellow = important. Empty and dashed = it is not of a project yet. */
export function Flag({
  high,
  alone,
  size,
  bg,
}: {
  high: boolean;
  alone?: boolean;
  size: number;
  /** what is under it: a thin ring of this colour keeps it apart from the stroke */
  bg: string;
}) {
  const c = useCl();
  const big = size > 30;
  const full = high ? (big ? '#C9302C' : RED) : big ? '#A87900' : '#C98F00';
  const color = alone ? (high ? RED : c.dark ? '#F7BC14' : '#C98F00') : full;
  const line = big ? 2 : size > 12 ? 1.6 : 1.4;
  const pole = big ? 19 : size - (alone ? 9 : 7);
  return (
    <View
      testID={alone ? 'cal-flag-alone' : 'cal-flag'}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: alone ? (big ? 'transparent' : bg) : color,
        boxShadow: big ? undefined : `0 0 0 2px ${bg}`,
      }}
    >
      {alone ? (
        <Svg width={size} height={size} style={{ position: 'absolute' }}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={(size - line) / 2}
            fill="none"
            stroke={color}
            strokeWidth={line}
            strokeDasharray={big ? [5.5, 4] : size > 12 ? [3.4, 2.6] : [2, 1.6]}
          />
        </Svg>
      ) : null}
      {size > 12 ? (
        <Svg width={pole} height={pole} viewBox="0 0 24 24">
          <Path
            d="M6 21V4.5M6 5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0"
            stroke={alone ? color : '#fff'}
            strokeWidth={big ? 2.4 : 2.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      ) : null}
    </View>
  );
}
