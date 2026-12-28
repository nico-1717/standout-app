import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type TextStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { strokeColor } from '../calModel';
import { useCl } from './look';

/** The small pieces of the calendar's windows (calendario.css, «i fogli»). */

const PATHS = {
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  down: 'm6 9 6 6 6-6',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  flag: 'M6 21V4.5M6 5c4-2 7 2 12 0v8.5c-5 2-8-2-12 0',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  x: 'M6 6l12 12M18 6 6 18',
  ok: 'M5 12.5l4.6 4.6L19 7.4',
  star: 'M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z',
  clock: 'M12 5.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 9v4l2.5 1.5M9.5 2.5h5',
  pencil: 'M4 20h4L19 9l-4-4L4 16z',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  link: 'M9.5 14.5a4 4 0 0 0 5.7 0l3.3-3.3a4 4 0 0 0-5.7-5.7l-1 1M14.5 9.5a4 4 0 0 0-5.7 0l-3.3 3.3a4 4 0 0 0 5.7 5.7l1-1',
  search: 'M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4 4',
} as const;
export type CalIcon = keyof typeof PATHS;

export function Ic({
  name,
  size = 20,
  width = 2.4,
  color,
}: {
  name: CalIcon;
  size?: number;
  width?: number;
  color: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path
        d={PATHS[name]}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

/** The round button that starts the Pomodoro on a project. */
export function Go({
  testID,
  color,
  label,
  onPress,
}: {
  testID: string;
  color: string;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 38,
        height: 38,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: strokeColor(color),
        transform: [{ scale: pressed ? 0.9 : 1 }],
      })}
    >
      <Svg width={14} height={14} viewBox="0 0 24 24">
        <Path d="M7 4.5v15l12.5-7.5z" fill="#FFFFFF" />
      </Svg>
    </Pressable>
  );
}

/** The top of a window: a big name, a line under it, the button that closes it. */
export function Head({
  title,
  sub,
  button,
  onButton,
  color,
  size = 28,
}: {
  title: string;
  sub?: string;
  button: string;
  onButton: () => void;
  color?: string;
  size?: number;
}) {
  const c = useCl();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          accessibilityRole="header"
          style={{
            color: color ?? c.t,
            fontSize: size,
            fontWeight: '800',
            letterSpacing: size * -0.05,
            lineHeight: size * 1.14,
          }}
        >
          {title}
        </Text>
        {sub ? <Sub>{sub}</Sub> : null}
      </View>
      <Link testID="cal-sheet-done" label={button} onPress={onButton} style={{ marginTop: -5 }} />
    </View>
  );
}

export function Sub({ children }: { children: ReactNode }) {
  const c = useCl();
  return (
    <Text style={{ marginTop: 3, color: c.t2, fontSize: 14, lineHeight: 19.5, fontWeight: '500' }}>
      {children}
    </Text>
  );
}

export function Link({
  testID,
  label,
  icon,
  iconColor,
  after,
  color,
  size = 16,
  weight = '700',
  onPress,
  style,
}: {
  testID: string;
  label: string;
  icon?: CalIcon;
  iconColor?: string;
  /** an icon after the words */
  after?: CalIcon;
  color?: string;
  size?: number;
  weight?: TextStyle['fontWeight'];
  onPress: () => void;
  style?: StyleProp<object>;
}) {
  const c = useCl();
  const ink = color ?? c.link;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      hitSlop={4}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          minHeight: 44,
          opacity: pressed ? 0.55 : 1,
        },
        style,
      ]}
    >
      {icon ? <Ic name={icon} size={18} width={2.2} color={iconColor ?? ink} /> : null}
      <Text style={{ color: ink, fontSize: size, fontWeight: weight }}>{label}</Text>
      {after ? <Ic name={after} size={16} color={ink} /> : null}
    </Pressable>
  );
}

