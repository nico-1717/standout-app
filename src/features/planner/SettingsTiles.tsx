import type { ReactNode } from 'react';
import { Pressable, View, type DimensionValue } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import type { PlannerTheme } from './plannerTheme';
import type { RoutineCard } from './routineFacts';
import { StepBar } from './RoutineParts';
import type { Zoom } from './settings';
import { Toggle } from './sheetUi';
import { TILE_R } from './WeatherTile';

/** Una tessera: ogni cosa ha il suo disegno, il nome in basso e una riga che dice com'è adesso. */
export function Tile(p: {
  testID: string;
  color: string;
  name: string;
  note: string;
  width?: DimensionValue;
  height?: number;
  onPress?: () => void;
  /** un interruttore nell'angolo, al posto di aprire qualcosa */
  corner?: ReactNode;
  children?: ReactNode;
  pt: PlannerTheme;
}) {
  const { pt } = p;
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole={p.onPress ? 'button' : undefined}
      accessibilityLabel={`${p.name}, ${p.note}`}
      accessible={!!p.onPress}
      disabled={!p.onPress}
      onPress={p.onPress}
      style={({ pressed }) => ({
        flex: p.width ? undefined : 1,
        width: p.width,
        minHeight: p.height ?? 124,
        justifyContent: 'flex-end',
        overflow: 'hidden',
        borderRadius: TILE_R,
        backgroundColor: p.color,
        paddingHorizontal: 15,
        paddingBottom: 12,
        paddingTop: 66,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {p.children}
      <Text
        numberOfLines={1}
        style={{
          color: '#FFFFFF',
          fontSize: 17,
          fontWeight: '700',
          letterSpacing: -0.5,
          fontFamily: pt.sans,
        }}
      >
        {p.name}
      </Text>
      <Text
        testID={`${p.testID}-note`}
        numberOfLines={1}
        style={{
          marginTop: 1,
          color: 'rgba(255,255,255,.8)',
          fontSize: 12.5,
          fontWeight: '500',
          fontFamily: pt.sans,
        }}
      >
        {p.note}
      </Text>
      {p.corner ? (
        <View style={{ position: 'absolute', right: 13, top: 14 }}>{p.corner}</View>
      ) : null}
    </Pressable>
  );
}

const abs = (left: number, top: number) => ({ position: 'absolute', left, top }) as const;

/** Il foglietto di un calendario, con il giorno di oggi. */
export const GoogleArt = (p: { pt: PlannerTheme; day: number; state: string; on: boolean }) => (
  <>
    <View
      style={{
        ...abs(15, 14),
        width: 50,
        height: 50,
        borderRadius: 12,
        overflow: 'hidden',
        backgroundColor: '#FFFFFF',
        alignItems: 'center',
      }}
    >
      <View style={{ alignSelf: 'stretch', height: 14, backgroundColor: '#0B57D0' }} />
      <Text
        allowFontScaling={false}
        style={{ color: '#0B57D0', fontSize: 21, lineHeight: 34, fontWeight: '700' }}
      >
        {p.day}
      </Text>
    </View>
    {p.state ? (
      <View
        style={{
          position: 'absolute',
          right: 12,
          top: 14,
          height: 26,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 5,
          paddingHorizontal: 10,
          borderRadius: 13,
          backgroundColor: 'rgba(255,255,255,.18)',
        }}
      >
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: p.on ? '#6BF09A' : '#FFD7A0',
          }}
        />
        <Text
          testID="ps-google-tile-state"
          maxFontSizeMultiplier={1.1}
          style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700', fontFamily: p.pt.sans }}
        >
          {p.state}
        </Text>
      </View>
    ) : null}
  </>
);

/** I tondi delle persone, uno sopra l'altro. */
export const FacesArt = (p: { edge: string; people: { letter: string; color: string }[] }) => (
  <View style={{ ...abs(15, 15), flexDirection: 'row' }}>
    {p.people.slice(0, 4).map((x, i) => (
      <View
        key={i}
        style={{
          width: 40,
          height: 40,
          marginLeft: i ? -11 : 0,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: x.color,
          boxShadow: `0 0 0 3px ${p.edge}`,
        }}
      >
        <Text
          allowFontScaling={false}
          style={{ color: mix(x.color, '#000000', 0.24), fontSize: 17, fontWeight: '700' }}
        >
          {x.letter}
        </Text>
      </View>
    ))}
  </View>
);

