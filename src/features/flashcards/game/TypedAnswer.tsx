import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import type { TypedResult } from '@/features/flashcards/typed';

const PURPLE = '#AF52DE';
const GREEN = '#34C759';
const RED = '#FF3B30';

/**
 * «Type the answer» (the website's .fcs-scrivi): a field instead of «Tap to reveal». Check (or the keyboard's done
 * key) sends what was typed; empty, or «I don't know», just opens the answer.
 */
export function TypedAnswer({
  testID,
  onCheck,
}: {
  testID: string;
  /** '' = «I don't know» */
  onCheck: (typed: string) => void;
}) {
  const { t } = useTranslation();
  const th = useTheme();
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput
          testID={`${testID}-input`}
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => onCheck(text.trim())}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholder={t('fcv.scr_ph')}
          placeholderTextColor={th.text3}
          accessibilityLabel={t('fcv.scr_titolo')}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="done"
          style={{
            flex: 1,
            minWidth: 0,
            height: 48,
            paddingHorizontal: 14,
            borderRadius: 14,
            fontSize: 17,
            fontWeight: '600',
            color: th.text,
            backgroundColor: th.text + '12',
            borderWidth: focused ? 2 : 1,
            borderColor: focused ? PURPLE : th.text + '1F',
          }}
        />
        <Pressable
          testID={`${testID}-check`}
          accessibilityRole="button"
          onPress={() => onCheck(text.trim())}
          style={({ pressed }) => ({
            height: 48,
            paddingHorizontal: 18,
            borderRadius: 14,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: PURPLE,
            transform: [{ scale: pressed ? 0.96 : 1 }],
          })}
        >
          <Text style={{ color: '#fff', fontSize: 15, fontWeight: '800' }}>
            {t('fcv.scr_controlla')}
          </Text>
        </Pressable>
      </View>
      <Pressable
        testID={`${testID}-dontknow`}
        accessibilityRole="button"
        onPress={() => onCheck('')}
        hitSlop={8}
        style={{ alignSelf: 'flex-start', paddingVertical: 2, paddingHorizontal: 2 }}
      >
        <Text style={{ color: th.text3, fontSize: 13, fontWeight: '700' }}>
          {t('fcv.scr_non_so')}
        </Text>
      </Pressable>
    </View>
  );
}

/** What was typed and how it went, above the opened answer («Almost! It's receive: counted as right»). */
export function TypedVerdict({
  testID,
  typed,
  r,
}: {
  testID: string;
  typed: string;
  r: TypedResult;
}) {
  const { t } = useTranslation();
  const th = useTheme();
  const ok = r.result !== 'wrong';
  const color = ok ? GREEN : RED;
  const [before, after] = (
    ok ? t('fcv.scr_quasi', { r: '\u0001' }) : t('fcv.scr_no', { r: '\u0001' })
  ).split('\u0001');
  return (
    <View testID={testID} style={{ gap: 6, marginBottom: 10 }}>
      <View
        style={{
          height: 48,
          paddingHorizontal: 14,
          borderRadius: 14,
          justifyContent: 'center',
          backgroundColor: th.text + '12',
          borderWidth: 2,
          borderColor: color,
        }}
      >
        <Text style={{ color: th.text, fontSize: 17, fontWeight: '600' }} numberOfLines={1}>
          {typed}
        </Text>
      </View>
      <Text style={{ color, fontSize: 14.5, fontWeight: '700' }}>
        {r.result === 'right' ? (
          t('fcv.scr_giusta')
        ) : (
          <>
            {before}
            <Text style={{ fontWeight: '900' }}>{r.form}</Text>
            {after}
          </>
        )}
      </Text>
    </View>
  );
}
