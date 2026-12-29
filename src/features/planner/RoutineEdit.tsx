import { useMemo, useState } from 'react';
import { Alert, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { reorderKeys, ReorderList } from '@/ui/ReorderList';

import { ColorRow } from './ColorRow';
import { addDaysIso } from './dates';
import { hoursText } from './dayProjects';
import { EVENT_COLORS } from './eventColors';
import { longHex, sheetTheme, type PlannerTheme } from './plannerTheme';
import type { PlannerRepo } from './repo';
import {
  clockPlus,
  FIRST_START,
  stepMinutes,
  stepsFromDays,
  totalOf,
  type RoutineCard,
} from './routineFacts';
import { StepBar } from './RoutineParts';
import { DeleteRow, Field, SheetGlyph } from './sheetUi';
import { TintSheet } from './TintSheet';

const ROW_H = 52;
const MAX_STEPS = 40;
/** quanti giorni indietro si guarda per proporre dei passaggi */
const DAYS_BACK = 21;

interface Row {
  key: string;
  name: string;
  /** scritti: vuoto mentre si cancella */
  minutes: string;
}

const minutesIn = (r: Row) => Math.min(1440, Math.max(1, Number(r.minutes) || 5));

/** Una routine nuova o da cambiare: il nome, il colore e i passaggi con i minuti (si trascinano per l'ordine). */
export function RoutineEdit(p: {
  page: PlannerTheme;
  repo: PlannerRepo;
  today: string;
  /** null = una routine nuova */
  card: RoutineCard | null;
  onClose: () => void;
  /** l'uuid di quella salvata, null se è stata tolta */
  onSaved: (uuid: string | null) => void;
}) {
  const { t } = useTranslation();
  const { card, repo, today } = p;
  const [name, setName] = useState(card?.routine.name ?? '');
  const [color, setColor] = useState(() =>
    longHex(card?.routine.color ?? EVENT_COLORS[2]!.hex, EVENT_COLORS[2]!.hex),
  );
  const [rows, setRows] = useState<Row[]>(() =>
    card?.steps.length
      ? card.steps.map((s, i) => ({ key: `s${i}`, name: s.name, minutes: String(s.minutes) }))
      : [{ key: 's0', name: '', minutes: '10' }],
  );
  const [nextKey, setNextKey] = useState(card?.steps.length ?? 1);
  // il passaggio che si sta scrivendo: al posto della maniglia ha il cestino
  const [writing, setWriting] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [holding, setHolding] = useState(false);
  const [barW, setBarW] = useState(0);
  const pt = useMemo(() => sheetTheme(p.page, color), [p.page, color]);
  const recent = useMemo(
    () => repo.visibleEventsInRange(addDaysIso(today, -DAYS_BACK), today),
    [repo, today],
  );
  const taken = new Set(rows.map((r) => r.name.trim().toLowerCase()));
  const ideas = stepsFromDays(recent, taken);

  const patch = (key: string, c: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...c } : r)));
  const add = (step: { name: string; minutes: number }) => {
    if (rows.length >= MAX_STEPS) return;
    const key = `s${nextKey}`;
    const row: Row = { key, name: step.name, minutes: String(step.minutes) };
    setNextKey(nextKey + 1);
    // la prima riga, ancora vuota, lascia il posto a quella proposta
    setRows((list) => [...(step.name ? list.filter((r) => r.name.trim()) : list), row]);
    if (!step.name) setFresh(key);
  };
  const save = () => {
    const id = repo.saveRoutine({
      uuid: card?.routine.uuid,
      name,
      color,
      items: rows.map((r) => ({ name: r.name, minutes: minutesIn(r) })),
    });
    if (id === null) Alert.alert(t('planner.non_salvata'), t('api.serve_nome_routine'));
    else p.onSaved(id);
  };
  const remove = () =>
    Alert.alert(t('planner.elimino_nome', { nome: card!.routine.name }), undefined, [
      { text: t('comune.annulla'), style: 'cancel' },
      {
        text: t('planner.elimina'),
        style: 'destructive',
        onPress: () => {
          repo.removeRoutine(card!.routine.uuid);
          p.onSaved(null);
        },
      },
    ]);

  const start = card?.start ?? FIRST_START;
  const steps = rows.map((r) => ({ name: r.name.trim(), minutes: minutesIn(r) }));
  const total = totalOf(steps);
  const text = { color: pt.ink, fontFamily: pt.sans } as const;
  const under = { color: pt.ink2, fontSize: 13, fontWeight: '500', fontFamily: pt.sans } as const;
  const bump = (r: Row, up: boolean) => {
    haptic.select();
    patch(r.key, { minutes: String(stepMinutes(minutesIn(r), up)) });
  };

  return (
    <TintSheet
      pt={pt}
      id="routine"
      kicker={card ? t('planner.rout_una') : t('planner.nuova_routine')}
      onSave={save}
      onClose={p.onClose}
      still={holding}
      name={{
        value: name,
        placeholder: t('planner.cal_nome'),
        onChange: setName,
        focus: !card,
      }}
      side={<View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: color }} />}
    >
      <View style={{ marginBottom: 20 }}>
        <ColorRow pt={pt} edge={pt.sheet} value={color} onChange={setColor} />
      </View>
      <View
        onLayout={(e) => setBarW(e.nativeEvent.layout.width)}
        style={{ marginBottom: 22, gap: 6 }}
      >
        <StepBar pt={pt} color={color} steps={steps} height={30} width={barW} />
        <View
          style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 }}
        >
          <Text style={under}>{start}</Text>
          <Text testID="routine-total" style={under}>
            {hoursText(total, t)}
          </Text>
          <Text style={under}>{clockPlus(start, total)}</Text>
        </View>
      </View>

      <Field pt={pt} gap={22} label={t('planner.passaggi')} labelColor={pt.label}>
        <ReorderList
          items={rows}
          rowHeight={ROW_H}
          gap={7}
          gripColor={pt.ink3}
          onHold={setHolding}
          onReorder={(from, to) => setRows((list) => reorderKeys(list, from, to))}
          renderRow={(r, grip) => {
            const i = rows.indexOf(r);
            return (
              <View
                style={{
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingRight: 6,
                  borderRadius: 16,
                  backgroundColor: pt.fill,
                  borderWidth: 0.5,
                  borderColor: pt.hair,
                }}
              >
                {writing === r.key && rows.length > 1 ? (
                  <Pressable
                    testID={`step-del-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('planner.elimina')}
                    onPress={() => {
                      setWriting(null);
                      setRows((list) => list.filter((x) => x.key !== r.key));
                    }}
                    style={{
                      width: 44,
                      height: 44,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <SheetGlyph name="trash" color={pt.ink} size={18} />
                  </Pressable>
                ) : (
                  grip
                )}
                <TextInput
                  testID={`step-name-${i}`}
                  value={r.name}
                  autoFocus={fresh === r.key}
                  onFocus={() => setWriting(r.key)}
                  onBlur={() => setWriting((w) => (w === r.key ? null : w))}
                  onChangeText={(v) => patch(r.key, { name: v })}
                  onSubmitEditing={() => {
                    if (i === rows.length - 1 && r.name.trim()) add({ name: '', minutes: 10 });
                  }}
                  submitBehavior="submit"
                  placeholder={t('planner.passaggio')}
                  placeholderTextColor={pt.ink3}
                  maxLength={120}
                  maxFontSizeMultiplier={1.2}
                  style={{
                    ...text,
                    flex: 1,
                    minWidth: 0,
                    paddingVertical: 6,
                    fontSize: 16,
                    fontWeight: '600',
                    letterSpacing: -0.3,
                  }}
                />
                <View
                  style={{
                    height: 38,
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderRadius: 19,
                    backgroundColor: pt.sheet,
                  }}
                >
                  <Bump id={`step-less-${i}`} pt={pt} sign="−" onPress={() => bump(r, false)} />
                  <TextInput
                    testID={`step-min-${i}`}
                    accessibilityLabel={t('planner.durata')}
                    value={r.minutes}
                    keyboardType="number-pad"
                    selectTextOnFocus
                    maxLength={4}
                    maxFontSizeMultiplier={1.1}
                    onChangeText={(v) => patch(r.key, { minutes: v.replace(/\D/g, '') })}
                    onBlur={() => patch(r.key, { minutes: String(minutesIn(r)) })}
                    style={{
                      ...text,
                      width: r.minutes.length > 2 ? 32 : 23,
                      padding: 0,
                      textAlign: 'right',
                      fontSize: 14.5,
                      fontWeight: '600',
                      fontVariant: ['tabular-nums'],
                    }}
                  />
                  <Text
                    maxFontSizeMultiplier={1.1}
                    style={{ ...text, marginLeft: 4, fontSize: 14.5, fontWeight: '600' }}
                  >
                    min
                  </Text>
                  <Bump id={`step-more-${i}`} pt={pt} sign="+" onPress={() => bump(r, true)} />
                </View>
              </View>
            );
          }}
        />
        {rows.length < MAX_STEPS ? (
          <Pressable
            testID="step-add"
            accessibilityRole="button"
            onPress={() => add({ name: '', minutes: 10 })}
            style={{
              height: 48,
              marginTop: 7,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
              paddingHorizontal: 14,
              borderRadius: 16,
              borderWidth: 1.2,
              borderColor: pt.fillOn,
            }}
          >
            <SheetGlyph name="plus" color={pt.ink2} size={17} stroke={2.2} />
            <Text style={{ color: pt.ink2, fontSize: 16, fontWeight: '500', fontFamily: pt.sans }}>
              {t('planner.aggiungi_passaggio')}
            </Text>
          </Pressable>
        ) : null}
      </Field>

      {ideas.length ? (
        <Field pt={pt} gap={22} label={t('planner.rout_dai_giorni')} labelColor={pt.label}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ideas.map((s) => (
              <Pressable
                key={s.name}
                testID={`step-idea-${s.name}`}
                accessibilityRole="button"
                onPress={() => add(s)}
                style={{
                  height: 36,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  paddingHorizontal: 14,
                  borderRadius: 18,
                  backgroundColor: pt.fill,
                }}
              >
                <SheetGlyph name="plus" color={pt.ink2} size={12} stroke={2.6} />
                <Text style={{ ...text, fontSize: 14.5, fontWeight: '500' }}>{s.name}</Text>
              </Pressable>
            ))}
          </View>
        </Field>
      ) : null}
      {card ? <DeleteRow pt={pt} testID="routine-delete" onPress={remove} /> : null}
    </TintSheet>
  );
}

function Bump(p: { id: string; pt: PlannerTheme; sign: string; onPress: () => void }) {
  return (
    <Pressable
      testID={p.id}
      accessibilityRole="button"
      accessibilityLabel={p.sign}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={p.onPress}
      style={({ pressed }) => ({
        width: 35,
        height: 38,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.5 : 1,
      })}
    >
      <Text
        maxFontSizeMultiplier={1}
        style={{ color: p.pt.ink2, fontSize: 20, lineHeight: 24, fontWeight: '500' }}
      >
        {p.sign}
      </Text>
    </Pressable>
  );
}
