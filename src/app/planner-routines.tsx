import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { dayOfMonth, weekdayOf } from '@/features/planner/dates';
import { hoursText } from '@/features/planner/dayProjects';
import {
  longHex,
  plannerTheme,
  sheetTheme,
  type PlannerTheme,
} from '@/features/planner/plannerTheme';
import { RoutineEdit } from '@/features/planner/RoutineEdit';
import { clockPlus, routineCards, type RoutineCard } from '@/features/planner/routineFacts';
import { ColorButton, RoutineTimes, StepBar, StepColumn } from '@/features/planner/RoutineParts';
import {
  AddButton,
  IconBtn,
  ListHead,
  SheetGlyph,
  SheetPanel,
  TxtBtn,
} from '@/features/planner/sheetUi';
import { localToday } from '@/features/tasks/groups';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';
import { WritingScroll } from '@/ui/keyboard';

/**
 * Le routine: l'elenco, dove si mettono nel giorno con un tocco alla loro ora di solito; toccandone una la si vede da sola
 * (si scorre di lato fra tutte), si sceglie l'ora e la si mette; «Cambia» apre il foglio con il nome e i passaggi.
 */
export default function PlannerRoutines() {
  const th = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const { date: dateParam } = useLocalSearchParams<{ date?: string }>();
  const today = localToday();
  const date =
    typeof dateParam === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today;
  const { services, version, changed, uiStyle, plannerSettings } = useApp();
  const { palette, contrast_level: contrast } = plannerSettings;
  const page = useMemo(
    () => plannerTheme(uiStyle, th, palette, contrast),
    [uiStyle, th, palette, contrast],
  );
  const repo = services?.planner ?? null;
  const [look, setLook] = useState<number | null>(null);
  const [edit, setEdit] = useState<{ card: RoutineCard | null } | null>(null);
  // le ore scelte qui, routine per routine; quella che non c'è comincia alla sua ora di solito
  const [times, setTimes] = useState<Record<string, string>>({});
  const cards = useMemo(() => {
    void version;
    return repo ? routineCards(repo.routines(), repo.routineItems(), repo.routineStarts()) : [];
  }, [repo, version]);
  if (!repo) return null;

  const close = () => router.back();
  const at = (c: RoutineCard) => times[c.routine.uuid] ?? c.start;
  const put = (c: RoutineCard) => {
    if (repo.insertRoutine(c.routine.uuid, date, at(c)) > 0) {
      haptic.tap();
      changed();
      close();
    }
  };
  const seen = look === null ? null : (cards[Math.min(look, cards.length - 1)] ?? null);
  const pt = sheetTheme(page, seen ? longHex(seen.routine.color, page.accent) : null);
  const day = `${t(`planner.gg_${weekdayOf(date)}`)} ${dayOfMonth(date)}`;

  return (
    <SheetPanel
      pt={pt}
      bg={pt.sheet}
      tall
      onBackdrop={close}
      onClose={close}
      head={
        seen ? (
          <>
            <TxtBtn
              pt={pt}
              testID="routine-back"
              label={t('planner.chiudi')}
              onPress={() => setLook(null)}
            />
            <TxtBtn
              pt={pt}
              strong
              testID="routine-change"
              label={t('planner.rout_cambia')}
              onPress={() => setEdit({ card: seen })}
            />
          </>
        ) : (
          <ListHead pt={pt} title={t('planner.routine_t')} done={t('comune.fine')} onDone={close} />
        )
      }
    >
      {seen ? (
        <One
          pt={pt}
          cards={cards}
          index={cards.indexOf(seen)}
          at={at}
          onIndex={setLook}
          onStart={(c, v) => setTimes((x) => ({ ...x, [c.routine.uuid]: v }))}
          onNew={() => setEdit({ card: null })}
          button={t('planner.rout_aggiungi_a', { giorno: day })}
          onPut={put}
        />
      ) : (
        <WritingScroll
          testID="routines-list"
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 6,
            paddingBottom: 44,
            gap: 10,
          }}
        >
          {cards.length ? null : (
            <Text
              testID="routines-empty"
              style={{
                paddingHorizontal: 2,
                paddingBottom: 4,
                color: pt.ink2,
                fontSize: 15,
                lineHeight: 21,
                fontFamily: pt.sans,
              }}
            >
              {t('planner.rout_prima')}
            </Text>
          )}
          {cards.map((c, i) => (
            <Card
              key={c.routine.uuid}
              pt={pt}
              card={c}
              start={at(c)}
              onOpen={() => (c.steps.length ? setLook(i) : setEdit({ card: c }))}
              onPut={() => put(c)}
            />
          ))}
          <View style={{ marginTop: 4 }}>
            <AddButton
              pt={pt}
              testID="routine-new"
              label={t('planner.nuova_routine')}
              onPress={() => setEdit({ card: null })}
            />
          </View>
        </WritingScroll>
      )}
      {edit ? (
        <RoutineEdit
          page={page}
          repo={repo}
          today={today}
          card={edit.card}
          onClose={() => setEdit(null)}
          onSaved={(uuid) => {
            setEdit(null);
            if (uuid === null) setLook(null);
            changed();
          }}
        />
      ) : null}
    </SheetPanel>
  );
}

