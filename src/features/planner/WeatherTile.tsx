import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import type { WxState } from '@/core/account/accountApi';
import { Text } from '@/ui/CappedText';

import type { PlannerTheme } from './plannerTheme';
import { Seg, SheetGlyph, Toggle } from './sheetUi';
import { wxIconName, wxTone } from './weather';

/** Il cielo dietro il tempo che fa: dall'alto al basso. */
const SKY: Record<string, [string, string]> = {
  sun: ['#2F7BE0', '#8CC8F8'],
  heat: ['#E0672F', '#F8BE6A'],
  moon: ['#101B40', '#4A5C9C'],
  rain: ['#3B5375', '#7F9CBC'],
  storm: ['#2B3048', '#6A6F92'],
  snow: ['#5C7FA8', '#B9D2EA'],
  plain: ['#5B7794', '#A5BCD0'],
  off: ['#5A6472', '#8A94A2'],
};
export const TILE_R = 24;

const Cloud = (p: { x: number; y: number; s: number; o?: number }) => (
  <G opacity={p.o ?? 0.95} fill="#FFFFFF">
    <Rect x={p.x} y={p.y + p.s * 0.42} width={p.s * 2} height={p.s * 0.58} rx={p.s * 0.29} />
    <Circle cx={p.x + p.s * 0.82} cy={p.y + p.s * 0.44} r={p.s * 0.44} />
    <Circle cx={p.x + p.s * 1.32} cy={p.y + p.s * 0.54} r={p.s * 0.32} />
  </G>
);

/** Il disegno del tempo, a destra: sole, luna, nuvole, pioggia, neve. */
function Sky({ icon, tone }: { icon: string; tone: string }) {
  const [top, bottom] = SKY[tone] ?? SKY.plain!;
  const cloudy = icon !== 'sole' && icon !== 'caldo' && icon !== 'luna';
  const wet = tone === 'rain' || tone === 'storm';
  return (
    <Svg
      style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
      width="100%"
      height="100%"
      viewBox="0 0 408 132"
      preserveAspectRatio="xMaxYMid slice"
    >
      <Defs>
        <LinearGradient id="wx-sky" x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0" stopColor={top} />
          <Stop offset="1" stopColor={bottom} />
        </LinearGradient>
      </Defs>
      <Rect width="408" height="132" fill="url(#wx-sky)" />
      {tone === 'sun' || tone === 'heat' ? (
        <>
          <Circle cx={328} cy={44} r={42} fill="#FFD65A" opacity={0.22} />
          <Circle cx={328} cy={44} r={28} fill="#FFD54A" />
        </>
      ) : null}
      {tone === 'moon' ? (
        <>
          <Path d="M340 20a28 28 0 1018 44 23 23 0 01-18-44z" fill="#F4EBC8" />
          {[
            [250, 26],
            [280, 60],
            [220, 50],
            [384, 24],
          ].map(([x, y]) => (
            <Circle key={x} cx={x} cy={y} r={1.6} fill="#FFFFFF" opacity={0.8} />
          ))}
        </>
      ) : null}
      {tone === 'off' ? null : <Cloud x={212} y={14} s={18} o={0.55} />}
      {/* quando cade qualcosa la nuvola sale: sotto c'è l'interruttore */}
      <G transform={wet || tone === 'snow' ? 'translate(-6 -27)' : undefined}>
        {cloudy ? <Cloud x={322} y={40} s={32} /> : null}
        {wet
          ? [330, 346, 362, 378].map((x, i) => (
              <Path
                key={x}
                d={`M${x} ${82 + (i % 2) * 5}l-4 11`}
                stroke="#CFE6FF"
                strokeWidth={2.6}
                strokeLinecap="round"
              />
            ))
          : null}
        {icon === 'temporale' ? (
          <Path d="M356 72l-9 15h8l-4 13 13-18h-8l5-10z" fill="#FFD54A" />
        ) : null}
        {tone === 'snow'
          ? [332, 350, 368].map((x, i) => (
              <Ellipse key={x} cx={x} cy={86 + (i % 2) * 8} rx={3} ry={3} fill="#FFFFFF" />
            ))
          : null}
      </G>
    </Svg>
  );
}

