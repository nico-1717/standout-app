import { LinearGradient } from 'expo-linear-gradient';
import { memo, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import Svg, { G, Path, Rect } from 'react-native-svg';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { layPens, MOON, nameRoom, scrollFor, type PenSpot, type Tool } from '../calGrid';
import { mix, onPen, penColor, type CalModel } from '../calModel';
import { RED, useCl, type Cl } from './look';

/** the pen in hand comes out a little higher than the others */
const ABOVE = 24;
/** How high the pens' part is: they come out from behind the line at the bottom. */
export const TRAY_H = 226;
const PENS_H = 208;
const BAR_H = 46;
/** how long a pen is drawn: its end never comes out from behind the line at the bottom, even when it is up */
const LONG = 340;

/** A pen as it is drawn, 52 wide: the tip, the cone, the body. */
const PenShape = memo(function PenShape({
  kind,
  color,
  dark,
  back,
}: {
  kind: PenSpot['kind'];
  color: string;
  dark: boolean;
  back: boolean;
}) {
  if (kind === 'eraser')
    return (
      <Svg width={52} height={LONG} viewBox={`0 0 52 ${LONG}`} style={{ flexShrink: 0 }}>
        <Rect x={3} y={17} width={46} height={50} rx={11} fill="#F2A7B5" />
        <Rect x={3} y={46} width={46} height={LONG} rx={3} fill="#E9E9EE" />
      </Svg>
    );
  const body =
    kind === 'date'
      ? '#3A3A42'
      : kind === 'rest'
        ? '#4A4B63'
        : kind === 'me'
          ? '#E9E9EE'
          : penColor(color);
  return (
    <Svg width={52} height={LONG} viewBox={`0 0 52 ${LONG}`} style={{ flexShrink: 0 }}>
      {kind === 'pen' ? (
        <Path d="M17.5 29V14.5L34.5 5v24z" fill={mix(color, '#ffffff', 0.82)} />
      ) : kind === 'date' ? (
        <Path d="M15 31V8c7-5 12 5 22 0v16c-10 5-15-5-22 0" fill={RED} />
      ) : kind === 'rest' ? (
        <G transform="translate(12 2) scale(1.15)">
          <Path d={MOON} fill={dark ? '#FFE9A8' : '#4A4B63'} />
        </G>
      ) : (
        <Path
          d="M26 2l4 10.5L40.5 16.5 30 20.5 26 31l-4-10.5L11.5 16.5 22 12.5z"
          fill={dark ? '#fff' : '#33343B'}
        />
      )}
      <Path d="M14 28h24l6 16H8z" fill="#33343B" />
      <Rect x={2} y={42} width={48} height={LONG} rx={8} fill={body} />
      <Rect x={8} y={42} width={5} height={LONG} fill="#fff" opacity={0.16} />
      {/* the pen of who is above is in the shade */}
      {back ? (
        <Path d="M17.5 29V14.5L34.5 5v24zM14 28h24l6 16v320H2V46z" fill="#000" opacity={0.55} />
      ) : null}
    </Svg>
  );
});

const TOOL_NAME: Record<string, string> = {
  '*eraser': 'cal.gomma',
  '*date': 'cal.data',
  '*rest': 'cal.penna_riposo',
};

const MOVE = { duration: 380, easing: Easing.bezier(0.2, 1.25, 0.35, 1) };

/** One pen. It goes to its place by itself; without a place it goes down and out of sight. */
function Pen({
  spot,
  name,
  label,
  color,
  on,
  low,
  c,
  onPress,
}: {
  /** null = no longer there: it goes away from where it was */
  spot: PenSpot | null;
  name: string;
  label: string;
  color: string;
  on: boolean;
  low: number;
  c: Cl;
  onPress: () => void;
}) {
  const reduce = useReducedMotion();
  // where it was last: a pen that goes away goes down from there
  const [last, setLast] = useState(spot);
  if (spot && spot !== last) setLast(spot);
  const s = spot ?? last;
  const x = spot?.x ?? last?.x ?? 60;
  const y = spot?.y ?? 215;
  const scale = spot ? spot.w / 52 : 0.6;
  const sx = useSharedValue(x);
  const sy = useSharedValue(215);
  const ss = useSharedValue(0.6);
  const seen = useSharedValue(0);
  useEffect(() => {
    const go = (v: number) => (reduce ? v : withTiming(v, MOVE));
    sx.set(go(x));
    sy.set(go(y));
    ss.set(go(scale));
    seen.set(reduce ? (spot ? 1 : 0) : withTiming(spot ? 1 : 0, { duration: 200 }));
  }, [x, y, scale, spot, reduce, sx, sy, ss, seen]);
  const style = useAnimatedStyle(() => ({
    opacity: seen.get(),
    transform: [{ translateX: sx.get() }, { translateY: sy.get() + ABOVE }, { scale: ss.get() }],
  }));
  if (!s) return null;
  const k = s.w / 52;
  const room = nameRoom(s, low);
  const font = s.font / k;
  const line = font * 1.3;
  const top = s.back ? 82 : 52;
  const ink =
    s.back || s.kind === 'date' || s.kind === 'rest'
      ? '#fff'
      : s.kind === 'pen'
        ? onPen(color)
        : '#111111';
  return (
    <Animated.View
      pointerEvents={spot ? 'auto' : 'none'}
      accessibilityElementsHidden={!spot}
      importantForAccessibility={spot ? 'auto' : 'no-hide-descendants'}
      style={[
        {
          position: 'absolute',
          left: 0,
          top: 0,
          width: 52,
          height: 240,
          transformOrigin: [0, 0, 0],
        },
        style,
      ]}
    >
      <Pressable
        testID={`cal-pen-${s.key}`}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ selected: on }}
        onPress={onPress}
        style={{ flex: 1 }}
      >
        <PenShape kind={s.kind} color={color} dark={c.dark} back={s.back} />
        {s.back ? (
          <Svg
            width={24}
            height={24}
            viewBox="0 0 24 24"
            style={{ position: 'absolute', left: 14, top: 50 }}
          >
            <Path
              d="m15 18-6-6 6-6"
              stroke="#fff"
              strokeWidth={3}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
          </Svg>
        ) : null}
        <Text
          maxFontSizeMultiplier={1}
          numberOfLines={1}
          style={{
            position: 'absolute',
            left: 26 - room / 2,
            top: top + room / 2 - line / 2,
            width: room,
            maxWidth: room,
            height: line,
            color: ink,
            fontSize: font,
            lineHeight: line,
            fontWeight: '700',
            letterSpacing: font * -0.01,
            textAlign: 'right',
            transform: [{ rotate: '-90deg' }],
          }}
        >
          {name}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

/**
 * The pens, from the bottom of the screen: the projects at the left (they scroll if they are many), the eraser, the date,
 * the rest and «for me» at the right. Below them, what one can do now.
 */
export function Pens({
  model,
  sel,
  tool,
  width,
  low,
  hint,
  onPick,
  onUndo,
}: {
  model: CalModel;
  sel: string | null;
  tool: Tool;
  width: number;
  /** a low screen: the pens come out less (0…44) */
  low: number;
  hint: string;
  onPick: (key: string) => void;
  /** null = no button (it is on the page) */
  onUndo: (() => void) | null;
}) {
  const c = useCl();
  const { t } = useTranslation();
  const tray = layPens(model, sel, tool, width, low);
  // a pen is made the first time it is needed, then it only moves
  const [known, setKnown] = useState<string[]>([]);
  const fresh = tray.pens.filter((p) => !known.includes(p.key)).map((p) => p.key);
  if (fresh.length) setKnown([...known, ...fresh]);
  const spots = new Map(tray.pens.map((p) => [p.key, p]));

  const row = useRef<ScrollViewInstance>(null);
  const at = useRef(0);
  const shown = useRef<string | null | undefined>(undefined);
  const { seen, full, from, to } = tray;
  useEffect(() => {
    if (shown.current === sel) return;
    const first = shown.current === undefined;
    shown.current = sel;
    const x = scrollFor({ pens: [], tools: [], seen, full, from, to }, at.current, sel);
    if (x !== at.current) row.current?.scrollTo({ x, animated: !first });
    at.current = x;
  }, [sel, seen, full, from, to]);

  const pen = (key: string, spot: PenSpot | null) => {
    const p = model.pens.get(key);
    const name = p ? p.name : key === '*all' ? t('cal.tutti') : t(TOOL_NAME[key] ?? 'cal.per_me');
    if (!p && key[0] !== '*') return null;
    return (
      <Pen
        key={key}
        spot={spot}
        name={name}
        label={spot?.back ? t('cal.torna_a', { n: name }) : name}
        color={p?.color ?? '#8E8E93'}
        on={(key === sel && tool === 'pen') || (key[0] === '*' && tool === key.slice(1))}
        low={low}
        c={c}
        onPress={() => {
          haptic.tap();
          onPick(key);
        }}
      />
    );
  };
  const many = full > seen;
  return (
    <View
      testID="cal-pens"
      pointerEvents="box-none"
      style={{ width, height: TRAY_H - low, alignSelf: 'center' }}
    >
      <LinearGradient
        pointerEvents="none"
        colors={[`${c.bg}00`, c.bg, c.bg]}
        locations={[0, 0.25, 1]}
        style={{ position: 'absolute', left: -40, right: -40, top: 38, bottom: 0 }}
      />
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: -ABOVE,
          // they end behind the line at the bottom
          height: ABOVE + TRAY_H - low - 6 - BAR_H / 2,
          overflow: 'hidden',
        }}
      >
        <View
          pointerEvents="box-none"
          style={{ position: 'absolute', left: 0, top: 0, width: seen, height: ABOVE + PENS_H }}
        >
          <ScrollView
            ref={row}
            horizontal
            pointerEvents={many ? 'auto' : 'box-none'}
            scrollEnabled={many}
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(e) => {
              at.current = e.nativeEvent.contentOffset.x;
            }}
            contentContainerStyle={{ width: full }}
          >
            <View pointerEvents="box-none" style={{ width: full, height: ABOVE + PENS_H }}>
              {[...known, ...fresh].map((k) => pen(k, spots.get(k) ?? null))}
            </View>
          </ScrollView>
          {many ? (
            <LinearGradient
              pointerEvents="none"
              colors={[`${c.bg}00`, c.bg]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ position: 'absolute', right: 0, top: ABOVE + 24, bottom: 0, width: 18 }}
            />
          ) : null}
        </View>
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: seen + 3,
            bottom: 36,
            width: 1,
            height: 70,
            backgroundColor: c.line,
          }}
        />
        {tray.tools.map((p) => pen(p.key, p))}
      </View>
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 6,
          minHeight: BAR_H,
          flexDirection: 'row',
          alignItems: 'center',
          paddingLeft: 20,
          paddingRight: onUndo ? 3 : 20,
          borderRadius: BAR_H / 2,
          backgroundColor: '#15171E',
        }}
      >
        <Text
          testID="cal-hint"
          accessibilityLiveRegion="polite"
          numberOfLines={2}
          style={{ flex: 1, color: '#B4B4BC', fontSize: 12.5, lineHeight: 16, fontWeight: '500' }}
        >
          {hint}
        </Text>
        {onUndo ? (
          <Pressable
            testID="cal-undo-bar"
            accessibilityRole="button"
            accessibilityLabel={t('cal.disfa')}
            onPress={onUndo}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(255,255,255,.12)',
            }}
          >
            <Svg width={19} height={19} viewBox="0 0 24 24">
              <Path
                d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"
                stroke="#fff"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            </Svg>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