function Card(p: {
  pt: PlannerTheme;
  card: RoutineCard;
  start: string;
  onOpen: () => void;
  onPut: () => void;
}) {
  const { t } = useTranslation();
  const [w, setW] = useState(0);
  const { card } = p;
  const color = longHex(card.routine.color, p.pt.accent);
  const pt = sheetTheme(p.pt, color);
  const ready = card.steps.length > 0;
  return (
    <Pressable
      testID={`routine-card-${card.routine.uuid}`}
      accessibilityRole="button"
      onPress={p.onOpen}
      style={({ pressed }) => ({
        gap: 14,
        padding: 14,
        borderRadius: 22,
        backgroundColor: pt.sheet,
        borderWidth: 0.5,
        borderColor: pt.hair2,
        transform: [{ scale: pressed ? 0.985 : 1 }],
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            numberOfLines={1}
            style={{
              color: pt.ink,
              fontSize: 19,
              fontWeight: '700',
              letterSpacing: -0.6,
              fontFamily: pt.sans,
            }}
          >
            {card.routine.name}
          </Text>
          <Text
            numberOfLines={1}
            style={{ marginTop: 2, color: pt.label, fontSize: 13.5, fontFamily: pt.sans }}
          >
            {ready
              ? `${p.start} → ${clockPlus(p.start, card.total)} · ${hoursText(card.total, t)}`
              : t('planner.rout_senza_passi')}
          </Text>
        </View>
        {ready ? (
          <ColorButton
            pt={pt}
            small
            color={color}
            testID={`routine-insert-${card.routine.uuid}`}
            label={t('planner.rout_aggiungi')}
            onPress={p.onPut}
          />
        ) : null}
      </View>
      {ready ? (
        <View onLayout={(e) => setW(e.nativeEvent.layout.width)}>
          <StepBar pt={pt} color={color} steps={card.steps} width={w} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** Una routine alla volta: si passa alle altre scorrendo di lato, e il foglio prende il colore di quella che si vede. */
function One(p: {
  pt: PlannerTheme & { label: string };
  cards: RoutineCard[];
  index: number;
  at: (c: RoutineCard) => string;
  onIndex: (i: number) => void;
  onStart: (c: RoutineCard, v: string) => void;
  onNew: () => void;
  button: string;
  onPut: (c: RoutineCard) => void;
}) {
  const { t } = useTranslation();
  const { pt, cards } = p;
  const [w, setW] = useState(0);
  const card = cards[p.index]!;
  return (
    <View style={{ flex: 1 }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      <ScrollView
        // la larghezza si sa dopo il primo disegno: allora si parte dalla routine toccata
        key={w}
        testID="routine-pages"
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        contentOffset={{ x: w * p.index, y: 0 }}
        onMomentumScrollEnd={(e) => {
          const i = w ? Math.round(e.nativeEvent.contentOffset.x / w) : 0;
          if (i !== p.index && cards[i]) p.onIndex(i);
        }}
        style={{ flex: 1 }}
      >
        {cards.map((c) => (
          <WritingScroll
            key={c.routine.uuid}
            style={{ width: w }}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 20, gap: 20 }}
          >
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text
                  numberOfLines={2}
                  style={{
                    flex: 1,
                    marginHorizontal: 2,
                    color: pt.ink,
                    fontSize: 30,
                    fontWeight: '700',
                    letterSpacing: -1.1,
                    fontFamily: pt.sans,
                  }}
                >
                  {c.routine.name}
                </Text>
                <IconBtn
                  pt={pt}
                  flat
                  size={40}
                  testID={`routine-plus-${c.routine.uuid}`}
                  label={t('planner.nuova_routine')}
                  onPress={p.onNew}
                >
                  <SheetGlyph name="plus" color={pt.ink} size={18} stroke={2} />
                </IconBtn>
              </View>
              <RoutineTimes
                pt={pt}
                label={pt.label}
                start={p.at(c)}
                minutes={c.total}
                onStart={(v) => p.onStart(c, v)}
              />
            </View>
            <StepColumn pt={pt} color={c.routine.color} start={p.at(c)} steps={c.steps} />
          </WritingScroll>
        ))}
      </ScrollView>
      <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 34, gap: 12 }}>
        {cards.length > 1 ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 7 }}>
            {cards.map((c, i) => (
              <View
                key={c.routine.uuid}
                style={{
                  width: i === p.index ? 20 : 7,
                  height: 7,
                  borderRadius: 4,
                  backgroundColor: i === p.index ? longHex(c.routine.color, pt.accent) : pt.hair2,
                }}
              />
            ))}
          </View>
        ) : null}
        <ColorButton
          pt={pt}
          color={card.routine.color}
          testID="routine-put"
          label={p.button}
          disabled={!card.steps.length}
          onPress={() => p.onPut(card)}
        />
      </View>
    </View>
  );
}
