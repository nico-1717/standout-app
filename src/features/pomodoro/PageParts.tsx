import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { blend, Ic } from '@/ui/thin';

import { BREAK_COLOR, short, type Tints } from './pageLogic';

/** The pieces of the Pomodoro page: white on the colour of the project, in any theme. */
export const VEIL = 'rgba(255,255,255,.18)';
export const nums: TextStyle = { fontVariant: ['tabular-nums'] };

const TOP = {
  tasks: 'M4 7l2.2 2.2L10 5.5M4 17l2.2 2.2L10 15.5M13 7.5h7M13 17.5h7',
  bell: 'M6 9.5a6 6 0 0 1 12 0c0 5.5 2 6.5 2 7H4c0-.5 2-1.5 2-7M10 20a2.2 2.2 0 0 0 4 0',
  history: 'M12 7.6V12l3 1.9M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z',
  cerchio: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  clessidra:
    'M6 2h12M6 22h12M6 2v3.3c0 .6.24 1.2.66 1.6L12 12l5.34-5.1c.42-.4.66-1 .66-1.6V2M18 22v-3.3c0-.6-.24-1.2-.66-1.6L12 12l-5.34 5.1c-.42.4-.66 1-.66 1.6V22',
  tempo:
    'M4 9.5 6.5 7.5V17M12 10.2v.01M12 14.8v.01M16 9.3c.3-1.2 1.2-1.8 2.2-1.8 1.3 0 2.2.9 2.2 2.1 0 2.2-4.4 4-4.4 7.4h4.6',
} as const;

export function TopIcon({
  icon,
  label,
  onPress,
  testID,
  expanded,
}: {
  icon: keyof typeof TOP;
  label: string;
  onPress: () => void;
  testID: string;
  expanded?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 40,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <Svg width={21} height={21} viewBox="0 0 24 24" fill="none">
        <Path
          d={TOP[icon]}
          stroke="#fff"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Pressable>
  );
}

const CIRC = 2 * Math.PI * 100;
/** The ring with the time inside. `dim` = paused. */
export function Ring({
  size,
  fraction,
  time,
  sub,
  soft,
  dim,
}: {
  size: number;
  fraction: number;
  time: string;
  sub: string;
  soft: string;
  dim?: boolean;
}) {
  // never a NaN to the native drawing: a number that is not valid would close the app
  const f = Number.isFinite(fraction) ? Math.max(0, Math.min(1, fraction)) : 0;
  return (
    <View
      testID="pomodoro-ring"
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={size} height={size} viewBox="0 0 214 214" style={{ position: 'absolute' }}>
        <Circle
          cx={107}
          cy={107}
          r={100}
          fill="none"
          stroke="rgba(255,255,255,.22)"
          strokeWidth={5.2}
        />
        {f > 0 ? (
          <G rotation={-90} origin="107, 107">
            <Circle
              cx={107}
              cy={107}
              r={100}
              fill="none"
              stroke={dim ? 'rgba(255,255,255,.5)' : '#fff'}
              strokeWidth={5.2}
              strokeLinecap="round"
              strokeDasharray={`${CIRC} ${CIRC}`}
              strokeDashoffset={CIRC * (1 - f)}
            />
          </G>
        ) : null}
      </Svg>
      <Text
        testID="pomodoro-clock"
        maxFontSizeMultiplier={1}
        style={[
          {
            color: '#fff',
            fontSize: size * (time.length > 6 ? 0.185 : 0.23),
            fontWeight: '700',
            letterSpacing: -size * 0.009,
            // the iPhone cuts the last digit by as much as the letters are closer
            paddingRight: size * 0.009,
          },
          nums,
        ]}
      >
        {time}
      </Text>
      {sub ? (
        <Text
          testID="pomodoro-sub"
          maxFontSizeMultiplier={1.2}
          style={[{ color: soft, fontSize: 14.5, fontWeight: '600' }, nums]}
        >
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

/** The time as big as the page. While it runs, a thin line under it. */
export function BigTime({
  width,
  max = 118,
  time,
  sub,
  soft,
  fraction,
  onPress,
}: {
  width: number;
  max?: number;
  time: string;
  sub: string;
  soft: string;
  fraction?: number;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const n = time.length;
  const size = Math.min(max, width * (n > 7 ? 0.18 : n > 6 ? 0.2 : n > 5 ? 0.23 : 0.27));
  return (
    <View style={{ alignItems: 'center' }}>
      <Pressable
        testID="pomodoro-dial"
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityHint={onPress ? t('pomodoro.durata') : undefined}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.97 : 1 }] })}
      >
        <Text
          testID="pomodoro-clock"
          maxFontSizeMultiplier={1}
          style={[
            {
              color: '#fff',
              fontSize: size,
              lineHeight: size * 1.1,
              fontWeight: '700',
              letterSpacing: -size * 0.05,
              paddingRight: size * 0.05,
            },
            nums,
          ]}
        >
          {time}
        </Text>
      </Pressable>
      {fraction === undefined ? null : (
        <View
          style={{
            width: Math.min(300, width * 0.66),
            height: 4,
            marginTop: 18,
            marginBottom: 12,
            borderRadius: 2,
            backgroundColor: 'rgba(255,255,255,.24)',
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: `${Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0)) * 100}%`,
              height: 4,
              borderRadius: 2,
              backgroundColor: '#fff',
            }}
          />
        </View>
      )}
      <Text
        testID="pomodoro-sub"
        maxFontSizeMultiplier={1.2}
        style={[{ minHeight: 19, color: soft, fontSize: 14.5, fontWeight: '600' }, nums]}
      >
        {sub}
      </Text>
    </View>
  );
}