/** The big button at the bottom of a window. */
export function Full({
  testID,
  label,
  icon,
  grey,
  onPress,
}: {
  testID: string;
  label: string;
  icon?: CalIcon;
  grey?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 9,
        minHeight: 56,
        marginTop: 16,
        borderRadius: 28,
        backgroundColor: grey ? '#3A3A42' : '#0A6FD6',
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {icon ? <Ic name={icon} size={18} width={2.2} color="#fff" /> : null}
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

export function Pill({
  testID,
  label,
  blue,
  onPress,
}: {
  testID: string;
  label: string;
  blue?: boolean;
  onPress: () => void;
}) {
  const c = useCl();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 18,
        borderRadius: 22,
        justifyContent: 'center',
        backgroundColor: blue ? '#0A6FD6' : c.key,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text style={{ color: blue ? '#fff' : c.t, fontSize: 15, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

/** «−  45m  +» */
export function Step({
  testID,
  text,
  onLess,
  onMore,
}: {
  testID: string;
  text: string;
  onLess: () => void;
  onMore: () => void;
}) {
  const c = useCl();
  const { t } = useTranslation();
  const round = (which: 'minus' | 'plus', f: () => void) => (
    <Pressable
      testID={`${testID}-${which === 'plus' ? 'more' : 'less'}`}
      accessibilityRole="button"
      accessibilityLabel={t(which === 'plus' ? 'cal.piu' : 'cal.meno')}
      hitSlop={5}
      onPress={() => {
        haptic.select();
        f();
      }}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.key,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Ic name={which} size={16} color={c.t} />
    </Pressable>
  );
  return (
    <>
      {round('minus', onLess)}
      <Text
        testID={testID}
        style={{
          minWidth: 52,
          color: c.t,
          fontSize: 15.5,
          fontWeight: '700',
          textAlign: 'center',
          fontVariant: ['tabular-nums'],
        }}
      >
        {text}
      </Text>
      {round('plus', onMore)}
    </>
  );
}

/** A line of a window: a name with where it is, and something at the right. */
export function Row({
  testID,
  first,
  name,
  sub,
  color,
  plain,
  left,
  faded,
  onPress,
  children,
}: {
  testID?: string;
  first?: boolean;
  name: string;
  sub?: string;
  /** the name in this colour */
  color?: string;
  /** not a project: lighter */
  plain?: boolean;
  left?: ReactNode;
  faded?: boolean;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const c = useCl();
  const words = (
    <View style={{ flex: 1, minWidth: 0, opacity: faded ? 0.5 : 1 }}>
      <Text
        numberOfLines={2}
        style={{
          color: color ?? c.t,
          fontSize: plain ? 16 : 17,
          fontWeight: plain ? '600' : '700',
          letterSpacing: plain ? 0 : -0.34,
          lineHeight: 21,
        }}
      >
        {name}
      </Text>
      {sub ? (
        <Text numberOfLines={1} style={{ color: c.t2, fontSize: 13, fontWeight: '500' }}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 62,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.line,
      }}
    >
      {onPress ? (
        <Pressable
          testID={testID}
          accessibilityRole="button"
          onPress={onPress}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 58,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
          }}
        >
          {left}
          {words}
        </Pressable>
      ) : (
        <>
          {left}
          {words}
        </>
      )}
      {children}
    </View>
  );
}

/** Something to choose, with an icon in a circle and what it does. */
export function Choice({
  testID,
  first,
  badge,
  icon,
  iconColor,
  name,
  sub,
  on,
  onPress,
}: {
  testID: string;
  first?: boolean;
  /** something of its own in the place of the icon */
  badge?: ReactNode;
  icon?: CalIcon;
  iconColor?: string;
  name: string;
  sub?: string;
  /** true = chosen, false = it can be, undefined = it opens something */
  on?: boolean;
  onPress: () => void;
}) {
  const c = useCl();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={on === undefined ? undefined : { selected: on }}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 62,
        borderTopWidth: first ? 0 : 1,
        borderTopColor: c.line,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      {badge}
      {icon ? (
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 21,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: c.key,
          }}
        >
          <Ic name={icon} size={20} width={2.2} color={iconColor ?? c.t} />
        </View>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: c.t, fontSize: 16.5, fontWeight: '600' }}>{name}</Text>
        {sub ? (
          <Text numberOfLines={1} style={{ color: c.t2, fontSize: 13, fontWeight: '500' }}>
            {sub}
          </Text>
        ) : null}
      </View>
      {on === undefined ? (
        <Ic name="right" size={16} color={c.t2} />
      ) : on ? (
        <Ic name="ok" size={18} width={3} color={c.t2} />
      ) : null}
    </Pressable>
  );
}

/** Two or three words, one of them chosen. */
export function Segment<T extends string>({
  testID,
  value,
  items,
  onChange,
}: {
  testID: string;
  value: T;
  items: { id: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const c = useCl();
  return (
    <View
      style={{
        flexDirection: 'row',
        marginTop: 12,
        padding: 2,
        borderRadius: 21,
        backgroundColor: c.key,
      }}
    >
      {items.map((x) => {
        const on = x.id === value;
        return (
          <Pressable
            key={x.id}
            testID={`${testID}-${x.id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => {
              haptic.select();
              onChange(x.id);
            }}
            style={{
              flex: 1,
              minHeight: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? '#fff' : 'transparent',
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                color: on ? '#000' : c.t2,
                fontSize: 14.5,
                fontWeight: on ? '700' : '600',
              }}
            >
              {x.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Arrow({
  testID,
  to,
  off,
  onPress,
}: {
  testID: string;
  to: 'left' | 'right';
  off?: boolean;
  onPress: () => void;
}) {
  const c = useCl();
  const { t } = useTranslation();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={t(to === 'left' ? 'cal.prima' : 'cal.dopo')}
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 34,
        height: 44,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: off ? 0.25 : pressed ? 0.5 : 1,
      })}
    >
      <Ic name={to} color={c.t2} />
    </Pressable>
  );
}

/** The foot of a window: a number that counts and what one can do about it. */
export function Foot({
  title,
  sub,
  color,
  children,
}: {
  title: string;
  sub: string;
  color?: string;
  children?: ReactNode;
}) {
  const c = useCl();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        marginTop: 12,
        paddingTop: 12,
        borderTopWidth: 1,
        borderTopColor: c.line,
      }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{ color: color ?? c.t, fontSize: 18, fontWeight: '800', letterSpacing: -0.54 }}
        >
          {title}
        </Text>
        <Text style={{ color: c.t2, fontSize: 13, fontWeight: '500' }}>{sub}</Text>
      </View>
      {children}
    </View>
  );
}

export function Nothing({ children }: { children: string }) {
  const c = useCl();
  return (
    <Text style={{ marginVertical: 18, color: c.t2, fontSize: 15, lineHeight: 21 }}>
      {children}
    </Text>
  );
}
