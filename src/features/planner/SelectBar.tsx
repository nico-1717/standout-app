import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import { shiftedView } from './bulk';
import { hoursText } from './dayProjects';
import type { EventView } from './events';
import { longHex, type PlannerTheme } from './plannerTheme';
import type { Calendar, Category } from './repo';
import { SelectField, SheetGlyph, type SheetIcon } from './sheetUi';

/** Di quanto si sposta a ogni tocco. */
const STEPS = [5, 10, 15, 30, 60];
const NONE = '__none';

/**
 * La barra della selezione: si tiene premuto un evento per cominciare, poi si toccano gli altri. Nel calendario si spostano
 * di giorno, cambiano calendario o categoria, passano al planner; nel planner si anticipano o si posticipano (il nuovo orario
 * si vede subito nella pagina e si salva con «Fine»), cambiano giorno o categoria, passano al calendario, si spuntano.
 */
export function SelectBar(p: {
  pt: PlannerTheme;
  inPlanner: boolean;
  picked: EventView[];
  /** minuti di anticipo (−) o ritardo (+) non ancora salvati */
  shift: number;
  onShift: (minutes: number) => void;
  allLabel: string;
  onAll: () => void;
  onDone: () => void;
  onDays: (days: number) => void;
  onPickDay: () => void;
  calendars: Calendar[];
  onCalendar: (uuid: string) => void;
  categories: Category[];
  onCategory: (uuid: string | null) => void;
  /** al planner, o al calendario */
  onSwap: () => void;
  onTick: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const { pt, picked } = p;
  const [open, setOpen] = useState<'days' | 'step' | null>(null);
  const [step, setStep] = useState(15);
  const bg = pt.dark ? mix(pt.ink, pt.card, 0.07) : pt.card;
  const field = pt.dark ? mix(pt.ink, pt.card, 0.16) : pt.paper2;
  const on = pt.dark ? mix(pt.ink, pt.card, 0.36) : mix(pt.ink, pt.card, 0.12);
  const none = picked.length === 0;
  // una routine chiusa è una cosa sola, anche se i suoi passaggi sono tanti
  const count = new Set(
    picked.map((e) => (e.routineGroup && e.routineCollapsed ? e.routineGroup : e.uid)),
  ).size;
  const timed = picked.filter((e) => !e.allDay && !e.multiday);

  const face = (icon: SheetIcon, label: string, color = pt.ink, lit = false): ReactNode => (
    <View style={{ alignItems: 'center', gap: 6 }}>
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: lit ? on : field,
        }}
      >
        <SheetGlyph name={icon} color={color} size={21} stroke={1.9} />
      </View>
      <Text
        numberOfLines={1}
        adjustsFontSizeToFit
        style={{ color, fontSize: 11.5, fontWeight: '500', fontFamily: pt.sans }}
      >
        {label}
      </Text>
    </View>
  );
  const action = (
    id: string,
    icon: SheetIcon,
    label: string,
    onPress: () => void,
    opts: { color?: string; lit?: boolean } = {},
  ) => (
    <Pressable
      key={id}
      testID={`select-${id}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={none}
      onPress={onPress}
      style={{ flex: 1 }}
    >
      {face(icon, label, opts.color, opts.lit)}
    </Pressable>
  );
  const choose = (
    id: string,
    icon: SheetIcon,
    label: string,
    options: { id: string; label: string; dot?: string }[],
    value: string,
    onPick: (v: string) => void,
  ) => (
    <View key={id} style={{ flex: 1 }}>
      <SelectField
        pt={pt}
        testID={`select-${id}`}
        title={label}
        value={value}
        options={options}
        onChange={onPick}
        trigger={(show) => (
          <Pressable
            testID={`select-${id}`}
            accessibilityRole="button"
            accessibilityLabel={label}
            disabled={none}
            onPress={show}
          >
            {face(icon, label)}
          </Pressable>
        )}
      />
    </View>
  );
  const same = <T,>(of: (e: EventView) => T): T | null =>
    picked.length && picked.every((e) => of(e) === of(picked[0]!)) ? of(picked[0]!) : null;
  const byName = <T extends { name: string }>(list: T[]) =>
    [...list].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const days = action(
    'days',
    'goto',
    t(p.inPlanner ? 'planner.sel_altro_giorno' : 'planner.sel_sposta'),
    () => setOpen(open === 'days' ? null : 'days'),
    { lit: open === 'days' },
  );
  const category = choose(
    'category',
    'tag',
    t('planner.categoria'),
    [
      { id: NONE, label: t('planner.nessuna') },
      ...byName(p.categories).map((c) => ({
        id: c.uuid,
        label: c.name,
        dot: longHex(c.color, pt.accent),
      })),
    ],
    same((e) => e.categoryUuid) ?? '',
    (v) => p.onCategory(v === NONE ? null : v),
  );
  const erase = action('delete', 'trash', t('planner.elimina'), p.onDelete, {
    color: pt.dark ? '#FF8A80' : '#B4463F',
  });

  const pill = (id: string, label: string, onPress: () => void, lit = false) => (
    <Pressable
      key={id}
      testID={`select-${id}`}
      accessibilityRole="button"
      onPress={onPress}
      style={{
        flex: 1,
        alignItems: 'center',
        paddingVertical: 8,
        borderRadius: 16,
        backgroundColor: lit ? on : bg,
      }}
    >
      <Text
        numberOfLines={1}
        style={{ color: pt.ink, fontSize: 13, fontWeight: '600', fontFamily: pt.sans }}
      >
        {label}
      </Text>
    </Pressable>
  );
  const strip = (children: ReactNode) => (
    <View
      style={{
        flexDirection: 'row',
        gap: 5,
        padding: 6,
        marginHorizontal: 16,
        borderRadius: 21,
        backgroundColor: field,
      }}
    >
      {children}
    </View>
  );
  const arrow = (dir: -1 | 1) => {
    const lit = p.shift !== 0 && Math.sign(p.shift) === dir;
    return (
      <Pressable
        testID={dir < 0 ? 'select-earlier' : 'select-later'}
        accessibilityRole="button"
        accessibilityLabel={t(dir < 0 ? 'planner.sel_prima' : 'planner.sel_dopo', {
          n: hoursText(step, t),
        })}
        disabled={!timed.length}
        onPress={() => p.onShift(p.shift + dir * step)}
        style={({ pressed }) => ({
          width: 58,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: lit ? pt.accent : on,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        })}
      >
        <View style={{ transform: [{ rotate: dir < 0 ? '90deg' : '-90deg' }] }}>
          <SheetGlyph name="chevron" color={lit ? pt.onAccent : pt.ink} size={20} stroke={2.6} />
        </View>
      </Pressable>
    );
  };
  const preview = timed
    .slice(0, 2)
    .map((e) => `${e.title} ${shiftedView(e, p.shift).start}`)
    .join(' · ');

  return (
    <View
      testID="select-bar"
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingTop: 14,
        paddingBottom: 16,
        gap: 13,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        backgroundColor: bg,
        boxShadow: pt.dark ? '0 -14px 40px rgba(0,0,0,.6)' : '0 -10px 34px rgba(0,0,0,.16)',
        zIndex: 60,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, paddingHorizontal: 18 }}>
        <Text
          testID="select-count"
          numberOfLines={1}
          style={{
            flex: 1,
            color: pt.ink,
            fontSize: 19,
            fontWeight: '700',
            letterSpacing: -0.5,
            fontFamily: pt.sans,
          }}
        >
          {none
            ? t('planner.sel_tocca')
            : t(count === 1 ? 'planner.sel_uno' : 'planner.sel_n', { n: count })}
        </Text>
        <Pressable testID="select-all" accessibilityRole="button" hitSlop={10} onPress={p.onAll}>
          <Text
            style={{ color: pt.accentInk, fontSize: 14, fontWeight: '500', fontFamily: pt.sans }}
          >
            {p.allLabel}
          </Text>
        </Pressable>
        <Pressable testID="select-done" accessibilityRole="button" hitSlop={10} onPress={p.onDone}>
          <Text
            style={{ color: pt.accentInk, fontSize: 15, fontWeight: '600', fontFamily: pt.sans }}
          >
            {t('comune.fine')}
          </Text>
        </Pressable>
      </View>

      {p.inPlanner ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            padding: 4,
            marginHorizontal: 16,
            borderRadius: 24,
            backgroundColor: field,
            opacity: timed.length ? 1 : 0.5,
          }}
        >
          {arrow(-1)}
          <Pressable
            testID="select-step"
            accessibilityRole="button"
            onPress={() => setOpen(open === 'step' ? null : 'step')}
            style={{ flex: 1, alignItems: 'center' }}
          >
            <Text
              style={{
                color: pt.ink,
                fontSize: 17,
                fontWeight: '700',
                letterSpacing: -0.3,
                fontFamily: pt.sans,
              }}
            >
              {p.shift
                ? t(p.shift < 0 ? 'planner.sel_prima' : 'planner.sel_dopo', {
                    n: hoursText(Math.abs(p.shift), t),
                  })
                : t('planner.sel_prima_o_dopo')}
            </Text>
            <Text
              numberOfLines={1}
              style={{ color: pt.ink3, fontSize: 11.5, fontWeight: '500', fontFamily: pt.sans }}
            >
              {p.shift && preview
                ? preview
                : t('planner.sel_ogni_tocco', { n: hoursText(step, t) })}
            </Text>
          </Pressable>
          {arrow(1)}
        </View>
      ) : null}
      {p.inPlanner && open === 'step'
        ? strip(
            STEPS.map((s) =>
              pill(
                `step-${s}`,
                hoursText(s, t),
                () => {
                  setStep(s);
                  setOpen(null);
                },
                s === step,
              ),
            ),
          )
        : null}

      <View style={{ flexDirection: 'row', paddingHorizontal: 8, opacity: none ? 0.45 : 1 }}>
        {p.inPlanner
          ? [
              days,
              category,
              action('swap', 'calendar', t('planner.sel_al_calendario'), p.onSwap),
              action('tick', 'check', t('planner.sel_fatto'), p.onTick),
              erase,
            ]
          : [
              days,
              choose(
                'calendar',
                'calendar',
                t('planner.calendario'),
                byName(p.calendars).map((c) => ({
                  id: c.uuid,
                  label: c.name,
                  dot: c.color ?? pt.accent,
                })),
                same((e) => e.calendarUuid) ?? '',
                p.onCalendar,
              ),
              category,
              action('swap', 'lines', t('planner.sel_al_planner'), p.onSwap),
              erase,
            ]}
      </View>

      {open === 'days' && !none
        ? strip([
            pill('back', t('planner.sel_meno_giorno'), () => p.onDays(-1)),
            pill('next', t('planner.sel_piu_giorno'), () => p.onDays(1)),
            pill('week', t('planner.sel_piu_settimana'), () => p.onDays(7)),
            pill('pick', t('planner.sel_scegli_giorno'), p.onPickDay),
          ])
        : null}
    </View>
  );
}
