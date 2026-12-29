import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { Text } from '@/ui/CappedText';
import { Switch } from '@/ui/Switch';

import { dow, hm, type CalModel } from '../calModel';
import {
  balance,
  done,
  followOf,
  hasFollow,
  verdict,
  type FollowDay,
  type FollowSpan,
} from '../follow';
import { useCal } from './api';
import { useCl, type Cl } from './look';
import { Segment } from './parts';

/** how high the graph is, and the room for the hours at its right */
const HIGH = 150;
const SIDE = 26;
const round = (m: number) => hm(Math.round(m / 5) * 5);

const inks = (c: Cl) =>
  c.dark
    ? { more: '#37C463', less: '#FF9A2E', extra: '#B9DE2A', stem: '#2B2B31', grid: '#29292E' }
    : { more: '#1F9A45', less: '#E07B00', extra: '#7E9E00', stem: '#E2E2E8', grid: '#EBEBF0' };

/**
 * Each day a line: the dash is the plan, the dot what was done, green if it was all done, orange if it was less; between the two there is
 * how far it was. `extra` = over the dot there is also the time that was not planned. (grafico in foglioPanoramica() on the website)
 */
function Graph({ days, w, extra, c }: { days: FollowDay[]; w: number; extra: boolean; c: Cl }) {
  const ink = inks(c);
  const wide = w - SIDE;
  const col = wide / days.length;
  const most = Math.max(120, ...days.map((d) => Math.max(d.asked, d.did + (extra ? d.other : 0))));
  const step = most > 480 ? 180 : most > 240 ? 120 : 60;
  const y = (m: number) => HIGH - (m / most) * (HIGH - 10);
  const thin = days.length > 7;
  const line = thin ? 2.6 : 5;
  const dash = thin ? col * 0.38 : 13;
  const dot = thin ? 3.7 : 8;
  const marks: number[] = [];
  for (let m = step; m <= most; m += step) marks.push(m);
  return (
    <View style={{ height: HIGH + 8 }}>
      <Svg width={w} height={HIGH + 8}>
        {marks.map((m) => (
          <Path key={m} d={`M0 ${y(m)}H${wide}`} stroke={ink.grid} strokeWidth={1} />
        ))}
        <Path d={`M0 ${HIGH}H${wide}`} stroke={c.line} strokeWidth={1} />
        <Path
          d={days
            .map((d, i) =>
              d.asked < 1 ? '' : `M${(i + 0.5) * col} ${HIGH}V${y(Math.min(d.asked, d.did))}`,
            )
            .join('')}
          stroke={ink.stem}
          strokeWidth={line}
        />
        {days.map((d, i) => {
          const x = (i + 0.5) * col;
          const color = done(d) ? ink.more : ink.less;
          const other = extra && d.other >= 5 ? d.other : 0;
          const base = d.asked < 1 ? 0 : d.did;
          return [
            other ? (
              <Path
                key={`o${d.day}`}
                d={`M${x} ${y(base)}V${y(base + other)}`}
                stroke={ink.extra}
                strokeWidth={line}
                strokeLinecap="round"
              />
            ) : null,
            d.asked < 1 ? null : (
              <Path
                key={`f${d.day}`}
                d={`M${x} ${y(d.asked)}V${y(d.did)}`}
                stroke={color}
                strokeWidth={line}
                opacity={0.55}
              />
            ),
            d.asked < 1 ? null : (
              <Path
                key={`p${d.day}`}
                d={`M${x - dash} ${y(d.asked)}h${dash * 2}`}
                stroke={c.t}
                strokeWidth={thin ? 2 : 3}
                strokeLinecap="round"
              />
            ),
            d.asked < 1 ? null : (
              <Circle
                key={`d${d.day}`}
                cx={x}
                cy={y(d.did)}
                r={dot}
                fill={color}
                stroke={c.sheet}
                strokeWidth={thin ? 1.2 : 2.5}
              />
            ),
          ];
        })}
      </Svg>
      {marks.map((m) =>
        marks.length > 3 && (m / step) % 2 ? null : (
          <Text
            key={m}
            maxFontSizeMultiplier={1}
            style={{
              position: 'absolute',
              right: 0,
              top: y(m) - 8,
              color: c.t3,
              fontSize: 11.5,
              lineHeight: 16,
              fontWeight: '600',
            }}
          >
            {`${m / 60}h`}
          </Text>
        ),
      )}
    </View>
  );
}

