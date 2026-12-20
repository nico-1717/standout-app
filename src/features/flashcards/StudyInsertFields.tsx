/**
 * The fields of one study card in Big Insert (fc_insert.php, fieldTemplate): «Question» and «Answer» (the answer's
 * label in blue), each with its picture chip (library or camera) and its recording.
 */
import { Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import type { MediaTable } from '@/core/media/mediaQueue';
import { useTheme } from '@/core/theme/ThemeProvider';
import { DraftAudioField } from '@/features/media/DraftAudioField';
import { AudioPreview, MicButton, PhotoButton, PhotoPreview } from '@/features/media/MediaIcons';

import { MediaChip, ROW_ICONS } from './InsertRowCard';
import { RichEditor } from './RichEditor';
import type { Row } from './insertRows';

export function StudyInsertFields(p: {
  i: number;
  row: Row;
  onChange: (r: Row) => void;
  onPhoto: (key: 'qi' | 'ai', source: 'library' | 'camera') => void;
  onMedia: (key: 'qi' | 'ai' | 'qa' | 'aa', uri: string | null) => void;
  /** a saved card: its files are changed on the card itself (as the card page does), shown with their preview */
  saved?: {
    table: MediaTable;
    uuid: string;
    names: Partial<Record<'qi' | 'ai' | 'qa' | 'aa', string | null>>;
  };
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { i, row } = p;
  const field = (side: 'q' | 'a') => {
    const img = side === 'q' ? 'qi' : 'ai';
    const aud = side === 'q' ? 'qa' : 'aa';
    const imgLabel = side === 'q' ? t('fc.ifc_img_domanda') : t('fc.ifc_img_risposta');
    return (
      <View key={side} style={{ paddingHorizontal: 6, paddingTop: 8, paddingBottom: 4 }}>
        <Text
          style={{
            color: side === 'a' ? th.blue : th.text3,
            fontSize: 10.5,
            fontWeight: '800',
            letterSpacing: 1,
            textTransform: 'uppercase',
            marginBottom: 7,
          }}
        >
          {side === 'q' ? t('fc.ifc_domanda') : t('fc.ifc_risposta')}
        </Text>
        {row.rich ? (
          <RichEditor
            key={`${row.rk ?? i}-${side}`}
            testID={`fci-${side}-${i}`}
            value={row[side]}
            onChange={(v) => p.onChange({ ...row, [side]: v ?? '' })}
            placeholder={
              side === 'a'
                ? t('fc.ibf_ph_risposta')
                : row.kid
                  ? t('fc.ibf_ph_sottodomanda')
                  : t('fc.ibf_ph_domanda')
            }
          />
        ) : (
          <TextInput
            testID={`fci-${side}-${i}`}
            value={row[side]}
            onChangeText={(v) => p.onChange({ ...row, [side]: v })}
            placeholder={
              side === 'a'
                ? t('fc.ibf_ph_risposta')
                : row.kid
                  ? t('fc.ibf_ph_sottodomanda')
                  : t('fc.ibf_ph_domanda')
            }
            placeholderTextColor={th.text3}
            multiline
            style={{
              backgroundColor: th.surface2,
              borderRadius: 12,
              paddingHorizontal: 12,
              paddingVertical: 11,
              minHeight: 48,
              color: th.text,
              fontSize: 15.5,
              textAlignVertical: 'top',
            }}
          />
        )}
        {p.saved ? (
          <View style={{ gap: 8, marginTop: 9 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <PhotoButton
                testID={`fci-${side}img-${i}-field`}
                table={p.saved.table}
                uuid={p.saved.uuid}
                slot={side === 'q' ? 'question_image' : 'answer_image'}
                name={p.saved.names[img]}
                color={th.blue}
              />
              <MicButton
                testID={`fci-${side}aud-${i}-field`}
                table={p.saved.table}
                uuid={p.saved.uuid}
                slot={side === 'q' ? 'question_audio' : 'answer_audio'}
                name={p.saved.names[aud]}
                color={th.blue}
                onError={() => undefined}
              />
            </View>
            <PhotoPreview
              testID={`fci-${side}img-${i}-field`}
              table={p.saved.table}
              uuid={p.saved.uuid}
              slot={side === 'q' ? 'question_image' : 'answer_image'}
              name={p.saved.names[img]}
            />
            <AudioPreview
              testID={`fci-${side}aud-${i}-field`}
              table={p.saved.table}
              uuid={p.saved.uuid}
              slot={side === 'q' ? 'question_audio' : 'answer_audio'}
              name={p.saved.names[aud]}
              failed={false}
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
              testID={`fci-${side}img-${i}-library`}
              label={t('vocab.immagine')}
              uri={row[img]}
              icon={ROW_ICONS.photo}
              onPress={() => p.onPhoto(img, 'library')}
              onClear={() => p.onMedia(img, null)}
              clearLabel={`${t('vocab.mi_rimuovi_immagine')}: ${imgLabel}`}
            />
            {row[img] ? null : (
              <MediaChip
                testID={`fci-${side}img-${i}-camera`}
                label=""
                icon={ROW_ICONS.camera}
                onPress={() => p.onPhoto(img, 'camera')}
              />
            )}
            <DraftAudioField
              testID={`fci-${side}aud-${i}`}
              uri={row[aud]}
              onChange={(u) => p.onMedia(aud, u)}
              label={side === 'q' ? t('fc.app_audio_domanda') : t('fc.app_audio_risposta')}
            />
          </View>
        )}
      </View>
    );
  };
  return (
    <View>
      {field('q')}
      {field('a')}
    </View>
  );
}