const PIN = 'M0-14a11 11 0 0111 11c0 7-11 17-11 17s-11-10-11-17a11 11 0 0111-11z';
/** Un pezzo di mappa con due segnaposto. */
export const MapArt = () => (
  <Svg
    style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
    width="100%"
    height="100%"
    viewBox="0 0 199 124"
    preserveAspectRatio="xMidYMid slice"
  >
    <Defs>
      <LinearGradient id="map-dark" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#17382B" stopOpacity="0" />
        <Stop offset="1" stopColor="#17382B" />
      </LinearGradient>
    </Defs>
    <Rect x={14} y={12} width={40} height={26} rx={3} fill="#356B54" />
    <Rect x={96} y={74} width={46} height={30} rx={3} fill="#356B54" />
    <Rect
      x={150}
      y={14}
      width={30}
      height={30}
      rx={3}
      fill="#3E8FBF"
      transform="rotate(20 165 29)"
    />
    <Path d="M-10 84L210 44" stroke="#8FC7A8" strokeWidth={9} />
    <Path d="M98-10L58 134" stroke="#8FC7A8" strokeWidth={8} />
    <Path d="M112-10L172 134" stroke="#5E9A7C" strokeWidth={6} />
    <Rect y={56} width={199} height={68} fill="url(#map-dark)" />
    {[
      [75, 34, '#F7B267'],
      [132, 54, '#6DB6F2'],
    ].map(([x, y, c]) => (
      <Path
        key={String(c)}
        d={PIN}
        transform={`translate(${x} ${y})`}
        fill={String(c)}
        stroke="#FFFFFF"
        strokeWidth={2}
      />
    ))}
    <Circle cx={75} cy={31} r={4} fill="#FFFFFF" />
    <Circle cx={132} cy={51} r={4} fill="#FFFFFF" />
  </Svg>
);

const DOTS = [
  [31, 31, 17],
  [66, 20, 12],
  [104, 40, 20],
  [62, 52, 14],
  [143, 23, 13],
  [138, 52, 10],
] as const;
/** Le categorie più usate, ognuna un cerchio del suo colore. */
export const DotsArt = (p: { colors: string[] }) => (
  <Svg style={abs(0, 0)} width={170} height={70}>
    {DOTS.slice(0, p.colors.length).map(([x, y, r], i) => (
      <Circle key={i} cx={x} cy={y} r={r} fill={p.colors[i]} />
    ))}
  </Svg>
);

