import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Text } from '@/ui/CappedText';

import type { sheetTheme } from './plannerTheme';
import { SheetPanel, TxtBtn } from './sheetUi';

export type TintTheme = ReturnType<typeof sheetTheme>;

/**
 * Il foglio per cambiare una cosa sola (una persona, un luogo, una routine, un compleanno…): prende il suo colore, ha
 * «Annulla» e «Salva» ai lati e il nome scritto in grande, con accanto un segno.
 */
export function TintSheet(p: {
  pt: TintTheme;
  id: string;
  kicker: string;
  /** al posto di «Salva» quando non c'è niente da salvare */
  saveLabel?: string;
  onSave: () => void;
  onClose: () => void;
  /** sopra il nome */
  top?: ReactNode;
  name?: {
    value: string;
    placeholder: string;
    onChange: (v: string) => void;
    max?: number;
    focus?: boolean;
  };
  side?: ReactNode;
  /** fermo: si sta trascinando una riga */
  still?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const { pt } = p;
  return (
    <SheetPanel
      pt={pt}
      bg={pt.sheet}
      tall
      onBackdrop={p.onClose}
      onClose={p.onClose}
      head={
        <>
          <TxtBtn
            pt={pt}
            testID={`${p.id}-cancel`}
            label={t('comune.annulla')}
            onPress={p.onClose}
          />
          <Text
            style={{
              color: pt.label,
              fontSize: 10.5,
              fontWeight: '500',
              letterSpacing: 2,
              textTransform: 'uppercase',
              fontFamily: pt.sans,
            }}
          >
            {p.kicker}
          </Text>
          <TxtBtn
            pt={pt}
            strong
            testID={`${p.id}-save`}
            label={p.saveLabel ?? t('comune.salva')}
            onPress={p.onSave}
          />
        </>
      }
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          scrollEnabled={!p.still}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 44 }}
        >
          {p.top}
          {p.name ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                marginHorizontal: 2,
                marginBottom: 14,
              }}
            >
              <TextInput
                testID={`${p.id}-name`}
                autoFocus={p.name.focus}
                value={p.name.value}
                maxLength={p.name.max ?? 80}
                maxFontSizeMultiplier={1.3}
                onChangeText={p.name.onChange}
                placeholder={p.name.placeholder}
                placeholderTextColor={pt.ink3}
                style={{
                  flex: 1,
                  minWidth: 0,
                  paddingVertical: 4,
                  paddingHorizontal: 0,
                  color: pt.ink,
                  fontSize: 30,
                  fontWeight: '700',
                  letterSpacing: -1.1,
                  fontFamily: pt.sans,
                }}
              />
              {p.side}
            </View>
          ) : null}
          {p.children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SheetPanel>
  );
}
