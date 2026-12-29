import { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { Switch } from '@/ui/Switch';
import { WritingScroll } from '@/ui/keyboard';

import { copied, tick, type CopyRules, type NewPart } from './draft';
import { nameColor, tint } from './look';
import { DateAndTimes, shortDate, useNv, useTimes } from './NewProjectParts';
import { longDate } from './ProjectHead';
import { PjGlyph } from './PjLook';

/** The pages that open inside «New project»: what to copy, the text to paste, what the photo says. */

export function PageHead({
  title,
  left,
  onLeft,
  right,
  onRight,
  inner,
}: {
  title: string;
  left: string;
  onLeft: () => void;
  right?: string;
  onRight?: () => void;
  /** a page opened inside the first one */
  inner?: boolean;
}) {
  const c = useNv();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20 }}>
      <Pressable
        testID={inner ? 'new-back' : 'new-cancel'}
        accessibilityRole="button"
        onPress={onLeft}
        style={{ flex: 1, minHeight: 46, justifyContent: 'center' }}
      >
        <Text style={{ color: c.t2, fontSize: 16.5, fontWeight: '600' }}>{left}</Text>
      </Pressable>
      <Text
        accessibilityRole="header"
        numberOfLines={1}
        style={{
          flexShrink: 1,
          maxWidth: '62%',
          color: c.t,
          fontSize: 17,
          fontWeight: '700',
          letterSpacing: -0.17,
        }}
      >
        {title}
      </Text>
      {right ? (
        <Pressable
          testID={inner ? 'new-read' : 'new-done'}
          accessibilityRole="button"
          onPress={onRight}
          style={{ flex: 1, minHeight: 46, alignItems: 'flex-end', justifyContent: 'center' }}
        >
          <Text style={{ color: c.link, fontSize: 16.5, fontWeight: '700' }}>{right}</Text>
        </Pressable>
      ) : (
        <View style={{ flex: 1 }} />
      )}
    </View>
  );
}

function Title({ children, color, sub }: { children: string; color?: string; sub: string }) {
  const c = useNv();
  return (
    <>
      <Text
        style={{
          marginTop: 4,
          color: color ?? c.t,
          fontSize: 34,
          fontWeight: '800',
          letterSpacing: -1.7,
          lineHeight: 39,
        }}
      >
        {children}
      </Text>
      <Text
        style={{ marginTop: 3, marginBottom: 12, color: c.t2, fontSize: 14.5, fontWeight: '600' }}
      >
        {sub}
      </Text>
    </>
  );
}

/** The list with the ticks: taking away a part takes away the ones inside. */
export interface TickList {
  /** where they come from */
  from: 'copy' | 'paste' | 'photo';
  parts: NewPart[];
  on: boolean[];
  rules: CopyRules;
  /** the project they are copied from */
  source?: { name: string; color: string };
  photos?: string[];
}

export const tickList = (
  from: TickList['from'],
  parts: NewPart[],
  more: Partial<TickList> = {},
): TickList => ({
  from,
  parts,
  on: parts.map(() => true),
  rules: { times: true, dates: true, notes: false, days: 0 },
  ...more,
});

/** The parts chosen, as they enter the project. */
export const chosen = (l: TickList) =>
  l.parts.filter((_, i) => l.on[i]).map((p) => copied(p, l.rules));