/** Le prime tre routine, ognuna la sua striscia. */
export function RoutinesTile(p: { pt: PlannerTheme; cards: RoutineCard[]; onPress: () => void }) {
  const { t } = useTranslation();
  const first = p.cards.filter((c) => c.steps.length).slice(0, 3);
  // le strisce stanno sempre su un fondo scuro, anche con l'aspetto chiaro
  const dark: PlannerTheme = { ...p.pt, dark: true, card: '#1C1C1E', ink: '#FFFFFF' };
  return (
    <Pressable
      testID="ps-routines"
      accessibilityRole="button"
      onPress={p.onPress}
      style={({ pressed }) => ({
        gap: 14,
        padding: 15,
        borderRadius: TILE_R,
        backgroundColor: '#6A5320',
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
        <Text
          style={{
            color: '#FFFFFF',
            fontSize: 17,
            fontWeight: '700',
            letterSpacing: -0.5,
            fontFamily: p.pt.sans,
          }}
        >
          {t('planner.routine_t')}
        </Text>
        <Text
          testID="ps-routines-note"
          numberOfLines={1}
          style={{
            flex: 1,
            textAlign: 'right',
            color: '#EBD9A6',
            fontSize: 12.5,
            fontWeight: '500',
            fontFamily: p.pt.sans,
          }}
        >
          {p.cards.length
            ? p.cards.map((c) => c.routine.name).join(', ')
            : t('planner.nuova_routine')}
        </Text>
      </View>
      {first.length ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {first.map((c) => (
            <StepBar
              key={c.routine.uuid}
              pt={dark}
              color={c.routine.color}
              steps={c.steps}
              height={28}
              style={{ flex: 1 }}
            />
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

/** Una frase della settimana con il suo interruttore: si legge quella vera. */
export function PhraseTile(p: {
  pt: PlannerTheme;
  testID: string;
  color: string;
  name: string;
  phrase: string;
  mark: 'quote' | 'heart';
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  const ink = 'rgba(255,255,255,.92)';
  return (
    <View
      style={{
        flex: 1,
        minHeight: 138,
        justifyContent: 'space-between',
        gap: 10,
        padding: 15,
        borderRadius: TILE_R,
        backgroundColor: p.color,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Svg width={30} height={26} viewBox="0 0 30 26">
          <Path
            d={
              p.mark === 'quote'
                ? 'M0 14C0 6 4 1 12 0l1 4c-4 1-6 3-6 6h6v14H0zM16 14c0-8 4-13 12-14l1 4c-4 1-6 3-6 6h6v14H16z'
                : 'M15 25C6 18.500 1 14 1 8a6.800 6.800 0 0112.500-3.600L15 6.500l1.500-2.100A6.800 6.800 0 0129 8c0 6-5 10.500-14 17z'
            }
            fill="rgba(255,255,255,.5)"
          />
        </Svg>
        <Toggle
          pt={p.pt}
          testID={p.testID}
          label={p.name}
          on={p.on}
          color="rgba(0,0,0,.42)"
          onChange={p.onChange}
        />
      </View>
      <View>
        <Text
          numberOfLines={3}
          style={{
            color: ink,
            opacity: p.on ? 1 : 0.55,
            fontSize: 12.5,
            lineHeight: 16.5,
            fontStyle: 'italic',
            fontFamily: p.pt.sans,
          }}
        >
          {p.phrase}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            marginTop: 6,
            color: '#FFFFFF',
            fontSize: 16,
            fontWeight: '700',
            letterSpacing: -0.4,
            fontFamily: p.pt.sans,
          }}
        >
          {p.name}
        </Text>
      </View>
    </View>
  );
}

/** Quante righe ci stanno in un'ora, disegnate: [quante, quanto distanti]. */
const LINES: Record<Zoom, [number, number]> = {
  h3: [2, 13],
  h1: [3, 8.5],
  m30: [4, 5.5],
  m15: [6, 3],
  m5: [8, 1.6],
  agenda: [0, 0],
};
const HOURS: Zoom[] = ['h3', 'h1', 'm30', 'm15', 'm5', 'agenda'];

/** Ogni quanto c'è una riga nella giornata: si sceglie dal disegno. L'ultima è l'elenco, senza ore. */
export function HoursPicker(p: { pt: PlannerTheme; value: Zoom; onChange: (z: Zoom) => void }) {
  const { t } = useTranslation();
  const { pt } = p;
  const label: Record<Zoom, string> = {
    h3: '3 h',
    h1: '1 h',
    m30: '30 min',
    m15: '15 min',
    m5: '5 min',
    agenda: t('planner.ore_elenco'),
  };
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        gap: 3,
        padding: 4,
        borderRadius: 20,
        backgroundColor: pt.fill,
      }}
    >
      {HOURS.map((z) => {
        const on = z === p.value;
        const [n, gap] = LINES[z];
        const line = { width: 26, height: 1.5, backgroundColor: pt.ink, opacity: 0.8 } as const;
        return (
          <Pressable
            key={z}
            testID={`ps-zoom-${z}`}
            accessibilityRole="radio"
            accessibilityLabel={label[z]}
            accessibilityState={{ selected: on }}
            onPress={() => p.onChange(z)}
            style={{
              flex: 1,
              height: 60,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 10,
              paddingBottom: 8,
              backgroundColor: on ? pt.fillOn : 'transparent',
            }}
          >
            <View style={{ height: 22, justifyContent: 'center', gap: n ? gap : 3 }}>
              {n
                ? Array.from({ length: n }, (_, i) => <View key={i} style={line} />)
                : [0, 1, 2].map((i) => (
                    <View
                      key={i}
                      style={{
                        width: 26,
                        height: 5,
                        borderRadius: 2,
                        backgroundColor: pt.ink,
                        opacity: 0.6,
                      }}
                    />
                  ))}
            </View>
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.05}
              style={{
                color: on ? pt.ink : pt.ink2,
                fontSize: 11.5,
                fontWeight: on ? '700' : '500',
                fontFamily: pt.sans,
              }}
            >
              {label[z]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** La campanella degli avvisi. */
export const BellArt = () => (
  <Svg width={34} height={36} viewBox="0 0 34 36">
    <Path
      d="M17 1.500a2.500 2.500 0 012.500 2.700C25 5.500 28 10 28 15.500c0 8 3 10.500 4.500 12.500H1.500C3 26 6 23.500 6 15.500 6 10 9 5.500 14.500 4.200A2.500 2.500 0 0117 1.500z"
      fill="#FFD54A"
    />
    <Path d="M12.500 31a4.500 4.500 0 009 0z" fill="#F7B267" />
  </Svg>
);
