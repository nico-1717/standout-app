/**
 * One row of «Bulk entry» in a language deck, as the website's (fc_insert.php, vocabGridHTML): the word (with its
 * flag, and its picture chip), the translation, the meaning and the notes (optional), and the examples (optional, more
 * than one). A sub-word (`kid`) is a form under the word above it.
 */
import { Image } from 'expo-image';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import type { Row } from '@/features/flashcards/insertRows';
import { Card } from '@/ui/kit';

import { RoundFlag } from './VocabCardBody';

export function WordInsertRow(p: {
  i: number;
  row: Row;
  learn: { code: string; name: string };
  known: { code: string };
  canDelete: boolean;
  onChange: (r: Row) => void;
  onPhoto: (source: 'library' | 'camera') => void;
  onClearPhoto: () => void;
  onAddKid: () => void;
  onDelete: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { i, row } = p;
  const set = (patch: Partial<Row>) => p.onChange({ ...row, ...patch });
  const examples = row.ex && row.ex.length ? row.ex : [''];
  const input = {
    backgroundColor: th.surface2,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: th.text,
    fontSize: 15,
  } as const;
  const label = (text: string, lead?: React.ReactNode, optional?: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {lead}
      <Text
        style={{
          color: th.text2,
          fontSize: 11,
          fontWeight: '800',
          letterSpacing: 0.9,
          textTransform: 'uppercase',
        }}
      >
        {text}
      </Text>
      {optional ? (
        <Text style={{ color: th.text3, fontSize: 11 }}>{t('fcv.facoltativo')}</Text>
      ) : null}
    </View>
  );
  return (
    <Card style={{ padding: 12, gap: 8, marginLeft: row.kid ? 24 : 0 }}>
      <Text style={{ color: th.text3, fontSize: 11, fontWeight: '800' }}>
        {row.kid ? t('vocab.figlio') : t('fc.ibf_concetto')}
      </Text>
      {label(p.learn.name, <RoundFlag code={p.learn.code} size={12} />)}
      <TextInput
        testID={`fci-word-${i}`}
        value={row.q}
        onChangeText={(v) => set({ q: v })}
        placeholder={t('fcv.ph_parola')}
        placeholderTextColor={th.text3}
        autoCorrect={false}
        autoCapitalize="none"
        style={[input, { fontSize: 17, fontWeight: '700' }]}
      />
      {row.qi ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Image
            testID={`fci-qimg-${i}`}
            source={{ uri: row.qi }}
            contentFit="cover"
            accessibilityIgnoresInvertColors
            style={{ width: 36, height: 36, borderRadius: 6 }}
          />
          <Pressable
            testID={`fci-qimg-del-${i}`}
            accessibilityRole="button"
            accessibilityLabel={t('vocab.mi_rimuovi_immagine')}
            onPress={p.onClearPhoto}
            hitSlop={8}
          >
            <Text style={{ color: th.red, fontSize: 13 }}>✕</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ flexDirection: 'row', columnGap: 14 }}>
          <Pressable
            testID={`fci-qimg-${i}-library`}
            accessibilityRole="button"
            onPress={() => p.onPhoto('library')}
            hitSlop={6}
          >
            <Text style={{ color: th.brand, fontSize: 13 }}>🖼 {t('vocab.immagine')}</Text>
          </Pressable>
          <Pressable
            testID={`fci-qimg-${i}-camera`}
            accessibilityRole="button"
            accessibilityLabel={`${t('comune.app_foto_scatta')}: ${t('vocab.immagine')}`}
            onPress={() => p.onPhoto('camera')}
            hitSlop={6}
          >
            <Text style={{ color: th.brand, fontSize: 13 }}>📷</Text>
          </Pressable>
        </View>
      )}
      {label(t('fcv.traduzione'), <RoundFlag code={p.known.code} size={12} />)}
      <TextInput
        testID={`fci-translation-${i}`}
        value={row.a}
        onChangeText={(v) => set({ a: v })}
        placeholder={t('fcv.ph_traduzione')}
        placeholderTextColor={th.text3}
        style={input}
      />
      {label(t('fcv.significato'), null, true)}
      <TextInput
        testID={`fci-meaning-${i}`}
        value={row.m ?? ''}
        onChangeText={(v) => set({ m: v })}
        placeholder={t('fcv.ph_significato')}
        placeholderTextColor={th.text3}
        style={input}
      />
      {label(t('fcv.note'), null, true)}
      <TextInput
        testID={`fci-notes-${i}`}
        value={row.n ?? ''}
        onChangeText={(v) => set({ n: v })}
        placeholder={t('fcv.ph_note')}
        placeholderTextColor={th.text3}
        multiline
        style={[input, { minHeight: 56, textAlignVertical: 'top' }]}
      />
      {label(t('fcv.esempio'), null, true)}
      {examples.map((e, k) => (
        <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput
            testID={`fci-example-${i}-${k}`}
            value={e}
            onChangeText={(v) => set({ ex: examples.map((x, j) => (j === k ? v : x)) })}
            placeholder={t('fcv.esempio_ph')}
            placeholderTextColor={th.text3}
            style={[input, { flex: 1 }]}
          />
          {k > 0 ? (
            <Pressable
              testID={`fci-example-del-${i}-${k}`}
              accessibilityRole="button"
              accessibilityLabel={t('fcv.esempio_togli')}
              onPress={() => set({ ex: examples.filter((_, j) => j !== k) })}
              hitSlop={8}
            >
              <Text style={{ color: th.red, fontSize: 13 }}>✕</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
      <Pressable
        testID={`fci-example-add-${i}`}
        accessibilityRole="button"
        onPress={() => set({ ex: [...examples, ''] })}
        hitSlop={6}
      >
        <Text style={{ color: th.brand, fontSize: 13 }}>+ {t('fcv.esempio_altro')}</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 18 }}>
        {!row.kid ? (
          <Pressable testID={`fci-kid-${i}`} accessibilityRole="button" onPress={p.onAddKid}>
            <Text style={{ color: th.brand, fontSize: 13 }}>↳ {t('fc.ifc_aggiungi_figlio')}</Text>
          </Pressable>
        ) : null}
        {p.canDelete ? (
          <Pressable testID={`fci-del-${i}`} accessibilityRole="button" onPress={p.onDelete}>
            <Text style={{ color: th.red, fontSize: 13 }}>{t('comune.elimina')}</Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}
