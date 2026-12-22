import {
  Pressable,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { CardImage } from '@/features/flashcards/CardImage';
import { rgba } from '@/features/grades/ui';
import { SpeakButton } from '@/ui/SpeakButton';

import { FLAG_SVGS } from './flagSvgs';
import { gapParts } from './gap';
import { langEntry, langName, langVoice } from './langs';
import { Marked } from '@/features/flashcards/searchMark';

/** The notes' sheet icon (the website's .qa-nota svg). */
const NOTE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="#B38600" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>';

/**
 * The notes of a word: the yellow paper slip of the website (.qa-nota in the deck, .fcv-nota in the game, under the
 * answer). Nothing when there are none.
 */
export function NoteSlip({
  notes,
  testID,
  style,
}: {
  notes?: string | null;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const th = useTheme();
  const text = notes?.trim() ?? '';
  if (!text) return null;
  return (
    <View
      testID={testID}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'flex-start',
          gap: 7,
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 11,
          backgroundColor: 'rgba(255,214,10,0.14)',
          borderWidth: 0.75,
          borderColor: 'rgba(224,168,0,0.28)',
        },
        style,
      ]}
    >
      <View style={{ marginTop: 2 }}>
        <SvgXml xml={NOTE_ICON} width={14} height={14} />
      </View>
      <Text style={{ flex: 1, color: th.text, fontSize: 13.5, lineHeight: 19 }}>{text}</Text>
    </View>
  );
}

/** A flag in a circle, the same pictures as the website (.qa-flag). */
export function RoundFlag({ code, size = 16 }: { code: string; size?: number }) {
  const file = langEntry(code)?.flag ?? '';
  const xml = FLAG_SVGS[file];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: 'hidden',
        backgroundColor: 'rgba(127,127,127,.25)',
        boxShadow: '0 0 0 0.5px rgba(0,0,0,.14)',
      }}
    >
      {xml ? <SvgXml xml={xml} width={size} height={size} /> : null}
    </View>
  );
}

export interface VocabExample {
  uuid: string;
  example_text: string | null;
  gap_text: string | null;
  example_image: string | null;
}

const PURPLE = '#AF52DE';
const ORANGE = '#FF9F0A';

/**
 * A word as the website shows it in a language category (fc_view.php, vocab mode): the word with the language
 * it is in (round flag, name, button to hear it) and its picture; the translation with the other language and
 * the meaning in a grey box; then every example, one under the other, with the hidden part in evidence.
 */
