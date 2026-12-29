import { useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import type { Contact } from './book';
import { DayIcon, RoundIcon } from './DateMarks';
import { dayOfMonth, daysBetween, monthOf, weekdayOf } from './dates';
import { hoursText } from './dayProjects';
import {
  ageOn,
  DATE_SORTS,
  pickRange,
  remindChoices,
  sortOf,
  tripWeeks,
  type BirthdayNotes,
  type DateSort,
  type TripKind,
} from './kinds';
import type { DayIconName } from './looks';
import { Pick } from './Pick';
import type { UntilThen } from './planTools';
import { Field, fieldBox, SelectField, SheetGlyph, Toggle, type SheetIcon } from './sheetUi';
import type { TintTheme } from './TintSheet';

const BIG = { fontSize: 38, fontWeight: '700', letterSpacing: -1.8, lineHeight: 44 } as const;

/** «fra 6 giorni», «oggi», «domani», o niente per una data passata. */
export function inDays(
  date: string,
  today: string,
  t: (k: string, o?: Record<string, unknown>) => string,
) {
  const n = daysBetween(today, date);
  if (n < 0) return '';
  return n === 0
    ? t('comune.oggi').toLowerCase()
    : n === 1
      ? t('comune.domani').toLowerCase()
      : t('planner.fra_n_giorni', { n });
}

/** Un valore scritto in grande con la sua etichetta sopra e una nota sotto. */
function Big(p: { pt: TintTheme; label: string; note?: string; children: ReactNode }) {
  const small = { color: p.pt.label, fontWeight: '500', fontFamily: p.pt.sans } as const;
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Text style={{ ...small, fontSize: 12.5 }}>{p.label}</Text>
      {p.children}
      <Text numberOfLines={1} style={{ ...small, fontSize: 14, lineHeight: 22 }}>
        {p.note ?? ' '}
      </Text>
    </View>
  );
}

