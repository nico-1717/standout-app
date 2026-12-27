import { startTransition, useOptimistic, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { blend, Ic, IconBtn, TextBtn, useThin, type ThinIcon } from '@/ui/thin';

import { addDays, addMonths, monthEnd, monthStart, weekday } from './historyLogic';
import type { Words } from './historyText';

/** The sheet on top of the history (filter, saved views, edit, new…): one window whose content changes. */
export function HistSheet({
  visible,
  onClose,
  onDismiss,
  locked,
  overlay,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  /** the window is really gone (useAfterClose) */
  onDismiss?: () => void;
  /** something is being dragged: the sheet does not scroll */
  locked?: boolean;
  /** other windows opened from here (the project selector) */
  overlay?: ReactNode;
  children: ReactNode;
}) {
  const c = useThin();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const wide = width >= 700;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      {visible ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={[styles.backdrop, wide && { justifyContent: 'center' }]}
        >
          <Pressable
            testID="hist-sheet-out"
            accessibilityRole="button"
            accessibilityLabel={t('comune.chiudi')}
            style={StyleSheet.absoluteFill}
            onPress={onClose}
          />
          <View
            testID="hist-sheet"
            style={[
              styles.panel,
              { backgroundColor: c.sheet, maxHeight: height - Math.max(insets.top, 24) - 16 },
              wide && { borderRadius: 26 },
            ]}
          >
            <View style={[styles.grip, { backgroundColor: c.line }]} />
            <ScrollView
              scrollEnabled={!locked}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{
                paddingTop: 18,
                paddingHorizontal: 20,
                paddingBottom: insets.bottom + 20,
              }}
            >
              {children}
            </ScrollView>
          </View>
          {overlay}
        </KeyboardAvoidingView>
      ) : null}
    </Modal>
  );
}

/** Reset · Filter (6 sessions · 4h 31m) · Done */
export function SheetHead({
  left,
  title,
  sub,
  ok,
  right,
}: {
  left?: { label: string; onPress: () => void; disabled?: boolean; testID: string } | null;
  title: string;
  sub?: string;
  /** the line under the title is green: saved */
  ok?: boolean;
  right: { label: string; onPress: () => void; disabled?: boolean; testID: string };
}) {
  const c = useThin();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
      <View style={{ flex: 1, alignItems: 'flex-start' }}>
        {left ? <TextBtn {...left} /> : null}
      </View>
      <View style={{ alignItems: 'center', flexShrink: 1 }}>
        <Text accessibilityRole="header" style={{ color: c.t, fontSize: 17, fontWeight: '800' }}>
          {title}
        </Text>
        {sub ? (
          <Text
            testID="sheet-sub"
            style={{ color: ok ? c.green : c.t3, fontSize: 12.5, fontWeight: ok ? '700' : '600' }}
          >
            {sub}
          </Text>
        ) : null}
      </View>
      <View style={{ flex: 1, alignItems: 'flex-end' }}>
        <TextBtn tone="blue" {...right} />
      </View>
    </View>
  );
}

/** A line of a menu. */
export function MenuRow({
  testID,
  label,
  note,
  icon,
  last,
  onPress,
}: {
  testID: string;
  label: string;
  note?: string;
  icon?: ThinIcon;
  last?: boolean;
  onPress: () => void;
}) {
  const c = useThin();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 54,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line,
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <Text style={{ flex: 1, color: c.t, fontSize: 16.5, fontWeight: '600' }}>{label}</Text>
      {note ? <Text style={{ color: c.t3, fontSize: 14, fontWeight: '600' }}>{note}</Text> : null}
      {icon ? <Ic name={icon} color={icon === 'check' ? c.blue : c.t3} size={16} /> : null}
    </Pressable>
  );
}

