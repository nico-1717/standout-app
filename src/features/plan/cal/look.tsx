import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { usePj, type Pj } from '@/features/projects/PjLook';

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

/** Red and yellow: a deadline or a very important date, a target or an important one. */
export const RED = '#FF453A';
export const YELLOW = '#E0A800';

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
