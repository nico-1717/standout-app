import { useEffect } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, Line, LinearGradient, Pattern, Rect, Stop } from 'react-native-svg';

import { Text } from '@/ui/CappedText';

import { hm, lum, mix, type DayRow } from '../calModel';
import { useCl } from './look';

const TALL = 22;
const ROUND = 7;

/** The light of a colour, for what goes beyond the plan: of the same family, so it never clashes. */
const light = (color: string, dark: boolean) => mix(color, '#ffffff', dark ? 0.45 : 0.6);

/** The widths of a bar, as parts of the longest one of the day: the plan (or what was done, if not planned) and the rest. */
export function barParts({ plan, done }: DayRow, scale: number): { main: number; more: number } {
  const main = Math.max(0.08, (plan || done) / scale);
  const more = plan && done > plan ? Math.max(0.05, (done - plan) / scale) : 0;
  const all = Math.max(1, main + more);
  return { main: main / all, more: more / all };
}

/**
 * The plan is an empty outline that what was done fills, with a check when it is full; beyond it the bar goes on, shining.
 * What was not planned is striped, without an outline.
 */
export function DayBar({ row, color, scale }: { row: DayRow; color: string; scale: number }) {
  const c = useCl();
  const reduce = useReducedMotion();
  const { main, more } = barParts(row, scale);
  const full = !!row.plan && row.done >= row.plan;
  const part = row.plan ? Math.min(1, row.done / row.plan) : 1;
  const hi = light(color, c.dark);

  const grow = useSharedValue(reduce ? 1 : 0);
  const burst = useSharedValue(reduce ? 1 : 0);
  const shine = useSharedValue(0);
  useEffect(() => {
    if (reduce) {
      grow.value = 1;
      burst.value = 1;
      return;
    }
    const out = { duration: 450, easing: Easing.out(Easing.cubic) };
    grow.value = withTiming(1, out);
    burst.value = withDelay(
      400,
      withTiming(1, { duration: 420, easing: Easing.out(Easing.back(2)) }),
    );
    shine.value = withDelay(
      700,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }),
          withDelay(1600, withTiming(0, { duration: 0 })),
        ),
        -1,
      ),
    );
  }, [reduce, grow, burst, shine]);

  const filled = useAnimatedStyle(() => ({ width: `${part * grow.value * 100}%` }));
  const extra = useAnimatedStyle(() => ({ width: `${more * burst.value * 100}%` }));
  const sweep = useAnimatedStyle(() => ({ left: `${shine.value * 140 - 30}%` }));

  return (
    <View
      testID={`cal-bar-${row.id}`}
      accessible={false}
      style={{ flexDirection: 'row', height: TALL, marginBottom: 6 }}
    >
      <View
        style={{
          width: `${main * 100}%`,
          borderRadius: ROUND,
          borderTopRightRadius: more ? 0 : ROUND,
          borderBottomRightRadius: more ? 0 : ROUND,
          overflow: 'hidden',
          borderWidth: row.plan && !full ? 2 : 0,
          borderColor: color,
        }}
      >
        {row.plan ? (
          <Animated.View
            style={[
              { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: color },
              filled,
            ]}
          />
        ) : (
          <Svg width="100%" height={TALL}>
            <Defs>
              <Pattern
                id="stripes"
                width={8}
                height={8}
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <Rect width={8} height={8} fill={color} />
                <Line
                  x1={1}
                  y1={0}
                  x2={1}
                  y2={8}
                  stroke="#ffffff"
                  strokeOpacity={0.4}
                  strokeWidth={2}
                />
              </Pattern>
            </Defs>
            <Rect width="100%" height={TALL} fill="url(#stripes)" />
          </Svg>
        )}
        {full ? (
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 0,
              bottom: 0,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text
              testID={`cal-bar-ok-${row.id}`}
              maxFontSizeMultiplier={1}
              style={{ color: lum(color) > 0.6 ? '#000' : '#fff', fontSize: 14, fontWeight: '900' }}
            >
              ✓
            </Text>
          </View>
        ) : null}
      </View>
      {more ? (
        <Animated.View
          testID={`cal-bar-more-${row.id}`}
          style={[
            {
              borderTopRightRadius: ROUND,
              borderBottomRightRadius: ROUND,
              backgroundColor: hi,
              shadowColor: hi,
              shadowOpacity: 0.9,
              shadowRadius: 8,
              shadowOffset: { width: 0, height: 0 },
            },
            extra,
          ]}
        >
          <View
            style={{
              flex: 1,
              overflow: 'hidden',
              borderTopRightRadius: ROUND,
              borderBottomRightRadius: ROUND,
            }}
          >
            <Svg width="100%" height={TALL}>
              <Defs>
                <LinearGradient id="more" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={color} />
                  <Stop offset="1" stopColor={hi} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height={TALL} fill="url(#more)" />
            </Svg>
            {reduce ? null : (
              <Animated.View
                style={[
                  {
                    position: 'absolute',
                    top: -4,
                    bottom: -4,
                    width: '30%',
                    backgroundColor: '#ffffff',
                    opacity: 0.55,
                    transform: [{ skewX: '-20deg' }],
                  },
                  sweep,
                ]}
              />
            )}
          </View>
          <Text
            maxFontSizeMultiplier={1}
            style={{ position: 'absolute', right: -6, top: -9, color: hi, fontSize: 13 }}
          >
            ✦
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** The only two words said about a line: that it went beyond the plan, or that it was not in it. */
export function DayTag({ row, color }: { row: DayRow; color: string }) {
  const c = useCl();
  const { t } = useTranslation();
  const over = !!row.plan && row.done > row.plan;
  if (row.plan && !over) return null;
  return (
    <View
      testID={`cal-tag-${row.id}`}
      style={{
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 20,
        backgroundColor: over ? light(color, c.dark) : 'transparent',
        borderWidth: over ? 0 : 1.5,
        borderStyle: 'dashed',
        borderColor: c.t2,
      }}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        style={{ color: over ? '#000' : c.t, fontSize: 12.5, fontWeight: '800' }}
      >
        {over ? `✦ ${t('cal.di_piu', { h: hm(row.done - row.plan) })}` : t('cal.non_previsto')}
      </Text>
    </View>
  );
}