/** «Soft switch»: one rounded soft bar, the chosen part is lighter. */
export function SoftSwitch<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
}) {
  const c = useThin();
  return (
    <View
      style={{
        flexDirection: 'row',
        padding: 3,
        borderRadius: 22,
        backgroundColor: blend(c.sheet, c.t, 92),
      }}
    >
      {options.map(([v, label]) => {
        const on = v === value;
        return (
          <Pressable
            key={v}
            testID={`${testID}-${v}`}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(v)}
            style={{
              flexGrow: 1,
              flexShrink: 1,
              minHeight: 38,
              paddingHorizontal: 6,
              borderRadius: 19,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? blend(c.sheet, c.t, 76) : 'transparent',
            }}
          >
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.15}
              style={{ color: on ? c.t : c.t2, fontSize: 14, fontWeight: on ? '800' : '600' }}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * Text tabs with a blue line under the open one. The words are far apart: the space around each one is its own, so
 * that there is no point of the row where a tap does nothing. The line moves at once, what is below comes after.
 */
export function LineTabs<T extends string>({
  options,
  value,
  onChange,
  testID,
  center,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
  testID: string;
  center?: boolean;
}) {
  const c = useThin();
  const [now, setNow] = useOptimistic(value);
  const last = options.length - 1;
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        justifyContent: 'center',
        gap: center ? 28 : 0,
        paddingHorizontal: 4,
        borderBottomWidth: 1,
        borderBottomColor: c.line,
      }}
    >
      {options.map(([v, label], i) => {
        const on = v === now;
        const side = i === 0 || i === last;
        return (
          <Pressable
            key={v}
            testID={`${testID}-${v}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            // up to the edges of the screen, where the first and the last word are
            hitSlop={
              center
                ? 14
                : { top: 2, bottom: 4, left: i === 0 ? 20 : 0, right: i === last ? 20 : 0 }
            }
            onPress={() =>
              startTransition(() => {
                setNow(v);
                onChange(v);
              })
            }
            style={{
              // half a share at the sides: the words stay as far apart as with «space-between»
              flexGrow: center ? 0 : side ? 0.5 : 1,
              alignItems: center || !side ? 'center' : i ? 'flex-end' : 'flex-start',
            }}
          >
            <View style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text
                maxFontSizeMultiplier={1.2}
                style={{ color: on ? c.t : c.t3, fontSize: 14.5, fontWeight: on ? '800' : '600' }}
              >
                {label}
              </Text>
              {on ? (
                <View
                  style={{
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    bottom: -1,
                    height: 2,
                    borderRadius: 2,
                    backgroundColor: c.blue,
                  }}
                />
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** ‹ December 2026 › */
export function MonthNav({
  month,
  x,
  onChange,
  size = 15,
}: {
  month: string;
  x: Words;
  onChange: (month: string) => void;
  size?: number;
}) {
  const c = useThin();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: 4,
      }}
    >
      <IconBtn
        testID="month-prev"
        icon="left"
        label={x.t('pomodoro.st_indietro')}
        onPress={() => onChange(addMonths(month, -1))}
      />
      <Text style={{ color: c.t, fontSize: size, fontWeight: '800' }}>{x.month(month)}</Text>
      <IconBtn
        testID="month-next"
        icon="right"
        label={x.t('pomodoro.st_avanti')}
        disabled={month >= monthStart(x.today)}
        onPress={() => onChange(addMonths(month, 1))}
      />
    </View>
  );
}

/** The seven columns of a month, Monday first; `cell` draws a day. */
export function MonthCells({
  month,
  x,
  cell,
}: {
  month: string;
  x: Words;
  cell: (day: string) => ReactNode;
}) {
  const c = useThin();
  const last = monthEnd(month);
  const days: (string | null)[] = Array.from({ length: weekday(month) }, () => null);
  for (let g = month; g <= last; g = addDays(g, 1)) days.push(g);
  while (days.length % 7) days.push(null);
  return (
    <View>
      <View style={{ flexDirection: 'row', paddingBottom: 4 }}>
        {Array.from({ length: 7 }, (_, i) => (
          <Text
            key={i}
            style={{ flex: 1, textAlign: 'center', color: c.t3, fontSize: 12, fontWeight: '700' }}
          >
            {x.dayLetter(addDays('2026-12-21', i))}
          </Text>
        ))}
      </View>
      {Array.from({ length: days.length / 7 }, (_, w) => (
        <View key={w} style={{ flexDirection: 'row' }}>
          {days.slice(w * 7, w * 7 + 7).map((g, i) => (
            <View key={g ?? `e${i}`} style={{ flex: 1 }}>
              {g ? cell(g) : null}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

/** A month to choose days from: one, many, or a period (the days inside it are tinted). */
export function PickCalendar({
  x,
  month,
  onMonth,
  mark,
  onDay,
}: {
  x: Words;
  month: string;
  onMonth: (m: string) => void;
  mark: (g: string) => 'on' | 'inside' | null;
  onDay: (g: string) => void;
}) {
  const c = useThin();
  return (
    <View style={{ paddingBottom: 8 }}>
      <MonthNav month={month} x={x} onChange={onMonth} />
      <MonthCells
        month={month}
        x={x}
        cell={(g) => {
          const m = mark(g);
          const off = g > x.today;
          return (
            <Pressable
              testID={`cal-${g}`}
              accessibilityRole="button"
              accessibilityLabel={x.dayLong(g)}
              accessibilityState={{ selected: !!m, disabled: off }}
              disabled={off}
              onPress={() => onDay(g)}
              style={{
                height: 40,
                alignItems: 'center',
                justifyContent: 'center',
                opacity: off ? 0.32 : 1,
              }}
            >
              {m === 'inside' ? (
                <View
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      top: 2,
                      bottom: 2,
                      backgroundColor: blend(c.blue, c.sheet, 22),
                      borderTopLeftRadius: weekday(g) === 0 ? 18 : 0,
                      borderBottomLeftRadius: weekday(g) === 0 ? 18 : 0,
                      borderTopRightRadius: weekday(g) === 6 ? 18 : 0,
                      borderBottomRightRadius: weekday(g) === 6 ? 18 : 0,
                    },
                  ]}
                />
              ) : null}
              <View
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 17,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: m === 'on' ? c.blue : 'transparent',
                }}
              >
                <Text
                  maxFontSizeMultiplier={1.2}
                  style={{
                    color: m === 'on' ? '#fff' : c.t2,
                    fontSize: 15,
                    fontWeight: m === 'on' ? '800' : '600',
                  }}
                >
                  {+g.slice(8)}
                </Text>
              </View>
            </Pressable>
          );
        }}
      />
    </View>
  );
}

/** «Delete 3 sessions? You can’t undo it.» — inside the sheet that is already open. */
export function ConfirmDelete({
  n,
  x,
  onYes,
  onNo,
}: {
  n: number;
  x: Words;
  onYes: () => void;
  onNo: () => void;
}) {
  const c = useThin();
  return (
    <View testID="confirm-delete">
      <Text
        style={{
          paddingTop: 14,
          paddingBottom: 14,
          color: c.t,
          fontSize: 17,
          fontWeight: '700',
          textAlign: 'center',
        }}
      >
        {n === 1 ? x.t('pomodoro.st_elimina_1') : x.t('pomodoro.st_elimina_chiedi', { n })}
      </Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <TextBtn testID="confirm-no" label={x.t('comune.annulla')} onPress={onNo} />
        <TextBtn testID="confirm-yes" tone="red" label={x.t('comune.elimina')} onPress={onYes} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,.5)' },
  panel: {
    width: '100%',
    maxWidth: 560,
    flexShrink: 1,
    alignSelf: 'center',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    overflow: 'hidden',
  },
  grip: {
    position: 'absolute',
    top: 8,
    left: '50%',
    width: 38,
    height: 5,
    marginLeft: -19,
    borderRadius: 3,
    zIndex: 2,
  },
});
