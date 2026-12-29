import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import type { Habit, HabitLog } from '@/features/habits/logic';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { Sheet } from '@/features/habits/Sheet';
import { haptic } from '@/ui/motion';
import { WritingScroll } from '@/ui/keyboard';

import { armedFromItem, type Armed } from './armed';
import type { PlannerTheme } from './plannerTheme';
import { quickLists, type QuickItem } from './quickAdd';

/**
 * Quale abitudine mettere in agenda, fra quelle previste nel giorno (routine, categorie e progetti hanno i loro tastini).
 * Sceglierne una la «arma»: poi si tocca la griglia nel punto voluto.
 */
export function ArmSheet({
  visible,
  pt,
  date,
  habits,
  logs,
  onClose,
  onArm,
  instantClose,
}: {
  /** la scelta di una voce chiude il foglio di colpo, senza farlo scendere: si vuole subito la griglia */
  instantClose?: boolean;
  visible: boolean;
  pt: PlannerTheme;
  date: string;
  habits: Habit[];
  logs: HabitLog[];
  onClose: () => void;
  onArm: (armed: Armed) => void;
}) {
  const app = useTheme();
  const { t } = useTranslation();
  const ht = useMemo(() => habitsTheme(app.scheme, undefined, app.style), [app.scheme, app.style]);
  const lists = useMemo(
    () => quickLists({ habits, logs, projects: [], date }),
    [habits, logs, date],
  );

  const chip = (
    key: string,
    testID: string,
    name: string,
    color: string,
    icon: string | null,
    note: string | null,
    onPress: () => void,
  ) => (
    <Pressable
      key={key}
      testID={testID}
      accessibilityRole="button"
      onPress={() => {
        haptic.tap();
        onPress();
      }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 8,
        paddingHorizontal: 12,
        borderRadius: 99,
        borderWidth: 1,
        borderColor: pt.hair2,
        backgroundColor: pt.card,
      }}
    >
      {icon ? (
        <Text style={{ fontSize: 15 }}>{icon}</Text>
      ) : (
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color }} />
      )}
      <Text style={{ color: pt.ink, fontSize: 15, fontFamily: pt.sans }}>{name}</Text>
      {note ? (
        <Text style={{ color: pt.ink3, fontSize: 12, fontFamily: pt.sans }}>{note}</Text>
      ) : null}
    </Pressable>
  );

  const items = (title: string | null, list: QuickItem[], empty: string | null) => {
    if (!list.length && !empty) return null;
    return (
      <View style={{ gap: 8 }}>
        {title ? (
          <Text style={{ color: pt.ink2, fontSize: 13, fontFamily: pt.sans, letterSpacing: 0.3 }}>
            {title}
          </Text>
        ) : null}
        {list.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {list.map((it) =>
              chip(
                `${it.kind}-${it.uuid}`,
                `quick-${it.kind}-${it.uuid}`,
                it.name,
                it.color,
                it.icon,
                it.progress,
                () => onArm(armedFromItem(it)),
              ),
            )}
          </View>
        ) : (
          <Text style={{ color: pt.ink2, fontFamily: pt.serif, fontSize: 16 }}>{empty}</Text>
        )}
      </View>
    );
  };

  return (
    <Sheet
      visible={visible}
      title={t('planner.abitudini')}
      th={ht}
      onClose={onClose}
      testID="quick-sheet"
      instantClose={instantClose}
    >
      <WritingScroll
        keyboardShouldPersistTaps="handled"
        style={{ maxHeight: 460 }}
        contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16, gap: 18 }}
      >
        <Text style={{ color: pt.ink3, fontSize: 13, fontFamily: pt.sans }}>
          {t('planner.tocca_il_calendario_dove_metterlo')}
        </Text>
        {items(
          null,
          lists.habits,
          lists.weekly.length ? null : t('planner.nessuna_abitudine_per_oggi'),
        )}
        {items(t('planner.questa_settimana'), lists.weekly, null)}
      </WritingScroll>
    </Sheet>
  );
}
