import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useTranslation } from 'react-i18next';

import { speak } from '@/core/speech/speak';
import { useTheme } from '@/core/theme/ThemeProvider';
import { SectionLabel } from '@/ui/kit';

import { gapParts, gapSpans, isAutomatic, speakable } from './gap';
import { GapPicker } from './GapPicker';
import type { LanguagesRepo } from './repo';

/** The icons of the website's example list (fc_vocab_examples.js), stroked in COLOR. */
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="COLOR" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const IC = {
  eyeOff: svg(
    '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-2.6 3.4M6.3 6.3C3.8 8 2.5 12 2.5 12S6 19 12 19a9.5 9.5 0 0 0 4.4-1.1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  ),
  target: svg(
    '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><path d="M8 12h8"/>',
  ),
  voice: svg('<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>'),
  pencil: svg('<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
  bin: svg(
    '<path d="M4 7h16M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2m2 0-1 13a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2L6 7"/>',
  ),
  chev: svg('<path d="m9 6 6 6-6 6"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
};
const Icon = ({ xml, color, size = 17 }: { xml: string; color: string; size?: number }) => (
  <SvgXml xml={xml.replace(/COLOR/g, color)} width={size} height={size} />
);

/** Where the examples are kept: the database, or the page while the word does not exist yet. */
export type ExampleStore = Pick<
  LanguagesRepo,
  'examples' | 'addExample' | 'updateExample' | 'setExampleGap' | 'removeExample'
>;

/**
 * The examples of a word (or of one of its forms), as on the website (fc_vocab_examples.js): one card per sentence,
 * with the part the game hides marked in purple — found by itself (the word, also conjugated or in pieces) or chosen
 * by hand. A pill says it is hidden (with «auto» when it was found by itself) and opens the choice; with nothing to
 * hide, an orange «Choose what to hide» instead. Then listen, edit, delete. Examples have no picture here.
 */
export function ExamplesBlock({
  repo,
  target,
  word,
  voice,
  isChild,
  tag,
  onChange,
  hideTitle,
  draft,
  onDraft,
}: {
  repo: ExampleStore;
  target: string;
  /** la parola della carta: le sue forme sono quelle che il gioco nasconde da sole */
  word: string;
  /** la lingua con cui leggere gli esempi (quella che si studia) */
  voice?: string;
  isChild: boolean;
  /** prefisso dei testID, per distinguere la parola dalle sue figlie */
  tag: string;
  onChange: () => void;
  /** the section around it already has the title */
  hideTitle?: boolean;
  /** the sentence being written, not added yet: the page keeps it, so that it is not lost on leaving */
  draft?: string;
  onDraft?: (v: string) => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const [ownDraft, setOwnDraft] = useState('');
  const typed = draft ?? ownDraft;
  const setDraft = onDraft ?? setOwnDraft;
  /** one example at a time is open: choosing what to hide, being edited, or asking before it goes */
  const [open, setOpen] = useState<{ uuid: string; mode: 'pick' | 'edit' | 'delete' } | null>(null);
  const [editText, setEditText] = useState('');
  const list = repo.examples(target);
  const purple = th.purple;

  const add = () => {
    if (repo.addExample(target, isChild, typed)) {
      setDraft('');
      onChange();
    }
  };
  const saveEdit = (uuid: string, before: string) => {
    const v = editText.trim();
    setOpen(null);
    // an emptied sentence is removed (as on the website); an unchanged one is left alone
    if (!v) repo.removeExample(uuid);
    else if (v !== before) repo.updateExample(uuid, v);
    onChange();
  };

  const pillButton = (
    testID: string,
    label: string,
    onPress: () => void,
    primary?: boolean,
    danger?: boolean,
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        height: 34,
        paddingHorizontal: 14,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: danger ? th.red : primary ? purple : th.surface,
        borderWidth: primary || danger ? 0 : 0.5,
        borderColor: th.hairline2,
        transform: [{ scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Text
        style={{
          color: primary || danger ? '#fff' : th.text,
          fontSize: 13.5,
          fontWeight: '800',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );

  const iconButton = (
    testID: string,
    label: string,
    xml: string,
    color: string,
    onPress: () => void,
  ) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? th.surface : 'transparent',
        transform: [{ scale: pressed ? 0.9 : 1 }],
      })}
    >
      <Icon xml={xml} color={color} />
    </Pressable>
  );

  return (
    <View style={{ gap: 10 }}>
      {hideTitle ? null : <SectionLabel>{t('fcv.es_titolo')}</SectionLabel>}
      {list.length === 0 ? (
        <Text
          testID={`${tag}-ex-empty`}
          style={{ color: th.text2, fontSize: 13.5, lineHeight: 19, marginHorizontal: 2 }}
        >
          {t('fcv.es_vuoto')}
        </Text>
      ) : null}
      {list.map((e) => {
        const text = e.example_text ?? '';
        const mine = open?.uuid === e.uuid ? open.mode : null;
        const parts = gapParts(text, word, e.gap_text);
        const hidden = parts.some((p) => p.hidden);
        const auto = hidden && isAutomatic(gapSpans(text, word, e.gap_text));

        if (mine === 'pick') {
          return (
            <View
              key={e.uuid}
              testID={`${tag}-ex-card-${e.uuid}`}
              style={{
                borderRadius: 16,
                padding: 14,
                backgroundColor: `${purple}12`,
                borderWidth: 1.5,
                borderColor: `${purple}80`,
              }}
            >
              <GapPicker
                tag={`${tag}-gap-${e.uuid}`}
                text={text}
                word={word}
                gap={e.gap_text}
                onCancel={() => setOpen(null)}
                onDone={(g) => {
                  repo.setExampleGap(e.uuid, g);
                  setOpen(null);
                  onChange();
                }}
              />
            </View>
          );
        }

        if (mine === 'edit') {
          return (
            <View
              key={e.uuid}
              testID={`${tag}-ex-card-${e.uuid}`}
              style={{ borderRadius: 16, padding: 12, backgroundColor: th.surface2, gap: 12 }}
            >
              <TextInput
                testID={`${tag}-ex-input-${e.uuid}`}
                value={editText}
                onChangeText={setEditText}
                multiline
                autoFocus
                maxLength={1000}
                style={{
                  color: th.text,
                  fontSize: 16,
                  lineHeight: 22,
                  backgroundColor: th.surface,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderWidth: 1.5,
                  borderColor: purple,
                }}
              />
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
                {pillButton(`${tag}-ex-cancel-${e.uuid}`, t('comune.annulla'), () => setOpen(null))}
                {pillButton(
                  `${tag}-ex-save-${e.uuid}`,
                  t('comune.salva'),
                  () => saveEdit(e.uuid, text),
                  true,
                )}
              </View>
            </View>
          );
        }

        return (
          <View
            key={e.uuid}
            testID={`${tag}-ex-card-${e.uuid}`}
            style={{
              borderRadius: 16,
              paddingTop: 14,
              paddingRight: 12,
              paddingBottom: 8,
              paddingLeft: 16,
              backgroundColor: th.surface2,
              borderWidth: 0.5,
              borderColor: th.hairline,
            }}
          >
            {/* the purple line (orange when the game has nothing to hide) */}
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: 14,
                bottom: 14,
                width: 3,
                borderTopRightRadius: 3,
                borderBottomRightRadius: 3,
                backgroundColor: hidden ? purple : th.orange,
              }}
            />
            <Text
              testID={`${tag}-ex-${e.uuid}`}
              style={{ color: th.text, fontSize: 16.5, lineHeight: 25, fontWeight: '500' }}
            >
              {parts.map((p, k) =>
                p.hidden ? (
                  <Text
                    key={k}
                    testID={`${tag}-mark-${e.uuid}`}
                    style={{
                      fontWeight: '800',
                      backgroundColor: `${purple}38`,
                      textDecorationLine: 'underline',
                      textDecorationColor: purple,
                    }}
                  >
                    {`\u2009${p.text}\u2009`}
                  </Text>
                ) : (
                  p.text
                ),
              )}
            </Text>
            {mine === 'delete' ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 8,
                  marginTop: 10,
                  marginBottom: 4,
                }}
              >
                <Text style={{ flex: 1, color: th.text2, fontSize: 13.5, fontWeight: '600' }}>
                  {t('fcv.es_elimina_conf')}
                </Text>
                {pillButton(`${tag}-ex-del-no-${e.uuid}`, t('comune.annulla'), () => setOpen(null))}
                {pillButton(
                  `${tag}-ex-del-yes-${e.uuid}`,
                  t('comune.elimina'),
                  () => {
                    setOpen(null);
                    repo.removeExample(e.uuid);
                    onChange();
                  },
                  false,
                  true,
                )}
              </View>
            ) : (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  marginTop: 8,
                  minHeight: 34,
                }}
              >
                <View style={{ flex: 1, minWidth: 0, flexDirection: 'row' }}>
                  {!text.trim() ? null : hidden ? (
                    // «Hidden in the game», with «auto» when it was found by itself: a touch changes it
                    <Pressable
                      testID={`${tag}-gap-edit-${e.uuid}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${t('fcv.es_nascosta')} — ${t('fcv.es_cambia')}`}
                      onPress={() => setOpen({ uuid: e.uuid, mode: 'pick' })}
                      style={({ pressed }) => ({
                        flexShrink: 1,
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 5,
                        height: 30,
                        paddingLeft: 9,
                        paddingRight: 6,
                        borderRadius: 15,
                        backgroundColor: `${purple}1C`,
                        transform: [{ scale: pressed ? 0.96 : 1 }],
                      })}
                    >
                      <Icon xml={IC.eyeOff} color={purple} size={14} />
                      <Text
                        testID={`${tag}-hidden-${e.uuid}`}
                        numberOfLines={1}
                        style={{ flexShrink: 1, color: th.text2, fontSize: 12, fontWeight: '700' }}
                      >
                        {t('fcv.es_nascosta')}
                      </Text>
                      {auto ? (
                        <Text
                          testID={`${tag}-auto-${e.uuid}`}
                          style={{
                            color: purple,
                            fontSize: 9.5,
                            fontWeight: '800',
                            letterSpacing: 0.6,
                            textTransform: 'uppercase',
                            paddingHorizontal: 4,
                            paddingVertical: 2,
                            borderRadius: 5,
                            overflow: 'hidden',
                            backgroundColor: `${purple}29`,
                          }}
                        >
                          {t('fcv.es_auto')}
                        </Text>
                      ) : (
                        <Icon xml={IC.chev} color={th.text3} size={11} />
                      )}
                    </Pressable>
                  ) : (
                    <Pressable
                      testID={`${tag}-gap-edit-${e.uuid}`}
                      accessibilityRole="button"
                      onPress={() => setOpen({ uuid: e.uuid, mode: 'pick' })}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        height: 32,
                        paddingLeft: 10,
                        paddingRight: 13,
                        borderRadius: 16,
                        backgroundColor: `${th.orange}26`,
                        borderWidth: 0.5,
                        borderColor: `${th.orange}73`,
                        transform: [{ scale: pressed ? 0.95 : 1 }],
                      })}
                    >
                      <Icon xml={IC.target} color={th.orange} size={15} />
                      <Text
                        testID={`${tag}-hidden-${e.uuid}`}
                        style={{ color: th.orange, fontSize: 13, fontWeight: '800' }}
                      >
                        {t('fcv.es_scegli')}
                      </Text>
                    </Pressable>
                  )}
                </View>
                <View style={{ flexDirection: 'row', marginRight: -4 }}>
                  {voice
                    ? iconButton(
                        `${tag}-ex-speak-${e.uuid}`,
                        t('fcv.ascolta'),
                        IC.voice,
                        th.text3,
                        () => void speak(speakable(text, word), voice, { once: true }),
                      )
                    : null}
                  {iconButton(
                    `${tag}-ex-edit-${e.uuid}`,
                    t('comune.modifica'),
                    IC.pencil,
                    th.text3,
                    () => {
                      setEditText(text);
                      setOpen({ uuid: e.uuid, mode: 'edit' });
                    },
                  )}
                  {iconButton(`${tag}-ex-del-${e.uuid}`, t('comune.elimina'), IC.bin, th.red, () =>
                    setOpen({ uuid: e.uuid, mode: 'delete' }),
                  )}
                </View>
              </View>
            )}
          </View>
        );
      })}

      {/* the row to add one: the sentence and a purple «Add» */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: 8,
          paddingVertical: 5,
          paddingRight: 5,
          paddingLeft: 14,
          borderRadius: 22,
          backgroundColor: th.surface2,
          borderWidth: 0.5,
          borderColor: th.hairline,
        }}
      >
        <TextInput
          testID={`${tag}-ex-new`}
          value={typed}
          onChangeText={setDraft}
          placeholder={t('fcv.es_ph_nuovo')}
          placeholderTextColor={th.text3}
          multiline
          submitBehavior="submit"
          returnKeyType="done"
          onSubmitEditing={add}
          maxLength={1000}
          style={{
            flex: 1,
            maxHeight: 160,
            color: th.text,
            fontSize: 16,
            lineHeight: 21,
            paddingVertical: 8,
          }}
        />
        <Pressable
          testID={`${tag}-ex-add`}
          accessibilityRole="button"
          disabled={!typed.trim()}
          onPress={add}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
            height: 36,
            paddingLeft: 11,
            paddingRight: 14,
            borderRadius: 18,
            backgroundColor: purple,
            opacity: typed.trim() ? 1 : 0.35,
            transform: [{ scale: pressed ? 0.95 : 1 }],
          })}
        >
          <Icon xml={IC.plus} color="#fff" size={15} />
          <Text style={{ color: '#fff', fontSize: 13.5, fontWeight: '800' }}>
            {t('fcv.es_aggiungi')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
