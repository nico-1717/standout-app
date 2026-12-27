import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useTheme } from '@/core/theme/ThemeProvider';
import { rgba } from '@/features/grades/ui';

import { Glyph, type CatTones } from './deckUi';
import { Switch } from '@/ui/Switch';

/* The pieces shared by the card editors (study card, language word): the same look in both. */

/** L'etichetta piccola in maiuscolo sopra a un campo («DOMANDA», «RISPOSTA»), col suo pallino. */
export function Eyebrow({ label, color }: { label: string; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
      <Text
        style={{
          color,
          fontSize: 11,
          fontWeight: '800',
          letterSpacing: 1.1,
          textTransform: 'uppercase',
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** L'intestazione di una sezione (esempi, carte figlie): icona e titolo piccolo in maiuscolo. */
export function SectionHead({ icon, label }: { icon: ReactNode; label: string }) {
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}>
      {icon}
      <Text
        style={{
          color: th.text3,
          fontSize: 11,
          fontWeight: '800',
          letterSpacing: 1,
          textTransform: 'uppercase',
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** Una riga con interruttore: pallino con l'icona, nome e il tasto. */
export function ToggleRow({
  testID,
  label,
  value,
  color,
  icon,
  onChange,
}: {
  testID: string;
  label: string;
  value: boolean;
  color: string;
  icon: ReactNode;
  onChange: (v: boolean) => void;
}) {
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: value ? rgba(color, 0.16) : th.surface2,
        }}
      >
        {icon}
      </View>
      <Text style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
      <Switch testID={testID} value={value} onValueChange={onChange} trackColor={{ true: color }} />
    </View>
  );
}

/** Un tasto a pillola nel colore del mazzo (aggiungi, separa…). */
export function PillButton({
  testID,
  label,
  tone,
  glyph,
  disabled,
  onPress,
}: {
  testID: string;
  label: string;
  tone: CatTones;
  glyph?: 'plus' | 'check';
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 9,
        paddingHorizontal: 16,
        borderRadius: 99,
        backgroundColor: tone.soft,
        opacity: disabled ? 0.5 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      {glyph ? <Glyph name={glyph} size={15} color={tone.color} stroke={2.6} /> : null}
      <Text style={{ color: tone.color, fontSize: 14.5, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}