/** Pause, go on, stop: round, only the symbol (the word is for the screen reader). */
export function Round({
  kind,
  label,
  onPress,
  testID,
  full,
  ink,
}: {
  kind: 'play' | 'pause' | 'stop';
  label: string;
  onPress: () => void;
  testID: string;
  /** white, for the thing to do now */
  full?: boolean;
  ink?: string;
}) {
  const color = full ? (ink ?? '#3A3A3C') : '#fff';
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 64,
        height: 64,
        borderRadius: 32,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: full ? '#fff' : VEIL,
        transform: [{ scale: pressed ? 0.94 : 1 }],
      })}
    >
      <Svg width={22} height={22} viewBox="0 0 24 24">
        {kind === 'play' ? (
          <Path d="M7 4.5v15l12.5-7.5z" fill={color} />
        ) : kind === 'pause' ? (
          <>
            <Rect x={6} y={4.5} width={4.2} height={15} rx={1.4} fill={color} />
            <Rect x={13.8} y={4.5} width={4.2} height={15} rx={1.4} fill={color} />
          </>
        ) : (
          <Rect x={5} y={5} width={14} height={14} rx={3} fill={color} />
        )}
      </Svg>
    </Pressable>
  );
}

/** The one white button of the page. */
export function Pill({
  label,
  ink,
  onPress,
  testID,
}: {
  label: string;
  ink: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 180,
        minHeight: 54,
        paddingHorizontal: 28,
        borderRadius: 27,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#fff',
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Text style={{ color: ink, fontSize: 17, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

export function SoftLink({
  label,
  color,
  onPress,
  testID,
  style,
}: {
  label: string;
  color: string;
  onPress: () => void;
  testID: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 44,
          paddingHorizontal: 16,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.6 : 1,
        },
        style,
      ]}
    >
      <Text style={{ color, fontSize: 14.5, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

/** A row under the timer: something to do today, or a project to take up again. */
export interface DayRow {
  uuid: string;
  name: string;
  /** «every day, 10 of 25 min», or what is above the project */
  text: string;
  dot: string;
  /** the minutes left, 0 = done */
  left: number;
  /** 0–1: how much is done, on the ring */
  part: number;
}
const RING = 2 * Math.PI * 18.2;

/** What is to do today, with a ring that fills; tap the ring to start, the name for its goal. */
export function DayRows({
  title,
  list,
  more,
  soft,
  stopwatch,
  onTitle,
  onAdd,
  onMore,
  onOpen,
  onStart,
}: {
  title: string;
  list: DayRow[];
  /** how many are not shown */
  more: number;
  soft: string;
  stopwatch: boolean;
  onTitle: () => void;
  onAdd: () => void;
  onMore: () => void;
  onOpen: (r: DayRow) => void;
  onStart: (r: DayRow) => void;
}) {
  const { t } = useTranslation();
  const line = (i: number) => ({ borderTopWidth: i ? 1 : 0, borderTopColor: VEIL });
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable
          testID="todo-title"
          accessibilityRole="button"
          onPress={onTitle}
          hitSlop={{ right: 20 }}
          style={({ pressed }) => ({
            minHeight: 40,
            justifyContent: 'center',
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text style={{ color: soft, fontSize: 14, fontWeight: '600' }}>{title}</Text>
        </Pressable>
        <Pressable
          testID="todo-add"
          accessibilityRole="button"
          onPress={onAdd}
          hitSlop={{ left: 14 }}
          style={({ pressed }) => ({
            minHeight: 40,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Ic name="plus" color="#fff" size={18} width={2.4} />
          <Text style={{ color: '#fff', fontSize: 15, fontWeight: '700' }}>
            {t('comune.aggiungi')}
          </Text>
        </Pressable>
      </View>
      {list.map((r, i) => {
        const done = r.left <= 0;
        return (
          <View
            key={r.uuid}
            style={[{ flexDirection: 'row', alignItems: 'center', gap: 12 }, line(i)]}
          >
            <Pressable
              testID={`todo-${r.uuid}`}
              accessibilityRole="button"
              accessibilityHint={t('pomodoro.pp_cambia_ob', { nome: r.name })}
              onPress={() => onOpen(r)}
              style={({ pressed }) => ({
                flex: 1,
                minHeight: 56,
                flexDirection: 'row',
                alignItems: 'center',
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View
                style={{
                  width: 9,
                  height: 9,
                  marginRight: 9,
                  marginTop: r.text ? 14 : 0,
                  alignSelf: r.text ? 'flex-start' : 'center',
                  borderRadius: 5,
                  backgroundColor: r.dot,
                }}
              />
              <View style={{ flex: 1 }}>
                <Text
                  numberOfLines={1}
                  style={{ color: done ? soft : '#fff', fontSize: 16, fontWeight: '700' }}
                >
                  {r.name}
                </Text>
                {r.text ? (
                  <Text
                    numberOfLines={1}
                    style={{ color: soft, fontSize: 12.5, fontWeight: '500' }}
                  >
                    {r.text}
                  </Text>
                ) : null}
              </View>
              {done ? null : (
                <Text
                  style={[{ marginLeft: 10, color: '#fff', fontSize: 15, fontWeight: '700' }, nums]}
                >
                  {short(r.left * 60)}
                </Text>
              )}
            </Pressable>
            {done ? (
              <View
                testID={`todo-done-${r.uuid}`}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: 'rgba(255,255,255,.14)',
                }}
              >
                <Ic name="check" color="#fff" size={18} width={3} />
              </View>
            ) : (
              <Pressable
                testID={`todo-start-${r.uuid}`}
                accessibilityRole="button"
                accessibilityLabel={t('pomodoro.pp_avvia', {
                  nome: r.name,
                  dur: stopwatch ? t('pomodoro.cronometro') : short(r.left * 60),
                })}
                hitSlop={8}
                onPress={() => onStart(r)}
                style={({ pressed }) => ({
                  width: 40,
                  height: 40,
                  transform: [{ scale: pressed ? 0.9 : 1 }],
                })}
              >
                <Svg width={40} height={40} viewBox="0 0 40 40">
                  <Circle
                    cx={20}
                    cy={20}
                    r={18.2}
                    fill="none"
                    stroke="rgba(255,255,255,.26)"
                    strokeWidth={3}
                  />
                  {r.part > 0 ? (
                    <G rotation={-90} origin="20, 20">
                      <Circle
                        cx={20}
                        cy={20}
                        r={18.2}
                        fill="none"
                        stroke="#fff"
                        strokeWidth={3}
                        strokeLinecap="round"
                        strokeDasharray={`${RING} ${RING}`}
                        strokeDashoffset={RING * (1 - Math.min(1, r.part))}
                      />
                    </G>
                  ) : null}
                  <Path d="M17.2 14.6v10.8l9-5.4z" fill="#fff" />
                </Svg>
              </Pressable>
            )}
          </View>
        );
      })}
      {more > 0 ? (
        <Pressable
          testID="todo-more"
          accessibilityRole="button"
          onPress={onMore}
          style={[{ minHeight: 42, justifyContent: 'center', paddingLeft: 18 }, line(1)]}
        >
          <Text style={{ color: '#fff', fontSize: 14.5, fontWeight: '700' }}>
            {t('pomodoro.pp_altri', { n: more })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function TodayLine({
  total,
  line,
  soft,
  onPress,
}: {
  total: string;
  line: { now: number; blocks: { x: number; w: number; color: string }[] };
  soft: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Pressable
      testID="pomodoro-today"
      accessibilityRole="button"
      onPress={onPress}
      style={{ marginTop: 10, paddingVertical: 8, gap: 9 }}
    >
      <View
        style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}
      >
        <Text style={{ color: soft, fontSize: 14, fontWeight: '600' }}>
          {t('pomodoro.st_oggi')}
        </Text>
        <Text
          testID="pomodoro-today-total"
          style={[{ color: '#fff', fontSize: 15, fontWeight: '800' }, nums]}
        >
          {total}
        </Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,.28)' }}>
        {line.blocks.map((b, i) => (
          <View
            key={i}
            style={{
              position: 'absolute',
              top: 0,
              bottom: 0,
              left: `${b.x}%`,
              width: `${b.w}%`,
              borderRadius: 3,
              backgroundColor: b.color,
            }}
          />
        ))}
        <View
          style={{
            position: 'absolute',
            top: -4,
            left: `${line.now}%`,
            width: 2,
            height: 14,
            marginLeft: -1,
            borderRadius: 1,
            backgroundColor: '#fff',
          }}
        />
      </View>
    </Pressable>
  );
}

/** «Paused for 32 minutes»: how did it go? */
export function Forgotten({
  title,
  sub,
  rows,
  soft,
}: {
  title: string;
  sub: string;
  rows: { testID: string; title: string; sub: string; onPress: () => void }[];
  soft: string;
}) {
  return (
    <View testID="pomodoro-forgotten" style={{ width: '100%', maxWidth: 380, marginTop: 22 }}>
      <Text
        accessibilityRole="header"
        style={{ color: '#fff', fontSize: 21, fontWeight: '800', textAlign: 'center' }}
      >
        {title}
      </Text>
      <Text
        style={{
          marginTop: 3,
          marginBottom: 12,
          color: soft,
          fontSize: 14.5,
          fontWeight: '600',
          textAlign: 'center',
        }}
      >
        {sub}
      </Text>
      {rows.map((r) => (
        <Pressable
          key={r.testID}
          testID={r.testID}
          accessibilityRole="button"
          onPress={r.onPress}
          style={({ pressed }) => ({
            minHeight: 62,
            justifyContent: 'center',
            gap: 1,
            borderTopWidth: 1,
            borderTopColor: VEIL,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text style={{ color: '#fff', fontSize: 16.5, fontWeight: '700' }}>{r.title}</Text>
          <Text style={{ color: soft, fontSize: 13, fontWeight: '600' }}>{r.sub}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const F2 = '#C7C7CC';
const F3 = '#A1A1A8';
/** The final screen: the extra time is added with a tap, and it goes on. */
export function Finish(p: {
  length: string;
  name: string;
  hours: string;
  color: string;
  extra: string;
  today: string;
  week: string;
  pause: string;
  width: number;
  onAdd: () => void;
  onBreak: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const row = (label: string, value: string, id: string, line: boolean): ReactNode => (
    <View
      style={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 14,
        borderTopWidth: line ? 1 : 0,
        borderTopColor: 'rgba(255,255,255,.12)',
      }}
    >
      <Text
        numberOfLines={1}
        style={{ flexShrink: 1, color: F2, fontSize: 15.5, fontWeight: '600' }}
      >
        {label}
      </Text>
      <Text testID={id} style={[{ color: '#fff', fontSize: 16, fontWeight: '800' }, nums]}>
        {value}
      </Text>
    </View>
  );
  const big = Math.min(96, p.width * 0.235);
  return (
    <View testID="pomodoro-finish" style={{ flexGrow: 1, alignItems: 'center' }}>
      <Text style={{ color: F3, fontSize: 16, fontWeight: '700' }}>{t('pomodoro.pp_fatto')}</Text>
      <Text
        testID="done-length"
        maxFontSizeMultiplier={1}
        style={[
          {
            color: '#fff',
            fontSize: big,
            lineHeight: big * 1.1,
            fontWeight: '700',
            letterSpacing: -big * 0.045,
            paddingRight: big * 0.045,
          },
          nums,
        ]}
      >
        {p.length}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: p.color }} />
        <Text
          numberOfLines={1}
          style={{ flexShrink: 1, color: '#fff', fontSize: 16, fontWeight: '700' }}
        >
          {p.name}
        </Text>
        <Text style={[{ color: F3, fontSize: 14, fontWeight: '600' }, nums]}>{p.hours}</Text>
      </View>
      <Pressable
        testID="done-overtime"
        accessibilityRole="button"
        onPress={p.onAdd}
        style={({ pressed }) => ({
          marginVertical: 'auto',
          paddingVertical: 18,
          paddingHorizontal: 18,
          alignItems: 'center',
          gap: 3,
          transform: [{ scale: pressed ? 0.96 : 1 }],
        })}
      >
        <Text
          testID="done-extra"
          style={[
            {
              color: blend(p.color, '#ffffff', 78),
              fontSize: 34,
              fontWeight: '700',
              letterSpacing: -1,
              paddingRight: 1,
            },
            nums,
          ]}
        >
          {p.extra}
        </Text>
        <Text style={{ color: F2, fontSize: 14, fontWeight: '600', textAlign: 'center' }}>
          {t('pomodoro.pp_ancora')}
        </Text>
      </Pressable>
      <View style={{ alignSelf: 'stretch', marginBottom: 20 }}>
        {row(t('pomodoro.st_oggi'), p.today, 'done-today', false)}
        {row(t('pomodoro.pp_settimana', { nome: p.name }), p.week, 'done-week', true)}
      </View>
      <Pressable
        testID="done-break"
        accessibilityRole="button"
        onPress={p.onBreak}
        style={({ pressed }) => ({
          alignSelf: 'stretch',
          minHeight: 54,
          borderRadius: 27,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: BREAK_COLOR,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        })}
      >
        <Text style={{ color: '#00343D', fontSize: 17, fontWeight: '800' }}>{p.pause}</Text>
      </Pressable>
      <Pressable
        testID="done-close"
        accessibilityRole="button"
        onPress={p.onClose}
        style={{
          alignSelf: 'stretch',
          minHeight: 48,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: '#64B0FF', fontSize: 16, fontWeight: '700' }}>
          {t('pomodoro.nt_b_fine')}
        </Text>
      </Pressable>
    </View>
  );
}

/** The project of the page: its name with a small arrow, and where it is under it. */
export function ProjectName({
  name,
  above,
  tint,
  onPress,
  testID,
}: {
  name: string;
  above: string;
  tint: Tints;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        maxWidth: '100%',
        paddingHorizontal: 10,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 3,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, maxWidth: '100%' }}>
        <Text
          testID="pomodoro-project-name"
          numberOfLines={1}
          style={{
            flexShrink: 1,
            color: '#fff',
            fontSize: 20,
            fontWeight: '800',
            letterSpacing: -0.4,
          }}
        >
          {name}
        </Text>
        <Ic name="down" color="#fff" size={15} width={2.6} />
      </View>
      {above ? (
        <Text numberOfLines={1} style={{ color: tint.soft, fontSize: 13.5, fontWeight: '600' }}>
          {above}
        </Text>
      ) : null}
    </Pressable>
  );
}