export function TicksPage({
  list,
  color,
  into,
  date,
  bottom,
  onChange,
  onAdd,
}: {
  list: TickList;
  color: string;
  /** the name of the project they go into */
  into: string;
  /** the date of the new project: the dates of the old one move to it */
  date: string | null;
  bottom: number;
  onChange: (l: TickList) => void;
  onAdd: () => void;
}) {
  const c = useNv();
  const { t, i18n } = useTranslation();
  const times = useTimes();
  const full = tint(color).full;
  const { parts, on, rules, source } = list;
  const n = on.filter(Boolean).length;
  const hours = parts.some((p) => p.all) && !parts.some((p) => p.day);
  const switches: { key: 'times' | 'dates' | 'notes'; label: string }[] = source
    ? [
        ...(parts.some((p) => p.day || p.all)
          ? [{ key: 'times' as const, label: t(hours ? 'nuovo.copia_ore' : 'nuovo.copia_min') }]
          : []),
        ...(parts.some((p) => p.date)
          ? [
              {
                key: 'dates' as const,
                label:
                  rules.days && date
                    ? t('nuovo.copia_date_a', { d: longDate(date, i18n.language) })
                    : t('nuovo.copia_date'),
              },
            ]
          : []),
        ...(parts.some((p) => p.note)
          ? [{ key: 'notes' as const, label: t('nuovo.copia_note') }]
          : []),
      ]
    : [];
  return (
    <>
      <WritingScroll
        testID="new-ticks"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24 }}
      >
        {list.photos ? <Photos uris={list.photos} /> : null}
        {source ? (
          <Title
            color={nameColor(source.color, c.dark)}
            sub={t('nuovo.va_in', { n: into || t('nuovo.nuovo') })}
          >
            {source.name}
          </Title>
        ) : (
          <Title
            sub={t(
              list.from === 'photo' && parts.some((p) => p.all) ? 'nuovo.ore_corso' : 'nuovo.togli',
            )}
          >
            {parts.length === 1 ? t('nuovo.trovata_1') : t('nuovo.trovate_n', { n: parts.length })}
          </Title>
        )}
        {source ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: c.t3, fontSize: 13.5, fontWeight: '700' }}>
              {t('nuovo.che_copiare')}
            </Text>
            <Text testID="new-ticks-n" style={{ color: c.t, fontSize: 13.5, fontWeight: '700' }}>
              {t('nuovo.n_di_m', { n, m: parts.length })}
            </Text>
          </View>
        ) : null}
        <View style={{ paddingTop: 4 }}>
          {parts.map((p, i) => {
            const seen = copied(p, rules);
            const big = p.level === 1;
            return (
              <Pressable
                key={i}
                testID={`new-tick-${i}`}
                accessibilityRole="checkbox"
                accessibilityLabel={p.name}
                accessibilityState={{ checked: on[i] }}
                onPress={() => {
                  haptic.select();
                  onChange({ ...list, on: tick(parts, on, i) });
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: big ? 47 : 42,
                  paddingLeft: (p.level - 1) * 26,
                }}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 12,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderWidth: on[i] ? 0 : 2.5,
                    borderColor: c.t3,
                    backgroundColor: on[i] ? full : 'transparent',
                  }}
                >
                  {on[i] ? <PjGlyph name="ok" color="#fff" size={14} width={3.8} /> : null}
                </View>
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: big ? nameColor(p.color ?? color, c.dark) : c.t,
                    opacity: on[i] ? 1 : 0.42,
                    fontSize: big ? 23 : 18,
                    fontWeight: big ? '800' : '700',
                    letterSpacing: big ? -1.03 : -0.36,
                  }}
                >
                  {p.name}
                </Text>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                    opacity: on[i] ? 1 : 0.42,
                  }}
                >
                  <DateAndTimes
                    date={seen.date ? shortDate(seen.date, i18n.language) : null}
                    detail={times(seen)}
                  />
                </View>
              </Pressable>
            );
          })}
        </View>
        {switches.length ? (
          <View style={{ marginTop: 10, paddingTop: 6, borderTopWidth: 1, borderTopColor: c.line }}>
            {switches.map((s) => (
              <View
                key={s.key}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}
              >
                <Text style={{ flex: 1, color: c.t, fontSize: 17, fontWeight: '700' }}>
                  {s.label}
                </Text>
                <Switch
                  testID={`new-copy-${s.key}`}
                  accessibilityLabel={s.label}
                  value={rules[s.key]}
                  onValueChange={(v) => onChange({ ...list, rules: { ...rules, [s.key]: v } })}
                  trackColor={{ true: full }}
                />
              </View>
            ))}
          </View>
        ) : null}
      </WritingScroll>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: bottom + 16 }}>
        <BigButton
          testID="new-ticks-add"
          label={n === 1 ? t('nuovo.aggiungi_1') : t('nuovo.aggiungi_n', { n })}
          color={full}
          off={!n}
          onPress={onAdd}
        />
      </View>
    </>
  );
}

