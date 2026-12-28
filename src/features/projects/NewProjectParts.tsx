import { memo, useState, type ReactNode, type Ref } from 'react';
import { Pressable, ScrollView, TextInput, View, type TextInputInstance } from 'react-native';
import { useTranslation } from 'react-i18next';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { Text } from '@/ui/CappedText';

import { minutes, WORK_KINDS, type Part, type Times, type WorkKind } from './draft';
import { mix, nameColor, tint } from './look';
import { PjGlyph, usePj, type LookIcon } from './PjLook';

/** The colours of the «New project» page that the other Projects pages do not have (nuovo.css). */
export function useNv() {
  const c = usePj();
  return c.dark
    ? { ...c, key: '#26262A', off: '#77777E', bar: '#1F212B', due: '#FFB340' }
    : { ...c, key: '#E9E9EE', off: '#A9A9B0', bar: '#FFFFFF', due: '#C77700' };
}

export const KIND_KEY: Record<WorkKind, 'esame' | 'ogni' | 'entro' | 'libero'> = {
  exam: 'esame',
  daily: 'ogni',
  due: 'entro',
  free: 'libero',
};

/** «30m a day · 6h» */
export function useTimes() {
  const { t } = useTranslation();
  return (x: Times) =>
    [x.day ? t('nuovo.al_giorno', { t: minutes(x.day) }) : '', x.all ? minutes(x.all) : '']
      .filter(Boolean)
      .join(' · ');
}

export function shortDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : locale, {
    day: 'numeric',
    month: 'short',
  }).format(new Date(`${iso}T12:00:00`));
}

/* ---------------- the name ---------------- */

/** The name of the project, as big as its room: 50, smaller until it fits. */
export function NameField({
  value,
  color,
  onChange,
  onNext,
  onFocus,
  inputRef,
}: {
  value: string;
  color: string;
  onChange: (s: string) => void;
  onNext: () => void;
  onFocus: () => void;
  inputRef: Ref<TextInputInstance>;
}) {
  const { t } = useTranslation();
  const [room, setRoom] = useState(0);
  const [seen, setSeen] = useState({ name: '', w: 0 });
  // until the hidden copy is measured the width is guessed from the letters
  const wide = seen.name === value ? seen.w : value.length * 24;
  const size =
    room && wide > room - 4 ? Math.max(26, Math.floor(((room - 4) / wide) * 25) * 2) : 50;
  const font = { fontWeight: '800' as const };
  return (
    <View
      style={{ flex: 1, minWidth: 0 }}
      onLayout={(e) => setRoom(Math.floor(e.nativeEvent.layout.width))}
    >
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, overflow: 'hidden' }}
      >
        <View style={{ position: 'absolute', width: 6000, flexDirection: 'row' }}>
          <Text
            maxFontSizeMultiplier={1}
            numberOfLines={1}
            onLayout={(e) => {
              const w = Math.ceil(e.nativeEvent.layout.width);
              setSeen((cur) => (cur.name === value && cur.w === w ? cur : { name: value, w }));
            }}
            style={[font, { fontSize: 50, letterSpacing: -3, opacity: 0 }]}
          >
            {value}
          </Text>
        </View>
      </View>
      <TextInput
        ref={inputRef}
        testID="new-name"
        accessibilityLabel={t('nuovo.nome')}
        autoFocus
        value={value}
        maxLength={200}
        maxFontSizeMultiplier={1}
        onChangeText={onChange}
        onFocus={onFocus}
        onSubmitEditing={onNext}
        submitBehavior="submit"
        returnKeyType="next"
        placeholder={t('nuovo.nome')}
        placeholderTextColor={`${color}59`}
        style={[
          font,
          { height: 62, padding: 0, color, fontSize: size, letterSpacing: size * -0.06 },
        ]}
      />
    </View>
  );
}

/* ---------------- the kind of work ---------------- */

/** The shape of the work: it rises to the exam, the same every day, a wave up to the flag, a wave and nothing else. */
function KindShape({ kind, on, color }: { kind: WorkKind; on: boolean; color: string }) {
  const c = useNv();
  const line = on ? nameColor(color, c.dark) : c.off;
  const full = on ? tint(color).full : c.off;
  if (kind === 'daily')
    return (
      <Svg width={70} height={40} viewBox="0 0 70 40">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <Rect key={i} x={(i * 64) / 6} y={20} width={6} height={18} rx={3} fill={line} />
        ))}
      </Svg>
    );
  const d = {
    exam: 'M0 37 C28 37 42 30 64 7',
    due: 'M0 24 C14 14 24.5 32 38.5 22 S63 18 61 26',
    free: 'M0 30 C17.5 16 28 38 42 26 S63 20 70 32',
  }[kind];
  const end = { exam: 64, due: 61, free: 70 }[kind];
  return (
    <Svg width={70} height={40} viewBox="0 0 70 40">
      <Path d={`${d} L${end} 40 L0 40 Z`} fill={full} opacity={on ? 0.45 : 0.22} />
      <Path d={d} fill="none" stroke={line} strokeWidth={2.6} strokeLinecap="round" />
      {kind === 'exam' ? (
        <Circle
          cx={64}
          cy={7}
          r={4.5}
          fill={c.dark || !on ? '#fff' : line}
          stroke={c.dark ? 'none' : line}
          strokeWidth={2}
        />
      ) : null}
      {kind === 'due' ? (
        <Path
          d="M61 38 V6 h8 l-3 4 3 4 h-8"
          fill="none"
          stroke={on ? '#FF9F0A' : line}
          strokeWidth={2.4}
          strokeLinejoin="round"
        />
      ) : null}
    </Svg>
  );
}