/** Where one is, from «too careful» to «too much». */
function Balance({ at, w, c }: { at: number; w: number; c: Cl }) {
  const { t } = useTranslation();
  return (
    <View style={{ marginTop: 16 }}>
      <Svg width={w} height={22}>
        <Defs>
          <LinearGradient id="followed" x1="0" x2="1" y1="0" y2="0">
            <Stop offset="0" stopColor="#4A7FD0" />
            <Stop offset="0.42" stopColor="#30A14E" />
            <Stop offset="0.58" stopColor="#30A14E" />
            <Stop offset="0.82" stopColor="#D98A1C" />
            <Stop offset="1" stopColor="#D2453C" />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={7} width={w} height={8} rx={4} fill="url(#followed)" />
        <Circle
          cx={Math.max(11, Math.min(w - 11, at * w))}
          cy={11}
          r={8.5}
          fill={c.dark ? '#ffffff' : c.t}
          stroke={c.sheet}
          strokeWidth={5}
        />
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 5 }}>
        {['poco', 'giusto', 'troppo'].map((k) => (
          <Text key={k} style={{ color: c.t2, fontSize: 12.5, fontWeight: '600' }}>
            {t(`cal.segui_${k}`)}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** «Standout», «Standout and Netflix», «Standout and 2 more». */
const namesOf = (
  model: CalModel,
  l: { id: string }[],
  t: (k: string, v?: Record<string, unknown>) => string,
) => {
  const [a, b] = l.map((x) => model.pen(x.id).name);
  return l.length < 2
    ? (a ?? '')
    : l.length === 2
      ? t('cal.pan_e', { a, b })
      : t('cal.segui_altri', { x: a, n: l.length - 1 });
};

/** How the plan is followed: last week, last month, usually. (seguiPiano() on the website) */
export function FollowPlan({ w }: { w: number }) {
  const { model, words } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const [span, setSpan] = useState<FollowSpan>('7');
  /** the time that was not planned stays out of the graph */
  const [only, setOnly] = useState(true);
  const any = useMemo(() => hasFollow(model), [model]);
  const f = useMemo(() => followOf(model, span), [model, span]);
  const ink = inks(c);
  const n = (x: number) => (x === 1 ? t('cal.un_g') : t('cal.n_g', { n: x }));
  const said = { color: c.t2, fontSize: 14.5, lineHeight: 20, fontWeight: '500' } as const;
  const under = f.planned - f.full;
  const nameOf = (d: FollowDay) => (span === '90' ? words.weekday(d.day, true) : words.date(d.day));
  const label = (d: FollowDay) =>
    span === '90' ? words.weekday(d.day) : words.weekday(dow(d.day));
  return (
    <View
      testID="cal-follow"
      style={{ marginTop: 14, paddingTop: 18, borderTopWidth: 1, borderTopColor: c.line }}
    >
      <Text
        accessibilityRole="header"
        style={{ color: c.t, fontSize: 20, fontWeight: '800', letterSpacing: -0.8 }}
      >
        {t('cal.segui_t')}
      </Text>
      {!any ? (
        <Text style={{ ...said, marginTop: 6 }}>{t('cal.segui_vuoto')}</Text>
      ) : (
        <>
          <Segment
            testID="cal-follow"
            value={span}
            items={(['7', '30', '90'] as const).map((id) => ({ id, label: t(`cal.segui_${id}`) }))}
            onChange={setSpan}
          />
          {!f.planned ? (
            <Text style={{ ...said, marginTop: 16 }}>{t('cal.segui_niente')}</Text>
          ) : (
            <>
              <Text
                testID="cal-follow-said"
                style={{
                  marginTop: 16,
                  color: c.t,
                  fontSize: 22,
                  lineHeight: 27,
                  fontWeight: '800',
                  letterSpacing: -0.9,
                }}
              >
                {t(span === '90' ? 'cal.segui_pc_s' : 'cal.segui_pc', {
                  n: Math.round(f.ratio * 100),
                })}
              </Text>
              <Text testID="cal-follow-days" style={{ ...said, marginTop: 3 }}>
                {!under
                  ? t('cal.segui_tutti')
                  : !f.full
                    ? t('cal.segui_nessuno')
                    : t('cal.segui_gg', { a: n(f.full), b: under })}
              </Text>
            </>
          )}
          {f.planned || (f.other && !only) ? (
            <View
              accessible
              accessibilityLabel={f.days
                .filter((d) => d.asked >= 1)
                .map((d) =>
                  t('cal.segui_giorno', { x: nameOf(d), a: round(d.asked), b: round(d.did) }),
                )
                .join('. ')}
              style={{ marginTop: 14 }}
            >
              <Graph days={f.days} w={w} extra={!only} c={c} />
              <View style={{ flexDirection: 'row', width: w - SIDE, height: 18 }}>
                {f.days.map((d, i) =>
                  span === '30' ? (
                    i % 7 === 1 ? (
                      <Text
                        key={d.day}
                        maxFontSizeMultiplier={1}
                        numberOfLines={1}
                        style={{
                          position: 'absolute',
                          left: ((i + 0.5) * (w - SIDE)) / f.days.length - 30,
                          width: 60,
                          textAlign: 'center',
                          color: c.t2,
                          fontSize: 12,
                          fontWeight: '600',
                        }}
                      >
                        {words.write(d.day, { day: 'numeric', month: 'short' }).replace('.', '')}
                      </Text>
                    ) : null
                  ) : (
                    <Text
                      key={d.day}
                      maxFontSizeMultiplier={1}
                      numberOfLines={1}
                      style={{
                        flex: 1,
                        textAlign: 'center',
                        color: c.t2,
                        fontSize: 12.5,
                        fontWeight: '600',
                      }}
                    >
                      {label(d)}
                    </Text>
                  ),
                )}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 9 }}>
                {[
                  [c.t, 'previsto'] as const,
                  [ink.more, 'piu'] as const,
                  [ink.less, 'meno'] as const,
                  ...(only ? [] : [[ink.extra, 'fuori'] as const]),
                ].map(([color, k]) => (
                  <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View
                      style={{
                        width: 11,
                        height: k === 'previsto' ? 3 : 11,
                        borderRadius: 6,
                        backgroundColor: color,
                      }}
                    />
                    <Text style={{ color: c.t2, fontSize: 13, fontWeight: '600' }}>
                      {t(`cal.segui_${k}`)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          {f.planned ? (
            <>
              <Balance at={balance(f.ratio)} w={w} c={c} />
              <Text testID="cal-follow-verdict" style={{ ...said, marginTop: 10 }}>
                <Text style={{ color: c.t, fontWeight: '700' }}>
                  {t(`cal.segui_v${verdict(f.ratio)}`)}
                </Text>{' '}
                {t('cal.segui_media', { a: round(f.asked), b: round(f.did) })}
              </Text>
            </>
          ) : null}
          {f.other >= 5 ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 18 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.t, fontSize: 15.5, fontWeight: '700' }}>
                  {t('cal.segui_solo')}
                </Text>
                <Text
                  testID="cal-follow-out"
                  style={{ marginTop: 2, color: c.t2, fontSize: 13, fontWeight: '500' }}
                >
                  {t(only ? 'cal.segui_fuori_no' : 'cal.segui_fuori_si', {
                    x: namesOf(model, f.others, t),
                    h: round(f.other),
                  })}
                </Text>
              </View>
              <Switch
                testID="cal-follow-only"
                accessibilityLabel={t('cal.segui_solo')}
                value={only}
                onValueChange={setOnly}
              />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}
