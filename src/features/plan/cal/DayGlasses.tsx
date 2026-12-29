import { memo, useId, useMemo } from 'react';
import { View } from 'react-native';
import Svg, { ClipPath, Defs, G, Path } from 'react-native-svg';

import { Text } from '@/ui/CappedText';

import { MOON, type Quad } from '../calGrid';
import { mix, shortHours, wordColor, type CalModel, type DayTime } from '../calModel';
import { dayGlasses, glassRests, stripes, type DayGlass, type GlassLayer } from '../dayGlass';
import type { Cl } from './look';

/** «3h10», with the letters smaller. */
function Hours({ of, c }: { of: GlassLayer; c: Cl }) {
  // today: what is still to do, and a tick when there is nothing
  const minutes = of.left ?? of.minutes;
  const [, big, rest] = minutes
    ? /^(\d+)(\D\d*)$/.exec(shortHours(Math.max(5, Math.round(minutes / 5) * 5)))!
    : [null, '✓', ''];
  return (
    <Text
      maxFontSizeMultiplier={1}
      numberOfLines={1}
      style={{
        position: 'absolute',
        left: of.x - 32,
        top: of.y - 8,
        width: 64,
        textAlign: 'center',
        color: !of.id ? c.link : of.pale && !c.dark ? wordColor(of.color, false) : '#ffffff',
        fontSize: of.size,
        lineHeight: 16,
        fontWeight: '800',
        letterSpacing: of.size * -0.03,
        ...(of.striped && !(of.pale && !c.dark)
          ? {
              textShadowColor: 'rgba(0,0,0,.6)',
              textShadowRadius: 2.5,
              textShadowOffset: { width: 0, height: 0 },
            }
          : null),
      }}
    >
      {big}
      <Text style={{ fontSize: of.size * 0.8 }}>{rest}</Text>
    </Text>
  );
}

const DayHours = memo(function DayHours({ of, c }: { of: DayGlass; c: Cl }) {
  return (
    <View testID={`cal-hour-${of.day}`}>
      {of.layers.map((l, i) => (l.size ? <Hours key={i} of={l} c={c} /> : null))}
    </View>
  );
});

/** The time of every day, in the colours of who takes it. */
export function DayGlasses({
  model,
  quads,
  time,
  rest,
  width,
  height,
  c,
}: {
  model: CalModel;
  quads: Quad[];
  time: ReadonlyMap<number, DayTime>;
  rest: ReadonlySet<number>;
  width: number;
  height: number;
  c: Cl;
}) {
  const cut = useId();
  const glasses = useMemo(() => dayGlasses(model, quads, time), [model, quads, time]);
  const rests = useMemo(() => glassRests(quads, rest), [quads, rest]);
  /** what repeats: all the layers of a project are cut out of its stripes at once */
  const striped = useMemo(() => {
    const all = new Map<string, GlassLayer[]>();
    for (const g of glasses)
      for (const l of g.layers) if (l.striped) all.set(l.id!, [...(all.get(l.id!) ?? []), l]);
    return [...all.values()].map((l) => ({
      color: l[0]!.color,
      d: l.map((x) => x.d).join(''),
      lines: stripes(l, quads[0]!.w, 30),
    }));
  }, [glasses, quads]);
  const box = c.dark ? ['#141418', '#5D5D66'] : ['#F6F6F8', '#B4B4BE'];
  return (
    <>
      <Svg
        width={width}
        height={height}
        style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible' }}
      >
        <Defs>
          {striped.map((s, i) => (
            <ClipPath key={i} id={`${cut}s${i}`}>
              <Path d={s.d} />
            </ClipPath>
          ))}
          {rests.length ? (
            <ClipPath id={`${cut}r`}>
              <Path d={rests.map((r) => r.d).join('')} />
            </ClipPath>
          ) : null}
        </Defs>
        {glasses.length ? (
          <Path
            d={glasses.map((g) => g.box).join('')}
            fill={box[0]}
            stroke={box[1]}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
        ) : null}
        {glasses.flatMap((g) =>
          g.layers.map((l, i) => {
            if (!l.id) return null;
            const color = l.striped ? mix(l.color, '#000000', 0.7) : l.color;
            return (
              <Path
                key={`${g.day}-${i}`}
                d={l.d}
                fill={color}
                stroke={color}
                strokeWidth={l.thick}
                strokeLinejoin="round"
              />
            );
          }),
        )}
        {striped.map((s, i) => (
          <G key={i} clipPath={`url(#${cut}s${i})`}>
            <Path d={s.lines} stroke={mix(s.color, '#ffffff', 0.9)} strokeWidth={3} fill="none" />
          </G>
        ))}
        {/* the pale parts: what is still to do today, and what was not planned */}
        {glasses.flatMap((g) =>
          g.layers.map((l, i) =>
            l.veil ? (
              <Path
                key={`${g.day}-${i}`}
                d={l.veil.d}
                fill={l.veil.extra && g.day < model.today ? c.bg : box[0]}
                stroke={l.veil.extra && g.day < model.today ? c.bg : box[0]}
                strokeWidth={1.6}
                strokeLinejoin="round"
                opacity={l.veil.extra ? 0.48 : c.dark ? 0.64 : 0.7}
              />
            ) : null,
          ),
        )}
        <Path
          d={glasses.flatMap((g) => g.layers.map((l) => l.line)).join('')}
          stroke={c.dark ? '#ffffff' : c.t}
          strokeWidth={1.6}
        />
        {rests.length ? (
          <>
            <Path
              d={rests.map((r) => r.d).join('')}
              fill={c.dark ? '#232327' : '#ECECF1'}
              stroke={c.dark ? '#3A3A40' : '#D6D6DD'}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
            <G clipPath={`url(#${cut}r)`}>
              <Path
                d={rests.map((r) => r.lines).join('')}
                stroke={c.dark ? '#55555C' : '#C6C6CF'}
                strokeWidth={2.4}
                fill="none"
              />
            </G>
            {rests.map((r, i) => (
              <G
                key={i}
                transform={`translate(${r.moon.x.toFixed(1)} ${r.moon.y.toFixed(1)}) scale(.79)`}
              >
                <Path d={MOON} stroke={c.bg} strokeWidth={4} strokeLinejoin="round" fill="none" />
                <Path d={MOON} fill={c.dark ? '#FFE9A8' : '#4A4B63'} />
              </G>
            ))}
          </>
        ) : null}
      </Svg>
      {glasses.map((g) => (
        <DayHours key={g.day} of={g} c={c} />
      ))}
    </>
  );
}