export function KindRow({
  value,
  color,
  onChange,
}: {
  value: WorkKind;
  color: string;
  onChange: (k: WorkKind) => void;
}) {
  const c = useNv();
  const { t } = useTranslation();
  return (
    <View
      accessibilityRole="radiogroup"
      style={{ flexDirection: 'row', gap: 10, marginTop: 8, marginHorizontal: -4 }}
    >
      {WORK_KINDS.map((k) => {
        const on = k === value;
        return (
          <Pressable
            key={k}
            testID={`new-kind-${k}`}
            accessibilityRole="radio"
            accessibilityLabel={t(`nuovo.${KIND_KEY[k]}`)}
            accessibilityState={{ checked: on }}
            onPress={() => onChange(k)}
            style={{ flex: 1, minWidth: 0, minHeight: 74, alignItems: 'center', gap: 8 }}
          >
            <KindShape kind={k} on={on} color={color} />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{ color: on ? c.t : c.t3, fontSize: 14, fontWeight: on ? '800' : '700' }}
            >
              {t(`nuovo.${KIND_KEY[k]}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The line of the fields: where it goes, the date, the time, the deck. */
export function Fields({ children }: { children: ReactNode }) {
  const c = usePj();
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: c.line }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        style={{ marginHorizontal: -20 }}
        contentContainerStyle={{ gap: 15, paddingHorizontal: 20, paddingVertical: 4 }}
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function FieldButton({
  testID,
  icon,
  text,
  full,
  color,
  onPress,
}: {
  testID: string;
  icon: LookIcon;
  text: string;
  /** something is chosen */
  full: boolean;
  color?: string;
  onPress?: () => void;
}) {
  const c = usePj();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={text}
      disabled={!onPress}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}
    >
      <PjGlyph name={icon} color={color ?? c.t3} size={18} width={2.3} />
      <Text style={{ color: full ? c.t : c.t3, fontSize: 15, fontWeight: '700' }}>{text}</Text>
    </Pressable>
  );
}

/* ---------------- the parts ---------------- */

/** How high a line is: the page needs it to keep the one being written in sight. */
export const rowHeight = (level: number) => (level === 1 ? 46 : 41);

/** One part: a bar of the colour for each level, the name, and at the right its date and times. */
export const PartRow = memo(function PartRow({
  part,
  on,
  color,
  bar,
  placeholder,
  detail,
  date,
  setRef,
  onText,
  onEnter,
  onErase,
  onFocus,
  onDetail,
}: {
  part: Part;
  on: boolean;
  color: string;
  /** the colour of the bars at the left */
  bar: string;
  placeholder: string;
  detail: string;
  date: string | null;
  setRef: (id: number, el: TextInputInstance | null) => void;
  onText: (id: number, s: string) => void;
  onEnter: (id: number) => void;
  onErase: (id: number) => void;
  onFocus: (id: number) => void;
  onDetail: (id: number) => void;
}) {
  const c = useNv();
  const { t } = useTranslation();
  const { id, name, level } = part;
  const big = level === 1;
  const bars = Array.from({ length: level }, (_, i) => i);
  return (
    <View
      testID={`new-part-${id}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        height: rowHeight(level),
        marginHorizontal: -12,
        paddingLeft: level * 22 + 11,
        paddingRight: 12,
        borderRadius: 14,
        backgroundColor: on ? c.box : 'transparent',
      }}
    >
      {bars.map((i) => (
        <View
          key={i}
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 15 + i * 22,
            top: 0,
            bottom: 0,
            width: 3,
            backgroundColor: bar,
          }}
        />
      ))}
      <TextInput
        ref={(el) => setRef(id, el)}
        testID={`new-part-${id}-name`}
        accessibilityLabel={t('nuovo.parte')}
        value={name}
        maxLength={200}
        maxFontSizeMultiplier={1.15}
        onChangeText={(s) => onText(id, s)}
        onSubmitEditing={() => onEnter(id)}
        onKeyPress={(e) => {
          if (e.nativeEvent.key === 'Backspace' && !name) onErase(id);
        }}
        onFocus={() => onFocus(id)}
        submitBehavior="submit"
        returnKeyType="next"
        placeholder={placeholder}
        placeholderTextColor={c.t3}
        style={{
          flex: 1,
          minWidth: 0,
          height: 40,
          padding: 0,
          color: big && name ? color : c.t,
          fontSize: !name ? 18 : big ? 25 : 19,
          fontWeight: big && name ? '800' : '700',
          letterSpacing: !name ? -0.36 : big ? -1.12 : -0.38,
        }}
      />
      {date || detail ? (
        <Pressable
          testID={`new-part-${id}-detail`}
          accessibilityRole="button"
          accessibilityLabel={[date, detail].filter(Boolean).join(', ')}
          hitSlop={{ left: 8, right: 8 }}
          onPress={() => onDetail(id)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 40 }}
        >
          <DateAndTimes date={date} detail={detail} />
        </Pressable>
      ) : null}
    </View>
  );
});

