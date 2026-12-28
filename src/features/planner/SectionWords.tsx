import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import type { PlannerTheme } from './plannerTheme';
import { SECTIONS, type Section } from './scope';

/** How high the row of the three words is, under the clock. */
export const WORDS_H = 46;

const LABEL: Record<Section, string> = {
  calendar: 'planner.sez_calendario',
  planner: 'planner.sez_planner',
  projects: 'planner.sez_progetti',
};

/**
 * Calendario | Planner | Progetti (`.pl-sez`): tre parole grandi in cima, quella di adesso piena. Restano ferme mentre
 * sotto la pagina cambia giorno. Ritoccare quella accesa riporta alla sua prima vista.
 */
export function SectionWords(p: {
  pt: PlannerTheme;
  inset: number;
  value: Section;
  onChange: (s: Section) => void;
  onAgain: () => void;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  return (
    <View
      testID="planner-sections"
      accessibilityRole="tablist"
      accessibilityLabel={t('planner.sezioni')}
      style={{
        flexDirection: 'row',
        alignItems: 'flex-end',
        gap: 17,
        height: p.inset + WORDS_H,
        paddingHorizontal: 18,
        backgroundColor: p.value === 'projects' ? pt.page : pt.bar,
        zIndex: 5,
      }}
    >
      {SECTIONS.map((s) => {
        const on = s === p.value;
        return (
          <Pressable
            key={s}
            testID={`section-${s}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 6, left: 6, right: 6 }}
            onPress={() => {
              if (on) return p.onAgain();
              haptic.select();
              p.onChange(s);
            }}
            style={({ pressed }) => ({
              height: 40,
              justifyContent: 'center',
              flexShrink: 1,
              transform: [{ scale: pressed ? 0.97 : 1 }],
            })}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={{
                color: on ? pt.ink : pt.ink3,
                opacity: on ? 1 : 0.62,
                fontSize: 24,
                fontWeight: pt.style === 'standard' ? '800' : '600',
                letterSpacing: -1.05,
                fontFamily: pt.serif,
              }}
            >
              {t(LABEL[s])}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
