import { Pressable, View, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';

import { mix } from '@/features/buy/buyTheme';
import { Text } from '@/ui/CappedText';

import { hoursText } from './dayProjects';
import { Pick } from './Pick';
import { longHex, type PlannerTheme } from './plannerTheme';
import { clockPlus, totalOf, type Step } from './routineFacts';
import { SheetGlyph } from './sheetUi';

/** I due gradi del colore di una routine, uno sì e uno no: i passaggi vicini si distinguono senza una riga in mezzo. */
export const stepTones = (pt: PlannerTheme, color: string): [string, string] => {
  const c = longHex(color, pt.accent);
  return pt.dark
    ? [mix(c, pt.card, 0.42), mix(c, pt.card, 0.54)]
    : [mix(c, '#FFFFFF', 0.38), mix(c, '#FFFFFF', 0.56)];
};

/** Quanto spazio serve a un nome dentro la striscia: se non ci sta non si scrive (tagliato non si legge). */
const fits = (name: string, width: number) => name.length * 6.1 + 10 < width;

/** La routine in una striscia: ogni passaggio è largo quanto dura; `width` serve a sapere quali nomi ci stanno. */
export function StepBar(p: {
  pt: PlannerTheme;
  color: string;
  steps: Step[];
  height?: number;
  /** 0 = senza nomi */
  width?: number;
  tones?: [string, string];
  style?: ViewStyle;
}) {
  const { pt, steps, height = 26, width = 0 } = p;
  const tones = p.tones ?? stepTones(pt, p.color);
  const total = Math.max(1, totalOf(steps));
  return (
    <View
      style={[
        {
          height,
          flexDirection: 'row',
          gap: 2,
          borderRadius: Math.min(10, height / 2),
          overflow: 'hidden',
          backgroundColor: steps.length ? 'transparent' : tones[0],
        },
        p.style,
      ]}
    >
      {steps.map((s, i) => (
        <View
          key={i}
          style={{
            flex: s.minutes,
            minWidth: 3,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: tones[i % 2],
          }}
        >
          {width && fits(s.name, (width * s.minutes) / total) ? (
            <Text
              numberOfLines={1}
              maxFontSizeMultiplier={1.1}
              style={{ color: pt.ink, fontSize: 11, fontWeight: '600', fontFamily: pt.sans }}
            >
              {s.name}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** L'inizio e la fine in grande, come sul foglio di un evento: l'inizio si tocca, la fine viene da quanto dura. */
export function RoutineTimes(p: {
  pt: PlannerTheme;
  label: string;
  start: string;
  minutes: number;
  onStart: (v: string) => void;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  const big = { fontSize: 44, fontWeight: '700', letterSpacing: -2.2, lineHeight: 49 } as const;
  const small = { color: p.label, fontSize: 12.5, fontWeight: '500', fontFamily: pt.sans } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginHorizontal: 2 }}>
      <View>
        <Text style={small}>{t('planner.inizio_t')}</Text>
        <Pick
          pt={pt}
          kind="time"
          testID="routine-start"
          value={p.start}
          plain={big}
          onChange={(v) => v && p.onStart(v)}
        />
      </View>
      <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
        <SheetGlyph name="next" color={p.label} size={20} stroke={2} />
      </View>
      <View>
        <Text style={small}>{t('planner.fine_t')}</Text>
        <Text
          testID="routine-end"
          maxFontSizeMultiplier={1.2}
          style={{ ...big, color: pt.ink, fontFamily: pt.sans, fontVariant: ['tabular-nums'] }}
        >
          {clockPlus(p.start, p.minutes)}
        </Text>
      </View>
    </View>
  );
}

/** Quanto è alto un passaggio: cresce con i minuti, ma uno corto si legge e uno lungo non riempie il foglio. */
const heightOf = (minutes: number) => Math.max(44, Math.min(150, minutes * 5.6));

/** I passaggi uno sotto l'altro, ognuno con la sua ora e alto quanto dura. */
export function StepColumn(p: { pt: PlannerTheme; color: string; start: string; steps: Step[] }) {
  const { t } = useTranslation();
  const { pt } = p;
  const tones = stepTones(pt, p.color);
  return (
    <View style={{ gap: 4 }}>
      {p.steps.map((s, i) => (
        <View key={i} style={{ flexDirection: 'row', height: heightOf(s.minutes) }}>
          <Text
            maxFontSizeMultiplier={1.1}
            style={{
              width: 50,
              paddingTop: 13,
              color: pt.ink2,
              fontSize: 13.5,
              fontWeight: '500',
              fontFamily: pt.sans,
              fontVariant: ['tabular-nums'],
            }}
          >
            {clockPlus(p.start, totalOf(p.steps.slice(0, i)))}
          </Text>
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              paddingHorizontal: 15,
              borderRadius: 14,
              backgroundColor: tones[i % 2],
            }}
          >
            <Text
              numberOfLines={2}
              style={{
                flex: 1,
                color: pt.ink,
                fontSize: 16.5,
                fontWeight: '600',
                letterSpacing: -0.3,
                fontFamily: pt.sans,
              }}
            >
              {s.name}
            </Text>
            <Text style={{ color: pt.ink2, fontSize: 13.5, fontFamily: pt.sans }}>
              {hoursText(s.minutes, t)}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** Il tasto largo in fondo, pieno del colore della routine: ci si scrive sopra in nero o in bianco, quello che si legge. */
export function ColorButton(p: {
  pt: PlannerTheme;
  color: string;
  label: string;
  testID: string;
  small?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const bg = longHex(p.color, p.pt.accent);
  return (
    <Pressable
      testID={p.testID}
      accessibilityRole="button"
      disabled={p.disabled}
      onPress={p.onPress}
      style={({ pressed }) => ({
        height: p.small ? 38 : 50,
        minWidth: p.small ? 64 : undefined,
        paddingHorizontal: p.small ? 16 : 20,
        borderRadius: 25,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
        opacity: p.disabled ? 0.4 : 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={1.2}
        style={{
          color: inkOver(bg),
          fontSize: p.small ? 15 : 16.5,
          fontWeight: '700',
          fontFamily: p.pt.sans,
        }}
      >
        {p.label}
      </Text>
    </Pressable>
  );
}

/** Nero sui colori chiari, bianco su quelli scuri. */
export function inkOver(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return r! * 0.299 + g! * 0.587 + b! * 0.114 > 140 ? '#141416' : '#FFFFFF';
}
