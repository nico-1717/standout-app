import { Pressable, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

import { Text } from '@/ui/CappedText';

import { strokePath } from '../calGrid';
import { hoursText, mix, strokeColor, wordColor, type Pen } from '../calModel';
import { useCal } from './api';
import { useCl, type Cl } from './look';
import { Foot, Head, Link, Nothing } from './parts';

const HIGH = 46;

/** The red stripes of the hours one misses. */
function stripes(from: number, to: number): string {
  let d = '';
  for (let x = from - 20; x < to; x += 8) d += `M${x.toFixed(1)} 42L${(x + 18).toFixed(1)} 4`;
  return d;
}

/** One project as a stroke: full where it has got, a white mark where it should be today. */
function Bar({ pen, w, c, seed }: { pen: Pen; w: number; c: Cl; seed: number }) {
  const all = Math.max(pen.hours, pen.done);
  const at = Math.min(1, pen.done / all) * w;
  const should = pen.should === null ? null : Math.min(1, pen.should / all) * w;
  const key = `clip-${pen.id}`;
  return (
    <Svg width={w} height={HIGH} style={{ marginTop: 1, marginLeft: -2 }}>
      <Defs>
        <ClipPath id={key}>
          <Path d={strokePath(w, 34, seed, { x: 0, y: 6 })} />
        </ClipPath>
        <ClipPath id={`${key}-late`}>
          <Rect x={at} y={0} width={Math.max(1, (should ?? at) - at)} height={HIGH} />
        </ClipPath>
      </Defs>
      <G clipPath={`url(#${key})`}>
        <Rect width={w} height={HIGH} fill={mix(pen.color, c.bg, 0.34)} />
        <Rect width={at} height={HIGH} fill={strokeColor(pen.color)} />
        {should !== null && at > should ? (
          <Rect
            x={should}
            width={at - should}
            height={HIGH}
            fill={mix(pen.color, '#ffffff', 0.7)}
          />
        ) : null}
        {should !== null && should > at ? (
          <G clipPath={`url(#${key}-late)`}>
            <Path d={stripes(at, should)} stroke="#FF7A6B" strokeWidth={3} />
          </G>
        ) : null}
      </G>
      {should !== null ? (
        <Rect
          x={Math.min(w - 4, Math.max(1, should - 1.5))}
          y={0}
          width={3}
          height={HIGH}
          rx={1.5}
          fill={c.t}
        />
      ) : null}
    </Svg>
  );
}

/** Every project with its hours: how far it has got, where it should be, and if it all fits in the time. */
export function OverviewWindow() {
  const { model, words, back, open, show } = useCal();
  const c = useCl();
  const { t } = useTranslation();
  const W = Math.min(620, useWindowDimensions().width) - 40;
  const { root } = model;
  const list = [...(root ? [root] : []), ...model.children(root)].filter(
    (id) => model.pens.has(id) && model.pen(id).hours,
  );
  const most = Math.max(1, ...list.map((id) => Math.max(model.pen(id).hours, model.pen(id).done)));
  const spare = model.spare();
  return (
    <View testID="cal-overview">
      <Head
        title={t('cal.panoramica')}
        sub={list.length ? t('cal.pan_sub') : ''}
        button={t('cal.fatto')}
        onButton={back}
      />
      {list.length ? (
        <View style={{ marginTop: 8 }}>
          {list.map((id, i) => {
            const p = model.pen(id);
            const diff = p.should === null ? 0 : p.done - p.should;
            const [word, ink] =
              p.should === null
                ? ['', c.t]
                : Math.abs(diff) < 30
                  ? [t('cal.in_orario'), c.t]
                  : diff > 0
                    ? [t('cal.avanti', { h: hoursText(diff) }), c.yes]
                    : [t('cal.indietro_h', { h: hoursText(-diff) }), c.no];
            return (
              <Pressable
                key={id}
                testID={`cal-overview-${id}`}
                accessibilityRole="button"
                onPress={() => show(id)}
                style={{ paddingVertical: 9 }}
              >
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'baseline',
                    justifyContent: 'space-between',
                    gap: 10,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      flexShrink: 1,
                      color: wordColor(p.color, c.dark),
                      fontSize: 19,
                      fontWeight: '800',
                      letterSpacing: -0.66,
                    }}
                  >
                    {p.name}
                  </Text>
                  <Text style={{ color: ink, fontSize: 15, fontWeight: '700' }}>{word}</Text>
                </View>
                <Bar
                  pen={p}
                  w={Math.max(96, W * Math.sqrt(Math.max(p.hours, p.done) / most))}
                  c={c}
                  seed={i + 1}
                />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                  <Text style={{ flexShrink: 1, color: c.t2, fontSize: 13.5, lineHeight: 19 }}>
                    <Text style={{ color: c.t, fontWeight: '700' }}>
                      {t('cal.h_mancano', { h: hoursText(model.left(id)) })}
                    </Text>{' '}
                    {p.end === null
                      ? t('cal.senza_data')
                      : t(p.exam ? 'cal.esame_il' : 'cal.entro', { d: words.date(p.end) })}
                  </Text>
                  <Text style={{ color: c.t2, fontSize: 13.5, lineHeight: 19 }}>
                    {t('cal.x_di_y', { a: hoursText(p.done), b: hoursText(p.hours) })}
                  </Text>
                </View>
                {p.short >= 30 ? (
                  <Text style={{ color: c.no, fontSize: 13.5, lineHeight: 19 }}>
                    {t('cal.ore_corto', { h: hoursText(p.short) })}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Nothing>{t('cal.pan_vuota')}</Nothing>
      )}
      <Foot
        color={spare < 0 ? c.no : c.yes}
        title={
          spare < 0
            ? t('cal.troppe', { h: hoursText(-spare) })
            : t('cal.avanzano', { h: hoursText(spare) })
        }
        sub={t('cal.studierai', {
          a: hoursText(model.allTime()),
          b: hoursText(model.used() + model.repeated()),
        })}
      >
        <Link
          testID="cal-overview-ink"
          label={t('cal.tuo_ink')}
          onPress={() => open({ kind: 'ink', of: null })}
        />
      </Foot>
    </View>
  );
}