/** Il meteo nelle impostazioni: il cielo di adesso. Toccandolo si aprono le previsioni; la pillola sceglie il posto. */
export function WeatherTile(p: {
  pt: PlannerTheme;
  wx: WxState | null;
  today: string;
  busy: boolean;
  onToggle: (on: boolean) => void;
  onOpen: () => void;
  /** automatico (segue la posizione viva) o a mano (resta il posto scelto) */
  onMode?: (auto: boolean) => void;
  /** apre la scelta del luogo («Cambia luogo», solo a mano) */
  onChangePlace?: () => void;
}) {
  const { t } = useTranslation();
  const { pt, wx } = p;
  const [more, setMore] = useState(false);
  const on = wx?.enabled === true;
  const day = on ? wx.giorni[p.today] : undefined;
  const icon = day ? wxIconName(day.icon, day, true, new Date(), day.tmax) : 'sole-nubi';
  const now = on ? (wx.adesso?.temp ?? day?.tmax ?? null) : null;
  const sub = !on
    ? t('planner.wx_spento_sub')
    : [
        wx.place,
        // «Pioggia · 80 % di pioggia» sarebbe dirlo due volte
        day && day.pioggia !== null && day.pioggia >= 30
          ? t('planner.wx_pioggia_pct', { n: Math.round(day.pioggia) })
          : day?.label,
        day && day.tmin !== null && day.tmax !== null ? `${day.tmin}/${day.tmax}°` : '',
      ]
        .filter(Boolean)
        .join(' · ') || t('planner.wx_acceso');
  const white = { color: '#FFFFFF', fontFamily: pt.sans } as const;
  return (
    <View testID="ps-weather" style={{ gap: 10 }}>
      <View
        style={{ minHeight: 132, borderRadius: TILE_R, overflow: 'hidden', padding: 16, gap: 8 }}
      >
        <Sky icon={icon} tone={on ? wxTone(icon) : 'off'} />
        <Pressable
          testID={on && day ? 'ps-weather-open' : undefined}
          accessibilityRole="button"
          accessibilityLabel={`${t('planner.meteo')}, ${now === null ? '' : `${now}°, `}${sub}`}
          disabled={!on || !day}
          onPress={p.onOpen}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        />
        <View pointerEvents="none" style={{ flex: 1 }}>
          <Text
            maxFontSizeMultiplier={1.1}
            style={{
              ...white,
              fontSize: now === null ? 28 : 46,
              lineHeight: now === null ? 40 : 50,
              fontWeight: '700',
              letterSpacing: -2,
            }}
          >
            {now === null ? t('planner.meteo') : `${now}°`}
          </Text>
          <Text
            testID="ps-weather-sub"
            numberOfLines={2}
            style={{ ...white, maxWidth: '72%', fontSize: 13.5, fontWeight: '600' }}
          >
            {sub}
          </Text>
        </View>
        <View
          pointerEvents="box-none"
          style={{
            minHeight: 26,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {on && p.onMode ? (
            <Pressable
              testID="ps-weather-more"
              accessibilityRole="button"
              accessibilityState={{ expanded: more }}
              hitSlop={8}
              onPress={() => setMore(!more)}
              style={{
                height: 28,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                paddingHorizontal: 11,
                borderRadius: 14,
                backgroundColor: 'rgba(0,0,0,.24)',
              }}
            >
              <SheetGlyph name="pin" color="#FFFFFF" size={13} stroke={2} />
              <Text style={{ ...white, fontSize: 12.5, fontWeight: '600' }}>
                {wx.auto ? t('planner.wx_auto') : t('planner.wx_a_mano')}
              </Text>
              <SheetGlyph name="chevron" color="#FFFFFF" size={11} stroke={2.4} />
            </Pressable>
          ) : (
            <View />
          )}
          <Toggle
            pt={pt}
            testID="ps-weather-toggle"
            on={on}
            color="#173E78"
            disabled={p.busy}
            onChange={p.onToggle}
          />
        </View>
      </View>
      {on && more && p.onMode ? (
        <View style={{ gap: 8, paddingBottom: 4 }}>
          <Seg
            pt={pt}
            wide
            value={wx.auto ? 'auto' : 'manual'}
            onChange={(v) => {
              if (!p.busy && wx.auto !== (v === 'auto')) p.onMode?.(v === 'auto');
            }}
            options={[
              { id: 'auto', label: t('planner.wx_auto'), testID: 'ps-weather-mode-auto' },
              { id: 'manual', label: t('planner.wx_a_mano'), testID: 'ps-weather-mode-manual' },
            ]}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text
              testID="ps-weather-mode-sub"
              style={{ flex: 1, color: pt.ink3, fontSize: 12.5, fontFamily: pt.sans }}
            >
              {wx.auto ? t('planner.wx_auto_sub_app') : t('planner.wx_a_mano_sub')}
            </Text>
            {!wx.auto && p.onChangePlace ? (
              <Pressable
                testID="ps-weather-change-place"
                accessibilityRole="button"
                hitSlop={10}
                onPress={p.onChangePlace}
              >
                <Text
                  style={{
                    color: pt.accentInk,
                    fontSize: 14,
                    fontWeight: '600',
                    fontFamily: pt.sans,
                  }}
                >
                  {t('planner.wx_cambia_posto')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}
