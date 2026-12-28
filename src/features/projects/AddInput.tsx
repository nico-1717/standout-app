import { useRef } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { PjGlyph, usePj } from './PjLook';
import { tint } from './look';

/**
 * Where the name of a new project is written, in the place of the row (.pr-add-in). «Next» on the keyboard saves it and leaves the
 * field ready for another one; leaving the field saves what is written. The two arrows open the whole page, with the name in it.
 */
export function AddInput(p: {
  draft: string;
  onDraft: (s: string) => void;
  /** saves the name written; false = not saved */
  onSubmit: () => void;
  onCancel: () => void;
  /** the whole «New project» page */
  onOpen?: () => void;
  accent: string;
  /** how far the box starts from the left (inside a branch) */
  inset?: number;
  inputID?: string;
  addID?: string;
  placeholder?: string;
}) {
  const c = usePj();
  const { t } = useTranslation();
  // a tap on the button takes the focus away from the field: it must not close it first
  const onButton = useRef(false);
  const full = !!p.draft.trim();
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 54,
        marginLeft: p.inset ?? 0,
        paddingLeft: 9,
        paddingRight: 10,
        borderRadius: 20,
        backgroundColor: c.box,
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          marginRight: 11,
          borderRadius: 11,
          borderWidth: 2,
          borderColor: p.accent,
        }}
      />
      <TextInput
        testID={p.inputID ?? 'proj-sub-input'}
        autoFocus
        value={p.draft}
        maxLength={200}
        onChangeText={p.onDraft}
        onSubmitEditing={() => (full ? p.onSubmit() : p.onCancel())}
        onBlur={() => {
          if (onButton.current) return;
          if (full) p.onSubmit();
          p.onCancel();
        }}
        submitBehavior="submit"
        returnKeyType="next"
        placeholder={p.placeholder ?? t('progetti.nome_nuovo_sotto')}
        placeholderTextColor={c.t3}
        style={{ flex: 1, minWidth: 0, minHeight: 48, color: c.t, fontSize: 16, fontWeight: '500' }}
      />
      <Pressable
        testID={p.addID ?? 'proj-sub-add'}
        accessibilityRole="button"
        accessibilityLabel={p.onOpen ? t('nuovo.apri') : t('progetti.aggiungi')}
        disabled={!p.onOpen && !full}
        hitSlop={6}
        onPressIn={() => {
          onButton.current = true;
        }}
        onPressOut={() => {
          onButton.current = false;
        }}
        onPress={() => (p.onOpen ? p.onOpen() : p.onSubmit())}
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: full ? tint(p.accent).full : c.btn,
        }}
      >
        <PjGlyph
          name={p.onOpen ? 'open' : 'ok'}
          color={full ? '#fff' : c.t}
          size={15}
          width={2.4}
        />
      </Pressable>
    </View>
  );
}
