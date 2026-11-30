import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';

import { Glyph } from './deckUi';

/** Salva dopo una pausa di scrittura: ogni disegno nuovo (un tasto) fa ripartire l'attesa. */
export function AutoSave({ on, onSave }: { on: boolean; onSave: () => void }) {
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(onSave, 900);
    return () => clearTimeout(timer);
  });
  return null;
}

/** Tondo piccolo dentro la barra del salvataggio (chiudi, elimina). */
export function BarIcon({
  testID,
  label,
  glyph,
  color,
  bg,
  onPress,
}: {
  testID: string;
  label: string;
  glyph: 'close' | 'trash';
  color: string;
  bg: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
        transform: [{ scale: pressed ? 0.92 : 1 }],
      })}
    >
      <Glyph name={glyph} size={18} color={color} stroke={2.2} />
    </Pressable>
  );
}

/**
 * La pastiglia del salvataggio, uguale per la carta e per l'esempio: l'interruttore «salva da solo» con l'ora dell'ultimo
 * salvataggio, e il tasto verde (col pallino arancione quando c'è qualcosa da salvare). I testID partono da `prefix`.
 */
export function SaveBox({
  prefix,
  autosave,
  onToggleAuto,
  savedAt,
  dirty,
  canSave,
  onSave,
}: {
  prefix: string;
  autosave: boolean;
  onToggleAuto: () => void;
  savedAt: number | null;
  dirty: boolean;
  canSave: boolean;
  onSave: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        height: 42,
        paddingLeft: 10,
        paddingRight: 3,
        borderRadius: 21,
        backgroundColor: th.surface,
        borderWidth: 0.5,
        borderColor: th.hairline,
      }}
    >
      <View style={{ alignItems: 'center', gap: 3 }}>
        <Pressable
          testID={`${prefix}-autosave`}
          accessibilityRole="switch"
          accessibilityLabel={t('comune.salvataggio_auto')}
          accessibilityState={{ checked: autosave }}
          hitSlop={8}
          onPress={onToggleAuto}
          style={{
            width: 34,
            height: 20,
            borderRadius: 10,
            padding: 2,
            justifyContent: 'center',
            backgroundColor: autosave ? th.green : th.surface2,
          }}
        >
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              backgroundColor: '#fff',
              alignSelf: autosave ? 'flex-end' : 'flex-start',
            }}
          />
        </Pressable>
        <Text
          testID={`${prefix}-last-saved`}
          numberOfLines={1}
          style={{ color: th.text3, fontSize: 9, fontWeight: '800' }}
        >
          {savedAt
            ? t('fc.exm_salvato_alle', { ora: new Date(savedAt).toTimeString().slice(0, 5) })
            : t('comune.salvataggio_auto')}
        </Text>
      </View>
      <Pressable
        testID={`${prefix}-save`}
        accessibilityRole="button"
        accessibilityLabel={t('comune.salva_ora')}
        accessibilityState={{ disabled: !canSave }}
        disabled={!canSave}
        onPress={onSave}
        style={({ pressed }) => ({
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: th.green,
          transform: [{ scale: pressed ? 0.92 : 1 }],
        })}
      >
        <Glyph name="save" size={18} color="#fff" stroke={2.2} />
        {dirty ? (
          <View
            testID={`${prefix}-dirty`}
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: '#FF9500',
              borderWidth: 1.5,
              borderColor: th.surface,
            }}
          />
        ) : null}
      </Pressable>
    </View>
  );
}
