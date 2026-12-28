import { createContext, memo, useContext, useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';

import { Text } from '@/ui/CappedText';

import { hoursText, lum, mix, penColor } from '../calModel';

/** The ink: the bottle is the time one has, the pens are the hours that are left to the projects. */

const Clock = createContext<SharedValue<number> | null>(null);

/** All the waves of a page move together, on one clock. */
export function InkClock({ children }: { children: ReactNode }) {
  const still = useReducedMotion();
  const at = useSharedValue(0);
  useEffect(() => {
    if (still) return undefined;
    at.set(withRepeat(withTiming(1, { duration: 3200, easing: Easing.linear }), -1, false));
    return () => at.set(0);
  }, [at, still]);
  return <Clock.Provider value={at}>{children}</Clock.Provider>;
}

/** The ink in a glass `w` wide: its top is a wave that goes by. */
const Ink = memo(function Ink({
  w,
  h,
  color,
  swell,
}: {
  w: number;
  /** how high the ink is */
  h: number;
  color: string;
  swell: number;
}) {
  const clock = useContext(Clock);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: (clock?.get() ?? 0) * (w / 2) }],
  }));
  let d = `M0 ${swell}`;
  for (let i = 0; i < 6; i++) d += ` q${w / 8} ${i % 2 ? swell : -swell} ${w / 4} 0`;
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: -w / 2, bottom: 0, height: h + swell }, style]}
    >
      <Svg width={w * 1.5} height={h + swell}>
        <Path d={`${d}V${h + swell}H0Z`} fill={color} />
      </Svg>
    </Animated.View>
  );
});

/** Slanted stripes: the ink of what repeats, the same in the pens and in the bar. */
export const Stripes = memo(function Stripes({
  w,
  h,
  color,
}: {
  w: number;
  h: number;
  color: string;
}) {
  let d = '';
  // from the bottom, so that they stay still while a pen is filled
  for (let x = -h; x < w; x += 12.73) d += `M${x.toFixed(1)} ${h}l${h + 3} ${-h - 3}`;
  return (
    <Svg width={w} height={h}>
      <Rect width={w} height={h} fill={penColor(color)} />
      <Path d={d} stroke={mix(color, '#ffffff', 0.82)} strokeWidth={3.6} opacity={0.55} />
    </Svg>
  );
});

export function Bottle({
  minutes,
  cap,
  w,
  h,
  font,
  dark,
  text,
}: {
  minutes: number;
  /** full at so many minutes */
  cap: number;
  w: number;
  h: number;
  /** 0 = without the number */
  font: number;
  dark: boolean;
  text: string;
}) {
  const b = h * 0.24;
  const ih = h - b - 3;
  const y = b + ih * (1 - Math.min(1, minutes / cap));
  const inside = minutes > 0 && y + font * 1.5 < h - 4;
  return (
    <View style={{ width: w, height: h }}>
      <Svg width={w} height={b} style={{ position: 'absolute' }}>
        <Rect x={w * 0.3} y={2} width={w * 0.4} height={h * 0.13} rx={w * 0.05} fill="#4A4B55" />
        <Rect x={w * 0.35} y={h * 0.13} width={w * 0.3} height={h * 0.13} fill="#33343B" />
      </Svg>
      <View
        style={{
          position: 'absolute',
          left: 3,
          top: b,
          width: w - 6,
          height: ih,
          borderRadius: w * 0.18,
          overflow: 'hidden',
          backgroundColor: dark ? '#26262B' : '#ECECF0',
        }}
      >
        {minutes > 0 ? (
          <Ink
            w={w}
            h={Math.max(0, h - 3 - y - 3)}
            color={dark ? '#E9E9EE' : '#3A3A42'}
            swell={Math.max(1.5, w / 18)}
          />
        ) : null}
      </View>
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 3,
          top: b,
          width: w - 6,
          height: ih,
          borderRadius: w * 0.18,
          borderWidth: 1.5,
          borderColor: dark ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.3)',
        }}
      />
      {font ? (
        <Text
          maxFontSizeMultiplier={1}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: inside ? y + font * 0.35 : minutes > 0 ? y - font * 1.35 : h * 0.5,
            color: inside ? (dark ? '#111' : '#fff') : text,
            fontSize: font,
            fontWeight: '800',
            letterSpacing: font * -0.03,
            textAlign: 'center',
          }}
        >
          {hoursText(minutes)}
        </Text>
      ) : null}
    </View>
  );
}