function BigButton({
  testID,
  label,
  color,
  off,
  onPress,
}: {
  testID: string;
  label: string;
  color: string;
  off?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!off }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 58,
        paddingHorizontal: 22,
        borderRadius: 29,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: color,
        opacity: off ? 0.4 : pressed ? 0.8 : 1,
      })}
    >
      <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

/* ---------------- paste ---------------- */

export function PastePage({ value, onChange }: { value: string; onChange: (s: string) => void }) {
  const c = useNv();
  const { t } = useTranslation();
  return (
    <View style={{ flex: 1, paddingHorizontal: 20, paddingBottom: 10 }}>
      <TextInput
        testID="new-paste"
        accessibilityLabel={t('nuovo.incolla')}
        autoFocus
        multiline
        spellCheck={false}
        value={value}
        onChangeText={onChange}
        placeholder={t('nuovo.incolla_ph')}
        placeholderTextColor={`${c.t3}99`}
        textAlignVertical="top"
        style={{
          flex: 1,
          paddingTop: 6,
          color: c.t,
          fontSize: 19,
          lineHeight: 33,
          fontWeight: '600',
        }}
      />
      <Text
        style={{ marginTop: 10, color: c.t3, fontSize: 14.5, lineHeight: 21, fontWeight: '600' }}
      >
        {t('nuovo.incolla_aiuto')}
      </Text>
    </View>
  );
}

/* ---------------- photo ---------------- */

function Photos({ uris }: { uris: string[] }) {
  const { width, height } = useWindowDimensions();
  const one = uris.length === 1;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, marginHorizontal: -20, marginTop: 6, marginBottom: 12 }}
      contentContainerStyle={{
        flexGrow: 1,
        gap: 10,
        paddingHorizontal: 20,
        justifyContent: one ? 'center' : 'flex-start',
      }}
    >
      {uris.map((u) => (
        <Image
          key={u}
          source={{ uri: u }}
          resizeMode={one ? 'contain' : 'cover'}
          accessibilityIgnoresInvertColors
          style={{
            width: one ? Math.min(width, 620) - 40 : 190,
            height: Math.min(270, height * 0.34),
            borderRadius: 12,
          }}
        />
      ))}
    </ScrollView>
  );
}

/** The photo while it is read, or why it could not be. */
export function PhotoPage({
  uris,
  problem,
  color,
  onAgain,
}: {
  uris: string[];
  problem: string | null;
  color: string;
  onAgain: () => void;
}) {
  const c = useNv();
  const { t } = useTranslation();
  let under: ReactNode = (
    <>
      <ActivityIndicator color={nameColor(color, c.dark)} />
      <Text
        testID="new-photo-reading"
        style={{ color: c.t2, fontSize: 16, fontWeight: '600', textAlign: 'center' }}
      >
        {t('nuovo.leggo')}
      </Text>
    </>
  );
  if (problem)
    under = (
      <>
        <Text
          testID="new-photo-problem"
          style={{ color: c.t2, fontSize: 16, fontWeight: '600', textAlign: 'center' }}
        >
          {problem}
        </Text>
        <BigButton
          testID="new-photo-again"
          label={t('nuovo.altra_foto')}
          color={tint(color).full}
          onPress={onAgain}
        />
      </>
    );
  return (
    <WritingScroll style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 20 }}>
      <Photos uris={uris} />
      <View style={{ alignItems: 'center', gap: 14, paddingVertical: 24 }}>{under}</View>
    </WritingScroll>
  );
}