export function VocabCardBody(p: {
  testID: string;
  word: string;
  translation: string | null;
  image: string | null;
  meaning: string | null;
  notes: string | null;
  examples: VocabExample[];
  learn: string;
  known: string;
  onPress: () => void;
  delayLongPress?: number;
  onLongPress?: (e: GestureResponderEvent) => void;
  onPressOut?: () => void;
}) {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const ui = i18n.language.startsWith('en') ? 'en' : 'it';
  const meaning = p.meaning?.trim() ?? '';
  const notes = p.notes?.trim() ?? '';
  const examples = p.examples.filter((e) => (e.example_text ?? '').trim() || e.example_image);

  const label = (code: string, text: string, side: 'q' | 'a') => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 30 }}>
      <RoundFlag code={code} />
      <Text style={{ color: th.text2, fontSize: 12.5, fontWeight: '700' }}>
        {langName(code, ui, false)}
      </Text>
      <View style={{ flex: 1, height: 0.5, backgroundColor: th.hairline, marginLeft: 4 }} />
      {text.trim() ? (
        <SpeakButton
          testID={`${p.testID}-speak-${side}`}
          text={text}
          lang={langVoice(code)}
          look="circle"
          accent={th.brand}
        />
      ) : null}
    </View>
  );

  return (
    <Pressable
      testID={p.testID}
      onPress={p.onPress}
      delayLongPress={p.delayLongPress}
      onLongPress={p.onLongPress}
      onPressOut={p.onPressOut}
      style={{ gap: 12 }}
    >
      {/* the word, in the language being learnt */}
      <View style={{ gap: 6 }}>
        {label(p.learn, p.word, 'q')}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
          <Text
            testID={`${p.testID}-word`}
            style={{
              flex: 1,
              color: th.text,
              fontSize: 21,
              fontWeight: '800',
              letterSpacing: -0.3,
            }}
          >
            <Marked text={p.word} />
          </Text>
          {p.image ? (
            <View style={{ width: 76 }}>
              <CardImage
                testID={`${p.testID}-image`}
                name={p.image}
                folder="vocab"
                zoom
                height={76}
              />
            </View>
          ) : null}
        </View>
      </View>

      {/* the translation, in the language already known, with the meaning */}
      <View style={{ gap: 6 }}>
        {label(p.known, p.translation ?? '', 'a')}
        <Text testID={`${p.testID}-translation`} style={{ color: th.text, fontSize: 17 }}>
          {p.translation?.trim() ? <Marked text={p.translation} /> : '—'}
        </Text>
        {meaning ? (
          <View
            testID={`${p.testID}-meaning`}
            style={{
              marginTop: 4,
              paddingVertical: 8,
              paddingHorizontal: 11,
              borderRadius: 11,
              backgroundColor: th.surface2,
            }}
          >
            <Text style={{ color: th.text2, fontSize: 14, lineHeight: 19, fontStyle: 'italic' }}>
              <Text
                style={{
                  color: th.text3,
                  fontStyle: 'normal',
                  fontSize: 10.5,
                  fontWeight: '800',
                  letterSpacing: 0.9,
                }}
              >
                {t('fcv.indizio_significato').toUpperCase()}
                {'  '}
              </Text>
              {meaning}
            </Text>
          </View>
        ) : null}
        {/* the notes: the yellow paper slip of the website (.qa-nota) */}
        <NoteSlip notes={notes} testID={`${p.testID}-notes`} />
      </View>

      {/* every example, one under the other */}
      {examples.length ? (
        <View testID={`${p.testID}-examples`} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ color: PURPLE, fontSize: 11.5, fontWeight: '800', letterSpacing: 1.6 }}>
              {t('fc.vis_n_esempi', { n: examples.length }).toUpperCase()}
            </Text>
            <View style={{ flex: 1, height: 0.5, backgroundColor: th.hairline }} />
          </View>
          {examples.map((e) => {
            const text = (e.example_text ?? '').trim();
            const parts = text ? gapParts(text, p.word, e.gap_text) : [];
            return (
              <View
                key={e.uuid}
                testID={`${p.testID}-example-${e.uuid}`}
                style={{
                  gap: 8,
                  paddingVertical: 10,
                  paddingHorizontal: 14,
                  borderRadius: 16,
                  borderWidth: 1.5,
                  borderColor: rgba(PURPLE, 0.55),
                  backgroundColor: rgba(PURPLE, th.scheme === 'dark' ? 0.1 : 0.06),
                }}
              >
                {text ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ flex: 1, color: th.text, fontSize: 16.5, lineHeight: 23 }}>
                      {parts.map((x, i) =>
                        x.hidden ? (
                          <Text key={i} style={{ color: ORANGE, fontWeight: '800' }}>
                            {x.text}
                          </Text>
                        ) : (
                          <Text key={i}>{x.text}</Text>
                        ),
                      )}
                    </Text>
                    <SpeakButton
                      testID={`${p.testID}-example-${e.uuid}-speak`}
                      text={parts.map((x) => x.text).join('')}
                      lang={langVoice(p.learn)}
                      look="circle"
                      accent={th.brand}
                    />
                  </View>
                ) : null}
                {e.example_image ? (
                  <CardImage name={e.example_image} folder="example" zoom height={150} />
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
    </Pressable>
  );
}
