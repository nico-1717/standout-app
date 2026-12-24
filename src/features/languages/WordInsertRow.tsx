import type { ComponentRef } from 'react';
/**
 * The fields of one word in a language's Big Insert, as the website's (fc_insert.php, vocabGridHTML): the word (with
 * its flag, the speak button and its picture chip), the translation, the meaning and the notes (optional), and the
 * examples (optional, more than one). The examples stay in their fields once saved: changing one there updates it.
 */
import { Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { MediaTable } from '@/core/media/mediaQueue';
import { useTheme } from '@/core/theme/ThemeProvider';
import { PhotoButton, PhotoPreview } from '@/features/media/MediaIcons';
import { Icon } from '@/features/flashcards/game/GameUi';
import { MediaChip, ROW_ICONS } from '@/features/flashcards/InsertRowCard';
import type { Row } from '@/features/flashcards/insertRows';
import { SpeakButton } from '@/ui/SpeakButton';

import { langVoice } from './langs';
import { RoundFlag } from './VocabCardBody';

export function WordInsertRow(p: {
  i: number;
  row: Row;
  learn: { code: string; name: string };
  known: { code: string };
  onChange: (r: Row) => void;
  onPhoto: (source: 'library' | 'camera') => void;
  onClearPhoto: () => void;
  /** a saved word: its picture is changed on the word itself, shown with its preview */
  saved?: { table: MediaTable; uuid: string; image: string | null };
  /** the page keeps the fields, to move between them with Enter */
  fieldRef?: (field: 'word' | 'translation', el: ComponentRef<typeof TextInput> | null) => void;
  /** Enter in the word goes to its translation; in the translation, to the next row */
  onEnter?: (field: 'word' | 'translation') => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { i, row } = p;
  const set = (patch: Partial<Row>) => p.onChange({ ...row, ...patch });
  const examples = row.ex && row.ex.length ? row.ex : [''];
  const exIds = examples.map((_, k) => row.exId?.[k] ?? '');
  const setExamples = (ex: string[], exId: string[]) => set({ ex, exId });
  const input = {
    backgroundColor: th.surface2,
    borderWidth: 1,
    borderColor: th.hairline2,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: th.text,
    fontSize: 16,
  } as const;
  const small = { ...input, fontSize: 15, paddingVertical: 9 } as const;
  const label = (text: string, code: string, answer?: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 7 }}>
      <RoundFlag code={code} size={15} />
      <Text
        style={{
          color: answer ? th.blue : th.text3,
          fontSize: 10.5,
          fontWeight: '800',
          letterSpacing: 0.6,
          textTransform: 'uppercase',
        }}
      >
        {text}
      </Text>
    </View>
  );
  const sub = (text: string) => (
    <Text
      style={{ color: th.text2, fontSize: 11.5, fontWeight: '700', marginTop: 10, marginBottom: 5 }}
    >
      {text} <Text style={{ color: th.text3, fontWeight: '600' }}>{t('fcv.facoltativo')}</Text>
    </Text>
  );
  return (
    <View>
      <View style={{ paddingHorizontal: 6, paddingTop: 8, paddingBottom: 4 }}>
        {label(p.learn.name, p.learn.code)}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput
            testID={`fci-word-${i}`}
            ref={(el) => p.fieldRef?.('word', el)}
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => p.onEnter?.('word')}
            value={row.q}
            onChangeText={(v) => set({ q: v })}
            placeholder={t('fcv.ph_parola')}
            placeholderTextColor={th.text3}
            autoCorrect={false}
            autoCapitalize="none"
            maxLength={255}
            style={[input, { flex: 1, fontSize: 18, fontWeight: '700', letterSpacing: -0.18 }]}
          />
          <SpeakButton
            testID={`fci-speak-${i}`}
            text={row.q}
            lang={langVoice(p.learn.code)}
            look="square"
          />
        </View>
        {p.saved ? (
          <View style={{ gap: 8, marginTop: 9 }}>
            <View style={{ flexDirection: 'row' }}>
              <PhotoButton
                testID={`fci-qimg-${i}-field`}
                table={p.saved.table}
                uuid={p.saved.uuid}
                slot="image"
                name={p.saved.image}
                color={th.blue}
              />
            </View>
            <PhotoPreview
              testID={`fci-qimg-${i}-field`}
              table={p.saved.table}
              uuid={p.saved.uuid}
              slot="image"
              name={p.saved.image}
              folder="vocab"
            />
          </View>
        ) : (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginTop: 9,
            }}
          >
            <MediaChip
              testID={`fci-qimg-${i}-library`}
              label={t('vocab.immagine')}
              uri={row.qi}
              icon={ROW_ICONS.photo}
              onPress={() => p.onPhoto('library')}
              onClear={p.onClearPhoto}
              clearLabel={t('vocab.mi_rimuovi_immagine')}
            />
            {row.qi ? null : (
              <MediaChip
                testID={`fci-qimg-${i}-camera`}
                label=""
                icon={ROW_ICONS.camera}
                onPress={() => p.onPhoto('camera')}
              />
            )}
          </View>
        )}
      </View>
      <View style={{ paddingHorizontal: 6, paddingTop: 8, paddingBottom: 4 }}>
        {label(t('fcv.traduzione'), p.known.code, true)}
        <TextInput
          testID={`fci-translation-${i}`}
          ref={(el) => p.fieldRef?.('translation', el)}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => p.onEnter?.('translation')}
          value={row.a}
          onChangeText={(v) => set({ a: v })}
          placeholder={t('fcv.ph_traduzione')}
          placeholderTextColor={th.text3}
          maxLength={500}
          style={input}
        />
        {sub(t('fcv.significato'))}
        <TextInput
          testID={`fci-meaning-${i}`}
          value={row.m ?? ''}
          onChangeText={(v) => set({ m: v })}
          placeholder={t('fcv.ph_significato')}
          placeholderTextColor={th.text3}
          maxLength={400}
          style={small}
        />
        {sub(t('fcv.note'))}
        <TextInput
          testID={`fci-notes-${i}`}
          value={row.n ?? ''}
          onChangeText={(v) => set({ n: v })}
          placeholder={t('fcv.ph_note')}
          placeholderTextColor={th.text3}
          multiline
          maxLength={3000}
          style={[small, { minHeight: 56, textAlignVertical: 'top' }]}
        />
        <View>
          {sub(t('fcv.esempio'))}
          {examples.map((e, k) => (
            <View
              key={k}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                marginTop: k ? 10 : 0,
              }}
            >
              <TextInput
                testID={`fci-example-${i}-${k}`}
                value={e}
                onChangeText={(v) =>
                  setExamples(
                    examples.map((x, j) => (j === k ? v : x)),
                    exIds,
                  )
                }
                placeholder={t('fcv.esempio_ph')}
                placeholderTextColor={th.text3}
                maxLength={1000}
                style={[small, { flex: 1 }]}
              />
              {k > 0 || exIds[k] ? (
                <Pressable
                  testID={`fci-example-del-${i}-${k}`}
                  accessibilityRole="button"
                  accessibilityLabel={t('fcv.esempio_togli')}
                  onPress={() =>
                    setExamples(
                      examples.filter((_, j) => j !== k),
                      exIds.filter((_, j) => j !== k),
                    )
                  }
                  hitSlop={6}
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: 'rgba(142,142,147,0.14)',
                  }}
                >
                  <Icon d={[...ROW_ICONS.trash]} size={17} color={th.text2} />
                </Pressable>
              ) : null}
            </View>
          ))}
          <Pressable
            testID={`fci-example-add-${i}`}
            accessibilityRole="button"
            onPress={() => setExamples([...examples, ''], [...exIds, ''])}
            hitSlop={6}
            style={{ alignSelf: 'flex-start', marginTop: 8 }}
          >
            <Text style={{ color: th.blue, fontSize: 13, fontWeight: '700' }}>
              + {t('fcv.esempio_altro')}
            </Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}
