import { Alert, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { WritingScroll } from '@/ui/keyboard';

import type { EventView } from './events';
import { minutesOf } from './model';
import { longHex, sheetTheme, type PlannerTheme } from './plannerTheme';
import { RoutineTimes, StepColumn } from './RoutineParts';
import { DeleteRow, SheetGlyph, SheetPanel, TxtBtn } from './sheetUi';

/**
 * Una routine già messa in un giorno, toccata: a che ora comincia e finisce (si sposta tutta insieme), i suoi passaggi, e
 * da qui si aprono nella giornata, si toglie, o si cambia la routine da cui viene (che vale per le prossime volte).
 */
export function RoutineBlockSheet(p: {
  page: PlannerTheme;
  name: string;
  pieces: EventView[];
  /** null se la routine da cui viene non c'è più */
  onChange: (() => void) | null;
  onMove: (startMin: number) => void;
  onOpenSteps: () => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const pieces = [...p.pieces].sort((a, b) => a.start.localeCompare(b.start));
  const first = pieces[0];
  if (!first) return null;
  const color = longHex(first.color ?? '', '#A9B4BE');
  const pt = sheetTheme(p.page, color);
  const steps = pieces.map((e) => ({
    name: e.title,
    minutes: Math.max(1, minutesOf(e.end) - minutesOf(e.start)),
  }));
  const minutes = minutesOf(pieces[pieces.length - 1]!.end) - minutesOf(first.start);
  return (
    <SheetPanel
      pt={pt}
      bg={pt.sheet}
      onBackdrop={p.onClose}
      onClose={p.onClose}
      head={
        <>
          <TxtBtn
            pt={pt}
            testID="routine-block-close"
            label={t('planner.chiudi')}
            onPress={p.onClose}
          />
          {p.onChange ? (
            <TxtBtn
              pt={pt}
              strong
              testID="routine-block-change"
              label={t('planner.rout_cambia')}
              onPress={p.onChange}
            />
          ) : null}
        </>
      }
    >
      <WritingScroll
        testID="routine-block"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 44, gap: 18 }}
      >
        <View style={{ gap: 12 }}>
          <Text
            style={{
              marginHorizontal: 2,
              color: pt.ink,
              fontSize: 30,
              fontWeight: '700',
              letterSpacing: -1.1,
              fontFamily: pt.sans,
            }}
          >
            {p.name}
          </Text>
          <RoutineTimes
            pt={pt}
            label={pt.label}
            start={first.start}
            minutes={minutes}
            onStart={(v) => p.onMove(minutesOf(v))}
          />
        </View>
        <StepColumn pt={pt} color={color} start={first.start} steps={steps} />
        <View style={{ gap: 9 }}>
          <Pressable
            testID="routine-block-steps"
            accessibilityRole="button"
            onPress={p.onOpenSteps}
            style={{
              height: 50,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 9,
              borderRadius: 15,
              backgroundColor: pt.fill,
            }}
          >
            <SheetGlyph name="lines" color={pt.ink} size={18} />
            <Text style={{ color: pt.ink, fontSize: 15, fontWeight: '500', fontFamily: pt.sans }}>
              {t('planner.rout_apri_passi')}
            </Text>
          </Pressable>
          <DeleteRow
            pt={pt}
            testID="routine-block-delete"
            onPress={() => askRemove(t, p.onRemove)}
          />
        </View>
      </WritingScroll>
    </SheetPanel>
  );
}

/** Prima di togliere una routine da un giorno si chiede: spariscono tutti i suoi passaggi. */
export function askRemove(t: (k: string) => string, onYes: () => void) {
  Alert.alert(t('planner.elimino_tutta_la_routine'), t('planner.tutti_i_passaggi_di_questo'), [
    { text: t('comune.annulla'), style: 'cancel' },
    { text: t('planner.elimina'), style: 'destructive', onPress: onYes },
  ]);
}
