import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';
import { haptic } from '@/ui/motion';

import { hoursText } from './dayProjects';
import { longHex, sheetTheme, type PlannerTheme } from './plannerTheme';
import type { RoutineCard } from './routineFacts';
import { StepBar, stepTones } from './RoutineParts';
import { R_XL, SheetGlyph, TxtBtn, type SheetIcon } from './sheetUi';

/** Quanto è alto il foglio: la giornata ci scorre sopra e deve poter salire fino a lì. */
export const TRAY_H = 252;

/**
 * Il mezzo foglio delle routine: sta sotto la giornata, che resta viva. Si sceglie una routine, poi si tocca (o si tiene
 * premuta) l'ora e la routine è lì. Toccando di nuovo quella scelta si cambia.
 */
export function RoutineTray(p: {
  page: PlannerTheme;
  cards: RoutineCard[];
  /** quella scelta, pronta da posare */
  chosen: string | null;
  /** quella appena posata: lo si dice in alto finché non se ne sceglie un'altra */
  placed: { name: string; time: string } | null;
  /** telefono basso: con una routine scelta i tasti sotto lasciano il posto alla giornata (si cambia ritoccandola) */
  short?: boolean;
  onChoose: (card: RoutineCard) => void;
  onEdit: (card: RoutineCard | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const pt = sheetTheme(p.page, null);
  const on = p.cards.find((c) => c.routine.uuid === p.chosen) ?? null;
  const [title, note] = on
    ? [
        t('planner.rout_tocca_ora'),
        t('planner.rout_dura', { nome: on.routine.name, durata: hoursText(on.total, t) }),
      ]
    : p.placed
      ? [
          t('planner.rout_messa', { nome: p.placed.name, ora: p.placed.time }),
          t('planner.rout_altra'),
        ]
      : p.cards.length
        ? [t('planner.rout_scegli'), t('planner.rout_scegli_nota')]
        : [t('planner.routine_t'), t('planner.rout_prima')];
  return (
    <Animated.View
      testID="routine-tray"
      entering={FadeInDown.duration(220)}
      exiting={FadeOutDown.duration(140)}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        paddingBottom: 16,
        backgroundColor: pt.sheet,
        borderTopLeftRadius: R_XL,
        borderTopRightRadius: R_XL,
        boxShadow: '0 -14px 40px -14px rgba(0,0,0,.45)',
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingTop: 16,
          paddingHorizontal: 18,
          paddingBottom: 13,
        }}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text
            testID="routine-tray-title"
            numberOfLines={1}
            style={{
              color: pt.ink,
              fontSize: 21,
              fontWeight: '700',
              letterSpacing: -0.7,
              fontFamily: pt.serif,
            }}
          >
            {title}
          </Text>
          <Text
            numberOfLines={2}
            style={{ marginTop: 2, color: pt.ink3, fontSize: 13, fontFamily: pt.sans }}
          >
            {note}
          </Text>
        </View>
        <TxtBtn
          pt={pt}
          strong
          testID="routine-tray-done"
          label={t('comune.fine')}
          onPress={p.onClose}
        />
      </View>
      {p.cards.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0 }}
          contentContainerStyle={{ gap: 9, paddingHorizontal: 16, paddingVertical: 2 }}
        >
          {p.cards.map((c) => (
            <Card
              key={c.routine.uuid}
              pt={pt}
              card={c}
              on={c === on}
              onPress={() => {
                haptic.tap();
                // senza passaggi non c'è niente da posare: si scrivono
                if (c === on || !c.steps.length) p.onEdit(c);
                else p.onChoose(c);
              }}
            />
          ))}
        </ScrollView>
      ) : null}
      {p.short && on ? null : (
        <View style={{ flexDirection: 'row', gap: 9, paddingHorizontal: 16, paddingTop: 14 }}>
          <Foot
            pt={pt}
            id="routine-new"
            icon="plus"
            color={pt.accentInk}
            label={t('planner.nuova_routine')}
            onPress={() => p.onEdit(null)}
          />
          {on ? (
            <Foot
              pt={pt}
              id="routine-change"
              icon="pen"
              color={pt.ink}
              label={t('planner.rout_cambia_nome', { nome: on.routine.name })}
              onPress={() => p.onEdit(on)}
            />
          ) : null}
        </View>
      )}
    </Animated.View>
  );
}

/** Sul fondo pieno della carta scelta la striscia si vede solo se è più scura. */
const darker = (c: string, a: number, b: number): [string, string] => [
  mix(c, '#000000', a),
  mix(c, '#000000', b),
];

function Card(p: { pt: PlannerTheme; card: RoutineCard; on: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const { pt, card, on } = p;
  const color = longHex(card.routine.color, pt.accent);
  const tint = sheetTheme(pt, color);
  const tones = stepTones(pt, color);
  return (
    <Pressable
      testID={`routine-pick-${card.routine.uuid}`}
      accessibilityRole="button"
      accessibilityLabel={`${card.routine.name}, ${hoursText(card.total, t)}`}
      accessibilityState={{ selected: on }}
      onPress={p.onPress}
      style={({ pressed }) => ({
        width: 124,
        height: 80,
        justifyContent: 'space-between',
        paddingVertical: 11,
        paddingHorizontal: 13,
        borderRadius: 20,
        backgroundColor: on ? tint.fillOn : tint.sheet,
        borderWidth: on ? 2 : 0.5,
        borderColor: on ? pt.ink : pt.hair,
        // il bordo spesso di quella scelta non sposta quello che c'è dentro
        margin: on ? 0 : 1.5,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <View>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.15}
          style={{
            color: pt.ink,
            fontSize: 15.5,
            fontWeight: '700',
            letterSpacing: -0.4,
            fontFamily: pt.sans,
          }}
        >
          {card.routine.name}
        </Text>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={1.15}
          style={{ marginTop: 1, color: pt.ink2, fontSize: 12.5, fontFamily: pt.sans }}
        >
          {card.steps.length ? hoursText(card.total, t) : t('planner.rout_senza_passi')}
        </Text>
      </View>
      <StepBar
        pt={pt}
        color={color}
        steps={card.steps}
        height={11}
        tones={on ? (pt.dark ? darker(color, 0.42, 0.56) : darker(color, 0.78, 0.9)) : tones}
      />
    </Pressable>
  );
}

function Foot(p: {
  pt: PlannerTheme;
  id: string;
  icon: SheetIcon;
  color: string;
  label: string;
  onPress: () => void;
}) {
  const { pt } = p;
  return (
    <Pressable
      testID={p.id}
      accessibilityRole="button"
      onPress={p.onPress}
      style={({ pressed }) => ({
        flex: 1,
        height: 46,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 9,
        paddingHorizontal: 12,
        borderRadius: 23,
        backgroundColor: pt.fill,
        borderWidth: 0.5,
        borderColor: pt.hair,
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <SheetGlyph name={p.icon} color={p.color} size={16} stroke={2} />
      <Text
        numberOfLines={1}
        style={{
          flexShrink: 1,
          color: p.color,
          fontSize: 15,
          fontWeight: '600',
          fontFamily: pt.sans,
        }}
      >
        {p.label}
      </Text>
    </Pressable>
  );
}