/** «⚑ 28 Jan  30h» at the right of a part. */
export function DateAndTimes({ date, detail }: { date: string | null; detail: string }) {
  const c = usePj();
  return (
    <>
      {date ? (
        <>
          <PjGlyph name="flag" color="#E08600" size={13} width={2.6} />
          <Text style={{ color: c.t, fontSize: 14, fontWeight: '700' }}>{date}</Text>
        </>
      ) : null}
      {detail ? (
        <Text style={{ marginLeft: 4, color: c.t2, fontSize: 14, fontWeight: '600' }}>
          {detail}
        </Text>
      ) : null}
    </>
  );
}

/** One of the three ways to fill the page without writing: copy, paste, photo. */
export function Offer({
  testID,
  icon,
  title,
  sub,
  color,
  onPress,
}: {
  testID: string;
  icon: LookIcon;
  title: string;
  sub: string;
  color: string;
  onPress: () => void;
}) {
  const c = usePj();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${sub}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        minHeight: 66,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: c.dark ? mix(color, '#000000', 0.27) : mix(color, '#ffffff', 0.18),
        }}
      >
        <PjGlyph name={icon} color={c.dark ? c.t : tint(color).full} size={22} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ color: c.t, fontSize: 18, fontWeight: '800', letterSpacing: -0.36 }}>
          {title}
        </Text>
        <Text style={{ color: c.t2, fontSize: 13.5, fontWeight: '600', lineHeight: 21 }}>
          {sub}
        </Text>
      </View>
      <PjGlyph name="right" color={c.t3} size={17} width={2.5} />
    </Pressable>
  );
}

/* ---------------- the tools ---------------- */

export function ToolBar({
  dot,
  canOut,
  canIn,
  onTool,
}: {
  /** the colour of what is being written */
  dot: string;
  canOut: boolean;
  canIn: boolean;
  onTool: (what: 'out' | 'in' | 'color' | 'date' | 'time' | 'copy' | 'paste' | 'photo') => void;
}) {
  const c = useNv();
  const { t } = useTranslation();
  const tool = (
    what: Parameters<typeof onTool>[0],
    icon: LookIcon | null,
    label: string,
    size = 20,
    off = false,
  ) => (
    <Pressable
      testID={`new-tool-${what}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      disabled={off}
      onPress={() => onTool(what)}
      style={({ pressed }) => ({
        flex: 1,
        maxWidth: 52,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: off ? 0.28 : pressed ? 0.5 : 1,
      })}
    >
      {icon ? (
        <PjGlyph name={icon} color={c.t} size={size} width={2.3} />
      ) : (
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: dot }} />
      )}
    </Pressable>
  );
  return (
    <View
      testID="new-tools"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-around',
        gap: 2,
        minHeight: 52,
        marginTop: 6,
        marginHorizontal: 14,
        paddingHorizontal: 6,
        borderRadius: 26,
        backgroundColor: c.bar,
        boxShadow: '0 4px 24px rgba(0,0,0,.08)',
      }}
    >
      {tool('out', 'left', t('nuovo.fuori'), 20, !canOut)}
      {tool('in', 'right', t('nuovo.dentro_liv'), 20, !canIn)}
      {tool('color', null, t('nuovo.colore'))}
      {tool('date', 'flag', t('nuovo.data'))}
      {tool('time', 'timer', t('nuovo.tempo'))}
      <View style={{ width: 1, height: 24, backgroundColor: c.line }} />
      {tool('copy', 'cards', t('nuovo.copia_da'), 19)}
      {tool('paste', 'paste', t('nuovo.incolla'))}
      {tool('photo', 'photo', t('nuovo.foto'), 21)}
    </View>
  );
}