/** A pen of glass: how many hours are left to a project is how much ink there is in it. */
export function FullPen({
  color,
  minutes,
  cap,
  w,
  h,
  font,
  handle,
  live,
  repeats = 0,
  dark,
  text,
}: {
  color: string;
  minutes: number;
  cap: number;
  w: number;
  h: number;
  font: number;
  /** the line one drags */
  handle?: boolean;
  /** a finger is on it */
  live?: boolean;
  /** how much of the ink is for what repeats: it is at the bottom, striped */
  repeats?: number;
  dark: boolean;
  text: string;
}) {
  const k = w / 52;
  const top = 44 * k;
  const ih = h - top;
  const y = top + ih * (1 - Math.min(1, minutes / Math.max(1, cap)));
  const ink = penColor(color);
  const low = minutes > 0 && y + font * 2 < h;
  // when everything repeats the wave stays plain, over the stripes
  const whole = repeats >= minutes;
  const striped =
    minutes > 0 && repeats > 0
      ? Math.max(0, whole ? h - y - 3 - w / 9 : ih * Math.min(1, repeats / Math.max(1, cap)))
      : 0;
  const glass = {
    position: 'absolute',
    left: 3,
    top,
    width: w - 6,
    height: ih,
    borderTopLeftRadius: 11 * k,
    borderTopRightRadius: 11 * k,
    overflow: 'hidden',
  } as const;
  return (
    <View style={{ width: w, height: h, overflow: 'hidden' }}>
      <Svg width={w} height={top + 1} viewBox={`0 0 52 ${(top + 1) / k}`}>
        <Path d="M17.5 29V14.5L34.5 5v24z" fill={mix(color, '#ffffff', 0.82)} />
        <Path d="M14 28h24l6 16H8z" fill="#3A3B43" />
      </Svg>
      <View style={[glass, { backgroundColor: dark ? '#26262B' : '#ECECF0' }]}>
        {minutes > 0 ? <Ink w={w} h={Math.max(0, h - y - 3)} color={ink} swell={w / 12} /> : null}
        {striped ? (
          <View style={{ position: 'absolute', left: 0, bottom: 0 }}>
            <Stripes w={w} h={striped} color={color} />
            {whole ? null : (
              <View
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  top: -0.8,
                  height: 1.6,
                  backgroundColor: dark ? '#26262B' : '#ECECF0',
                }}
              />
            )}
          </View>
        ) : null}
        <View
          style={{
            position: 'absolute',
            left: 8 * k - 3,
            top: 0,
            bottom: 0,
            width: 5 * k,
            backgroundColor: 'rgba(255,255,255,.12)',
          }}
        />
      </View>
      <View
        pointerEvents="none"
        style={[
          glass,
          {
            borderWidth: live ? 2.2 : 1.5,
            borderBottomWidth: 0,
            borderColor: live ? text : dark ? 'rgba(255,255,255,.2)' : 'rgba(0,0,0,.18)',
          },
        ]}
      />
      <Text
        maxFontSizeMultiplier={1}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: low ? y + 11 : Math.min(y, h) - font * 1.75,
          color: low ? (lum(ink) > 0.62 ? '#1C1908' : '#fff') : text,
          fontSize: font,
          fontWeight: '800',
          letterSpacing: font * -0.03,
          textAlign: 'center',
          // over the stripes the number needs a little of the plain ink around it
          ...(low && striped
            ? {
                textShadowColor: ink,
                textShadowRadius: 5,
                textShadowOffset: { width: 0, height: 0 },
              }
            : null),
        }}
      >
        {hoursText(minutes)}
      </Text>
      {handle ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: w / 2 - 12.5,
            top: Math.min(y, h - 4) - 5,
            width: 25,
            height: 4.5,
            borderRadius: 3,
            backgroundColor: text,
          }}
        />
      ) : null}
    </View>
  );
}
