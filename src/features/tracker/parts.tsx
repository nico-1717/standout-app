import type { ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View, type TextInputProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { PjGlyph } from '@/features/projects/PjLook';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import type { BlockKind } from './blocks';
import { useTk } from './look';
import type { TemplateId } from './templates';

/** A button of the tracker: full of the project's colour (the main one), grey, or red. */
export function Btn(p: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'plain' | 'danger';
  disabled?: boolean;
  small?: boolean;
  testID?: string;
  full?: boolean;
}) {
  const c = useTk();
  const primary = p.tone === 'primary';
  const danger = p.tone === 'danger';
  const h = p.full ? 48 : p.small ? 36 : 42;
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!p.disabled }}
      disabled={p.disabled}
      hitSlop={p.small ? 4 : 0}
      onPress={() => {
        haptic.tap();
        p.onPress();
      }}
      style={({ pressed }) => ({
        minHeight: h,
        paddingHorizontal: p.small ? 13 : 16,
        borderRadius: h / 2,
        alignItems: 'center',
        justifyContent: 'center',
        alignSelf: p.full ? 'stretch' : 'flex-start',
        backgroundColor: primary ? c.full : danger ? `${c.red}29` : c.btn,
        opacity: p.disabled ? 0.4 : 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text
        style={{
          color: primary ? '#fff' : danger ? c.red : c.t,
          fontSize: p.small ? 13.5 : 14.5,
          fontWeight: primary ? '700' : '600',
        }}
      >
        {p.label}
      </Text>
    </Pressable>
  );
}

/** A coloured pill (how hard, the mark). */
export function Pill({ label, color }: { label: string; color: string }) {
  return (
    <View
      style={{
        minHeight: 22,
        justifyContent: 'center',
        paddingHorizontal: 9,
        borderRadius: 11,
        backgroundColor: `${color}2E`,
      }}
    >
      <Text style={{ color, fontSize: 12, fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

/** One choice out of a few: the chosen one is white. */
export function Segment<T extends string>(p: {
  items: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
}) {
  const c = useTk();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ alignSelf: 'flex-start', flexGrow: 0, borderRadius: 18, backgroundColor: c.btn }}
      contentContainerStyle={{ padding: 3 }}
    >
      {p.items.map((it) => {
        const on = it.id === p.value;
        return (
          <Pressable
            key={it.id}
            testID={`${p.testID}-${it.id}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 6, bottom: 6 }}
            onPress={() => {
              haptic.tap();
              p.onChange(it.id);
            }}
            style={{
              minHeight: 32,
              paddingHorizontal: 13,
              justifyContent: 'center',
              borderRadius: 16,
              backgroundColor: on ? '#fff' : 'transparent',
            }}
          >
            <Text style={{ color: on ? '#000' : c.t3, fontSize: 13.5, fontWeight: '600' }}>
              {it.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Hint({ children }: { children: ReactNode }) {
  const c = useTk();
  return <Text style={{ color: c.t3, fontSize: 13, lineHeight: 19 }}>{children}</Text>;
}

/** A small title above some choices. */
export function Lab({ children }: { children: ReactNode }) {
  const c = useTk();
  return <Text style={{ color: c.t3, fontSize: 13, fontWeight: '600' }}>{children}</Text>;
}

/** A field to write in, on the grey of the buttons. */
export function Field({
  label,
  width,
  lines,
  ...rest
}: Omit<TextInputProps, 'style'> & {
  label?: string;
  width?: number;
  /** a tall one, for a text to paste */
  lines?: { least: number; most: number };
}) {
  const c = useTk();
  return (
    <View style={{ gap: 4, width, alignSelf: width ? 'flex-start' : 'stretch' }}>
      {label ? <Text style={{ color: c.t3, fontSize: 12.5 }}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={c.t3}
        multiline={!!lines}
        {...rest}
        style={{
          minHeight: lines?.least ?? 42,
          maxHeight: lines?.most,
          paddingHorizontal: 13,
          paddingVertical: lines ? 12 : 0,
          borderRadius: lines ? 16 : 14,
          backgroundColor: c.btn,
          color: c.t,
          fontSize: lines ? 14 : 16,
          textAlignVertical: lines ? 'top' : 'center',
        }}
      />
    </View>
  );
}

/** A round tick with its text, wide enough for a finger. */
export function Check(p: {
  on: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  /** done = grey (a thing of a list) */
  fade?: boolean;
  testID?: string;
}) {
  const c = useTk();
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: p.on }}
      onPress={() => {
        haptic.select();
        p.onChange(!p.on);
      }}
      hitSlop={{ top: 3, bottom: 3 }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        minHeight: 41,
        paddingVertical: 9,
      }}
    >
      <View
        style={{
          width: 21,
          height: 21,
          borderRadius: 11,
          borderWidth: 2,
          borderColor: p.on ? c.accent : c.t3,
          backgroundColor: p.on ? c.accent : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {p.on ? <PjGlyph name="ok" color="#fff" size={13} width={3.4} /> : null}
      </View>
      {p.label ? (
        <Text
          style={{
            flex: 1,
            color: p.on && p.fade ? c.t3 : c.t,
            fontSize: 16,
            lineHeight: 21.5,
            fontWeight: '500',
          }}
        >
          {p.label}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** The drawings of the blocks (IC in tracker.js). */
const ICONS: Record<
  Exclude<BlockKind, 'chart'> | TemplateId | 'advanced' | 'up' | 'down' | 'close' | 'minus',
  string
> = {
  up: 'm6 14.5 6-6 6 6',
  down: 'm6 9.5 6 6 6-6',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  minus: 'M5 12h14',
  table:
    'M3.5 5.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2zM13.5 5.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2zM3.5 15.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2zM13.5 15.5a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2z',
  counter: 'M12 5v14M5 12h14',
  progress:
    'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zM12 12h.01',
  checklist:
    'M4 6.5l1.6 1.6L8.5 5M4 12.5l1.6 1.6 2.9-3.1M4 18.5l1.6 1.6 2.9-3.1M12 7h8M12 13h8M12 19h8',
  note: 'M15 3.5H6A2.5 2.5 0 0 0 3.5 6v12A2.5 2.5 0 0 0 6 20.5h8.5l6-6V6A2.5 2.5 0 0 0 18 3.5zM14.5 20.5V17a2.5 2.5 0 0 1 2.5-2.5h3.5',
  advanced: 'M5 12h.01M12 12h.01M19 12h.01',
  connection:
    'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  review: 'M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9zM19 15.5v4M17 17.5h4',
  blind75: 'M8 6.5h12M8 12h12M8 17.5h12M4 6.5h.01M4 12h.01M4 17.5h.01',
  streak:
    'M6.5 5h11a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3h-11a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3zM3.5 10h17M8 3v4M16 3v4',
};
export type TkIcon = keyof typeof ICONS;

export function TkGlyph({
  name,
  color,
  size = 18,
  width,
}: {
  name: TkIcon;
  color: string;
  size?: number;
  width?: number;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path
        d={ICONS[name]}
        fill="none"
        stroke={color}
        strokeWidth={width ?? (name === 'advanced' ? 3 : 2)}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