function BigDate(p: { pt: TintTheme; id: string; value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const month = t(`planner.mese_${monthOf(p.value)}`).slice(0, 3);
  return (
    <Pick
      pt={p.pt}
      kind="date"
      testID={p.id}
      value={p.value}
      text={`${dayOfMonth(p.value)} ${month}`}
      plain={BIG}
      onChange={(v) => v && p.onChange(v)}
    />
  );
}

/** Una riga alta: il segno, il nome e a destra il valore o un interruttore. */
export function KindRow(p: {
  pt: TintTheme;
  icon: SheetIcon | 'flag' | 'moon';
  label: string;
  children: ReactNode;
}) {
  const { pt } = p;
  return (
    <View
      style={[
        fieldBox(pt),
        {
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingLeft: 14,
          paddingRight: 12,
          marginBottom: 8,
        },
      ]}
    >
      {p.icon === 'flag' || p.icon === 'moon' ? (
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
          <Path
            d={
              p.icon === 'flag'
                ? 'M5 21V4c4-1.800 7 2 13.500 0v9.500c-6.500 2-9.500-1.800-13.500 0'
                : 'M20 14.500A8.500 8.500 0 019.500 4a8.500 8.500 0 1010.500 10.500z'
            }
            stroke={pt.ink2}
            strokeWidth={1.8}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </Svg>
      ) : (
        <SheetGlyph name={p.icon} color={pt.ink2} size={18} />
      )}
      <Text
        style={{ flex: 1, color: pt.ink, fontSize: 15.5, fontWeight: '500', fontFamily: pt.sans }}
      >
        {p.label}
      </Text>
      {p.children}
    </View>
  );
}

function Chip(p: {
  pt: TintTheme;
  id: string;
  label: string;
  on: boolean;
  icon?: DayIconName;
  grow?: boolean;
  role?: 'radio' | 'checkbox';
  onPress: () => void;
}) {
  const { pt } = p;
  const role = p.role ?? 'radio';
  return (
    <Pressable
      testID={p.id}
      accessibilityRole={role}
      accessibilityState={role === 'radio' ? { selected: p.on } : { checked: p.on }}
      onPress={() => {
        haptic.select();
        p.onPress();
      }}
      style={({ pressed }) => ({
        height: 40,
        flexGrow: p.grow ? 1 : 0,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        paddingHorizontal: 14,
        borderRadius: 20,
        backgroundColor: p.on ? pt.fillOn : pt.fill,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      {p.icon ? <DayIcon name={p.icon} color={p.on ? pt.ink : pt.ink2} size={15} /> : null}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
        style={{
          color: p.on ? pt.ink : pt.ink2,
          fontSize: 14.5,
          fontWeight: p.on ? '600' : '500',
          fontFamily: pt.sans,
        }}
      >
        {p.label}
      </Text>
    </Pressable>
  );
}

/** Gli avvisi: se ne accende più di uno. Se il telefono non li mostra lo si dice qui, con il modo di accenderli. */
function Remind(p: {
  pt: TintTheme;
  allDay: boolean;
  value: number[];
  /** il regalo accanto a quello di una settimana prima */
  gift?: boolean;
  onChange: (v: number[]) => void;
  /** gli avvisi degli eventi sono spenti su questo telefono: li accende */
  onTurnOn: (() => void) | null;
}) {
  const { t } = useTranslation();
  const { pt, value } = p;
  const label: Record<number, string> = {
    0: t('planner.avv_mattina'),
    60: t('planner.un_ora_prima'),
    1440: t('planner.un_giorno_prima'),
    10080: t('planner.avv_settimana'),
  };
  const minutes = [...new Set([...remindChoices(p.allDay), ...value])].sort((a, b) => a - b);
  return (
    <Field pt={pt} gap={20} label={t('planner.avv_ricordamelo')} labelColor={pt.label}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {minutes.map((m) => (
          <Chip
            key={m}
            pt={pt}
            role="checkbox"
            id={`remind-${m}`}
            icon={p.gift && m === 10080 ? 'gift' : undefined}
            label={label[m] ?? t('planner.avv_minuti', { n: m })}
            on={value.includes(m)}
            onPress={() =>
              p.onChange(value.includes(m) ? value.filter((x) => x !== m) : [...value, m])
            }
          />
        ))}
      </View>
      {value.length && p.onTurnOn ? (
        <Pressable
          testID="remind-turn-on"
          accessibilityRole="button"
          onPress={p.onTurnOn}
          style={{ paddingTop: 10, paddingHorizontal: 2 }}
        >
          <Text style={{ color: pt.ink2, fontSize: 13, lineHeight: 18, fontFamily: pt.sans }}>
            {t('planner.avv_spenti')}{' '}
            <Text style={{ color: pt.accentInk, fontWeight: '600' }}>
              {t('planner.avv_accendi')}
            </Text>
          </Text>
        </Pressable>
      ) : null}
    </Field>
  );
}

interface Common {
  pt: TintTheme;
  /** il colore pieno di questo tipo: gli interruttori accesi */
  tone: string;
  today: string;
  date: string;
  reminders: number[];
  onReminders: (v: number[]) => void;
  onTurnOn: (() => void) | null;
}

export function BirthdayForm(
  p: Common & {
    name: string;
    notes: BirthdayNotes;
    yearly: boolean;
    contacts: Contact[];
    onDate: (v: string) => void;
    onNotes: (n: BirthdayNotes) => void;
    onYearly: (on: boolean) => void;
    onPerson: (name: string) => void;
  },
) {
  const { t } = useTranslation();
  const { pt, notes } = p;
  const [idea, setIdea] = useState('');
  const [born, setBorn] = useState(notes.born ? String(notes.born) : '');
  const age = ageOn(notes.born, p.date);
  const people = p.contacts.filter((c) => c.name.trim());
  const person = people.find((c) => c.name.trim().toLowerCase() === p.name.trim().toLowerCase());
  const setGift = (i: number, g: Partial<BirthdayNotes['gifts'][number]> | null) =>
    p.onNotes({
      ...notes,
      gifts: notes.gifts.flatMap((x, j) => (j !== i ? [x] : g ? [{ ...x, ...g }] : [])),
    });
  const addIdea = () => {
    if (idea.trim()) p.onNotes({ ...notes, gifts: [...notes.gifts, { text: idea, done: false }] });
    setIdea('');
  };
  const text = { color: pt.ink, fontFamily: pt.sans } as const;
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 14, marginHorizontal: 2, marginBottom: 20 }}>
        <Big
          pt={pt}
          label={t('planner.kind_giorno')}
          note={[t(`planner.gg_${weekdayOf(p.date)}`), inDays(p.date, p.today, t)]
            .filter(Boolean)
            .join(', ')}
        >
          <BigDate pt={pt} id="birthday-date" value={p.date} onChange={p.onDate} />
        </Big>
        <Big
          pt={pt}
          label={t('planner.anno_di_nascita')}
          note={age ? t('planner.compie_anni', { n: age }) : t('planner.se_lo_sai')}
        >
          <TextInput
            testID="birthday-year"
            accessibilityLabel={t('planner.anno_di_nascita')}
            value={born}
            keyboardType="number-pad"
            maxLength={4}
            selectTextOnFocus
            maxFontSizeMultiplier={1.2}
            placeholder="––––"
            placeholderTextColor={pt.ink3}
            onChangeText={(v) => {
              const clean = v.replace(/\D/g, '');
              setBorn(clean);
              p.onNotes({ ...notes, born: clean.length === 4 ? Number(clean) : null });
            }}
            style={{ ...text, ...BIG, height: 44, padding: 0, fontVariant: ['tabular-nums'] }}
          />
        </Big>
      </View>

      <Remind
        pt={pt}
        allDay
        gift
        value={p.reminders}
        onChange={p.onReminders}
        onTurnOn={p.onTurnOn}
      />

      <Field pt={pt} gap={18} label={t('planner.idee_regalo')} labelColor={pt.label}>
        <View style={[fieldBox(pt), { paddingHorizontal: 13, paddingVertical: 6 }]}>
          {notes.gifts.map((g, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                testID={`gift-box-${i}`}
                accessibilityRole="checkbox"
                accessibilityLabel={g.text}
                accessibilityState={{ checked: g.done }}
                hitSlop={10}
                onPress={() => setGift(i, { done: !g.done })}
                style={{
                  width: 18,
                  height: 18,
                  borderRadius: 5,
                  borderWidth: 1.6,
                  borderColor: pt.ink2,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: g.done ? pt.fillOn : 'transparent',
                }}
              >
                {g.done ? <SheetGlyph name="check" color={pt.ink} size={12} stroke={3} /> : null}
              </Pressable>
              <TextInput
                testID={`gift-${i}`}
                value={g.text}
                maxLength={120}
                onChangeText={(v) => setGift(i, { text: v })}
                onBlur={() => (g.text.trim() ? undefined : setGift(i, null))}
                style={{
                  ...text,
                  flex: 1,
                  paddingVertical: 8,
                  fontSize: 15.5,
                  opacity: g.done ? 0.6 : 1,
                  textDecorationLine: g.done ? 'line-through' : 'none',
                }}
              />
            </View>
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ width: 18, alignItems: 'center' }}>
              <SheetGlyph name="plus" color={pt.ink2} size={15} stroke={2} />
            </View>
            <TextInput
              testID="gift-new"
              value={idea}
              maxLength={120}
              onChangeText={setIdea}
              onSubmitEditing={addIdea}
              onBlur={addIdea}
              submitBehavior="submit"
              placeholder={t('planner.aggiungi_idea')}
              placeholderTextColor={pt.ink3}
              style={{ ...text, flex: 1, paddingVertical: 8, fontSize: 15.5 }}
            />
          </View>
        </View>
      </Field>

      <KindRow pt={pt} icon="repeat" label={t('planner.ogni_anno')}>
        <Toggle
          pt={pt}
          color={p.tone}
          testID="birthday-yearly"
          on={p.yearly}
          onChange={p.onYearly}
        />
      </KindRow>
      {people.length ? (
        <KindRow pt={pt} icon="people" label={t('planner.dalle_persone')}>
          <SelectField
            pt={pt}
            testID="birthday-person"
            title={t('planner.dalle_persone')}
            value={person?.uuid ?? ''}
            options={people.map((c) => ({ id: c.uuid, label: c.name }))}
            onChange={(id) => p.onPerson(people.find((c) => c.uuid === id)!.name)}
            trigger={(open) => (
              <Pressable
                testID="birthday-person"
                accessibilityRole="button"
                onPress={open}
                hitSlop={12}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
              >
                <Text
                  style={{ color: pt.ink, fontSize: 15, fontWeight: '600', fontFamily: pt.sans }}
                >
                  {person?.name ?? ''}
                </Text>
                <SheetGlyph name="chevron" color={pt.ink2} size={14} stroke={2} />
              </Pressable>
            )}
          />
        </KindRow>
      ) : null}
    </>
  );
}

export function TripForm(p: {
  pt: TintTheme;
  tone: string;
  from: string;
  to: string;
  kinds: TripKind[];
  kind: string;
  rest: boolean;
  onRange: (from: string, to: string) => void;
  onKind: (id: string) => void;
  /** null se il calendario dei progetti non c'è */
  onRest: ((on: boolean) => void) | null;
}) {
  const { t } = useTranslation();
  const { pt, from, to } = p;
  const [next, setNext] = useState<'from' | 'to'>('to');
  const n = daysBetween(from, to) + 1;
  const tap = (day: string) => {
    haptic.select();
    const r = pickRange({ from, to, next }, day);
    setNext(r.next);
    p.onRange(r.from, r.to);
  };
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 2 }}>
        <Big pt={pt} label={t('planner.kind_dal')} note={t(`planner.gg_${weekdayOf(from)}`)}>
          <BigDate
            pt={pt}
            id="trip-from"
            value={from}
            onChange={(v) => p.onRange(v, v > to ? v : to)}
          />
        </Big>
        <View style={{ paddingHorizontal: 12 }} pointerEvents="none">
          <SheetGlyph name="next" color={pt.label} size={20} stroke={2} />
        </View>
        <Big pt={pt} label={t('planner.kind_al')} note={t(`planner.gg_${weekdayOf(to)}`)}>
          <BigDate
            pt={pt}
            id="trip-to"
            value={to}
            onChange={(v) => p.onRange(v < from ? v : from, v)}
          />
        </Big>
      </View>
      <View
        style={{
          alignSelf: 'center',
          height: 32,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 16,
          marginVertical: 12,
          borderRadius: 16,
          backgroundColor: pt.fill,
        }}
      >
        <DayIcon name="sun" color={pt.ink2} size={14} />
        <Text
          testID="trip-days"
          style={{ color: pt.ink, fontSize: 14, fontWeight: '600', fontFamily: pt.sans }}
        >
          {n === 1 ? t('planner.viaggio_un_giorno') : t('planner.viaggio_n_giorni', { n })}
        </Text>
      </View>

      <View style={{ gap: 5, marginBottom: 22 }}>
        {tripWeeks(from, to).map((week) => (
          <View key={week[0]} style={{ flexDirection: 'row' }}>
            {week.map((d, i) => {
              const on = d >= from && d <= to;
              const first = d === from || i === 0;
              const last = d === to || i === 6;
              return (
                <Pressable
                  key={d}
                  testID={`trip-day-${d}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${dayOfMonth(d)} ${t(`planner.mese_${monthOf(d)}`)}`}
                  onPress={() => tap(d)}
                  style={{
                    flex: 1,
                    height: 34,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? pt.fillOn : 'transparent',
                    borderTopLeftRadius: on && first ? 17 : 0,
                    borderBottomLeftRadius: on && first ? 17 : 0,
                    borderTopRightRadius: on && last ? 17 : 0,
                    borderBottomRightRadius: on && last ? 17 : 0,
                  }}
                >
                  <Text
                    maxFontSizeMultiplier={1.2}
                    style={{
                      color: on ? pt.ink : pt.ink3,
                      fontSize: 15,
                      fontWeight: on ? '700' : '500',
                      fontFamily: pt.sans,
                    }}
                  >
                    {dayOfMonth(d)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <Field pt={pt} gap={16} label={t('planner.che_viaggio')} labelColor={pt.label}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {p.kinds.map((k) => (
            <Chip
              key={k.id}
              pt={pt}
              grow
              id={`trip-kind-${k.id}`}
              icon={k.icon}
              label={k.name}
              on={k.id === p.kind}
              onPress={() => p.onKind(k.id)}
            />
          ))}
        </View>
      </Field>
      {p.onRest ? (
        <KindRow pt={pt} icon="moon" label={t('planner.riposo_niente_ore')}>
          <Toggle pt={pt} color={p.tone} testID="trip-rest" on={p.rest} onChange={p.onRest} />
        </KindRow>
      ) : null}
    </>
  );
}

export function DateForm(
  p: Common & {
    title: string;
    allDay: boolean;
    start: string;
    end: string;
    project: { name: string; color: string } | null;
    until: UntilThen | null;
    top: boolean;
    onDate: (v: string) => void;
    onStart: (v: string) => void;
    onEnd: (v: string) => void;
    onAllDay: (on: boolean) => void;
    onProject: () => void;
    onSort: (s: DateSort) => void;
    onTop: (on: boolean) => void;
  },
) {
  const { t } = useTranslation();
  const { pt, until } = p;
  // il titolo dice che data è; finché non lo dice vale quella toccata
  const [touched, setTouched] = useState<DateSort | null>(null);
  const named = sortOf(p.title);
  const sort = named === 'other' ? touched : named;
  const left = until ? Math.max(0, until.hours - until.done) : 0;
  const enough = until ? until.free >= left : true;
  const link = { color: pt.ink2, fontSize: 14, fontWeight: '500', fontFamily: pt.sans } as const;
  return (
    <>
      <Pressable
        testID="date-project"
        accessibilityRole="button"
        onPress={p.onProject}
        style={[
          fieldBox(pt),
          {
            height: 48,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 11,
            paddingHorizontal: 13,
            marginBottom: 20,
          },
        ]}
      >
        {p.project ? (
          <View
            style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: p.project.color }}
          />
        ) : (
          <SheetGlyph name="folder" color={pt.ink2} size={17} />
        )}
        <Text
          numberOfLines={1}
          style={{
            flex: 1,
            color: p.project ? pt.ink : pt.ink2,
            fontSize: 16,
            fontWeight: '600',
            fontFamily: pt.sans,
          }}
        >
          {p.project?.name ?? t('planner.scegli_progetto')}
        </Text>
        <SheetGlyph name="chevron" color={pt.ink2} size={15} stroke={2} />
      </Pressable>

      <View style={{ flexDirection: 'row', gap: 14, marginHorizontal: 2, marginBottom: 20 }}>
        <Big
          pt={pt}
          label={t('planner.kind_giorno')}
          note={[t(`planner.gg_${weekdayOf(p.date)}`), inDays(p.date, p.today, t)]
            .filter(Boolean)
            .join(', ')}
        >
          <BigDate pt={pt} id="date-day" value={p.date} onChange={p.onDate} />
        </Big>
        {p.allDay ? (
          <Big pt={pt} label={t('planner.kind_ora')}>
            <Pressable
              testID="date-hour-add"
              accessibilityRole="button"
              onPress={() => p.onAllDay(false)}
              style={{ height: 44, justifyContent: 'center' }}
            >
              <Text style={{ ...link, fontSize: 17, color: pt.ink2 }}>
                ＋ {t('planner.metti_ora')}
              </Text>
            </Pressable>
          </Big>
        ) : (
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: pt.label, fontSize: 12.5, fontWeight: '500' }}>
              {t('planner.kind_ora')}
            </Text>
            <Pick
              pt={pt}
              kind="time"
              testID="date-hour"
              value={p.start}
              plain={BIG}
              onChange={(v) => v && p.onStart(v)}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Pick
                pt={pt}
                kind="time"
                testID="date-end"
                value={p.end}
                text={t('planner.fino_alle', { ora: p.end })}
                plain={{ ...link, color: pt.label, lineHeight: 22 }}
                onChange={(v) => v && p.onEnd(v)}
              />
              <Pressable
                testID="date-hour-remove"
                accessibilityRole="button"
                accessibilityLabel={t('planner.tutto_il_giorno')}
                hitSlop={10}
                onPress={() => p.onAllDay(true)}
              >
                <SheetGlyph name="close" color={pt.ink3} size={13} stroke={2.4} />
              </Pressable>
            </View>
          </View>
        )}
      </View>

      <Field pt={pt} gap={20} label={t('planner.che_cosa_e')} labelColor={pt.label}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {DATE_SORTS.map((s) => (
            <Chip
              key={s.id}
              pt={pt}
              grow
              id={`date-sort-${s.id}`}
              label={t(s.key)}
              on={s.id === (sort ?? 'other')}
              onPress={() => {
                setTouched(s.id);
                p.onSort(s.id);
              }}
            />
          ))}
        </View>
      </Field>

      {until ? (
        <Field pt={pt} gap={20} label={t('planner.fino_ad_allora')} labelColor={pt.label}>
          <View testID="date-until" style={[fieldBox(pt), { padding: 14, gap: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
              <Text
                style={{
                  color: pt.ink,
                  fontSize: 25,
                  fontWeight: '700',
                  letterSpacing: -0.9,
                  fontFamily: pt.sans,
                }}
              >
                {hoursText(left, t)}
              </Text>
              <Text style={{ flex: 1, color: pt.ink2, fontSize: 14, fontFamily: pt.sans }}>
                {t('planner.ancora_da_fare')}
              </Text>
              <Text
                style={{
                  color: enough
                    ? pt.dark
                      ? '#7BE08F'
                      : '#1F8A3B'
                    : pt.dark
                      ? '#FFB4AB'
                      : '#A33D35',
                  fontSize: 14,
                  fontWeight: '600',
                  fontFamily: pt.sans,
                }}
              >
                {t('planner.ore_libere', { ore: hoursText(until.free, t) })}
              </Text>
            </View>
            <View style={{ height: 10, borderRadius: 5, backgroundColor: pt.sheet }}>
              <View
                style={{
                  width: `${Math.min(100, (until.done / until.hours) * 100)}%`,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: p.project?.color ?? pt.accent,
                }}
              />
            </View>
            <Text style={{ color: pt.ink2, fontSize: 13, fontFamily: pt.sans }}>
              {t('planner.fatte_di', {
                fatte: hoursText(until.done, t),
                tot: hoursText(until.hours, t),
              })}
            </Text>
          </View>
        </Field>
      ) : null}

      <Remind
        pt={pt}
        allDay={p.allDay}
        value={p.reminders}
        onChange={p.onReminders}
        onTurnOn={p.onTurnOn}
      />
      <KindRow pt={pt} icon="flag" label={t('planner.bandierina_rossa')}>
        <Toggle pt={pt} color={p.tone} testID="date-top" on={p.top} onChange={p.onTop} />
      </KindRow>
    </>
  );
}

/** Il segno grande accanto al titolo: la torta, il tipo di viaggio, la bandierina. */
export function KindMark(p: {
  pt: TintTheme;
  kind: 'birthday' | 'trip' | 'date';
  icon: DayIconName;
  color: string;
}) {
  if (p.kind !== 'date') return <RoundIcon name={p.icon} color={p.color} size={46} />;
  return (
    <Svg width={52} height={46} viewBox="0 0 52 46">
      <Path d="M0 1.500a1.500 1.500 0 013 0v43a1.500 1.500 0 01-3 0z" fill={p.pt.ink2} />
      <Path d="M3 0H52L44 15L52 30H3Z" fill={p.color} />
    </Svg>
  );
}
