import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { BarDockProvider } from '@/features/flashcards/BarDock';
import { DeckPicker } from '@/features/flashcards/DeckPicker';
import { Glyph, catTones } from '@/features/flashcards/deckUi';
import { Eyebrow, PillButton, SectionHead, ToggleRow } from '@/features/flashcards/EditorParts';
import { deckMap, deckPath } from '@/features/flashcards/logic';
import { BarIcon, SaveBox, type LeaveAct, useLeaveGuard } from '@/features/flashcards/SaveBar';
import { rgba } from '@/features/grades/ui';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { HoIcon } from '@/features/home/HomeKit';
import { ImageField } from '@/features/media/ImageField';
import { ExamplesBlock } from '@/features/languages/ExamplesBlock';
import { WordAiBox, type WordAiFill } from '@/features/languages/WordAiBox';
import { langName, langVoice } from '@/features/languages/langs';
import type { WordText } from '@/features/languages/repo';
import type { PickedFile } from '@/core/media/pickImage';
import { RoundFlag } from '@/features/languages/VocabCardBody';
import { Card, TextButton } from '@/ui/kit';
import { SpeakButton } from '@/ui/SpeakButton';

type Field = keyof WordText;

/** L'ora di adesso (fuori dal disegno: si chiama solo quando si salva). */
const now = (): number => Date.now();

/** Automatic saving, as on the website (fc_autosave_bar.js): this long after the last change. */
const AUTOSAVE_MS = 1800;

/** The id of the word while it is being written and not saved yet (as the website's insert mode). */
const NEW = 'new';

const NOTE_ICON = (color: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg>`;
const EXAMPLES_ICON = (color: string) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 7h10M7 12h6"/><path d="M5 3h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6l-5 4v-4H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/></svg>`;

/**
 * Una parola, con l'aspetto della modifica di una carta di studio e le sezioni della modifica della parola sul sito:
 * la barra (chiudi, lingua e mazzo, elimina, salvataggio), la parola, la traduzione col significato, gli esempi,
 * l'immagine, le note, imparata e preferita, le forme figlie, sposta.
 *
 * NEW WORD (`?deck=`, no id): the same page in insert mode, as on the website. The bulk entry shortcut and the
 * category on top; the word, the AI assistant, translation and meaning, the examples (kept here and saved together
 * with the word) and the notes. The first save creates the word, and from then the page is its editor (picture,
 * learnt, favourite, forms under it).
 */
export default function LangWordScreen() {
  const th = useTheme();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id?: string; deck?: string; parent?: string }>();
  // a new sub-card (a form) of this word, as the website's insert with parent_id
  const newParent = typeof params.parent === 'string' ? params.parent : null;
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [newDeck, setNewDeck] = useState<string | null>(
    typeof params.deck === 'string' ? params.deck : null,
  );
  const [drafts, setDrafts] = useState<string[]>([]);
  const [draftEx, setDraftEx] = useState('');
  const [draftPic, setDraftPic] = useState<PickedFile | null>(null);
  const id: string | undefined =
    typeof params.id === 'string'
      ? params.id
      : (createdId ?? (newDeck || newParent ? NEW : undefined));
  const isNew = id === NEW;
  const { services, version, changed, localPrefs, updateLocalPrefs } = useApp();

  const [edits, setEdits] = useState<Partial<Record<string, string>>>({});
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [openKid, setOpenKid] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // leaving with something written and not saved: saved with the autosave on, otherwise asked (useLeaveGuard)
  const leaveAct = useRef<LeaveAct | null>(null);
  const { leave, release } = useLeaveGuard(
    Object.values(edits).some((v) => v !== undefined) ||
      drafts.length > 0 ||
      !!draftEx.trim() ||
      !!draftPic,
    leaveAct,
  );

  const data = useMemo(() => {
    void version;
    if (!services || typeof id !== 'string') return null;
    const repo = services.languages;
    // a sub-card (a form under a word) is edited in the same page: its deck is its word's
    const asWord = id === NEW ? null : repo.word(id);
    const asChild = id === NEW || asWord ? null : repo.child(id);
    const fatherId = id === NEW ? newParent : (asChild?.parent_uuid ?? null);
    const father = fatherId ? repo.word(fatherId) : null;
    const blank = { uuid: NEW, word: '', translation: '', meaning: '', notes: '', image: null };
    const word =
      id === NEW
        ? { ...blank, category_uuid: father ? father.category_uuid : (newDeck ?? '') }
        : (asWord ??
          (asChild && father ? { ...asChild, category_uuid: father.category_uuid } : null));
    if (!word) return null;
    if (fatherId && !father) return null;
    const deck = repo.deck(word.category_uuid);
    return {
      word,
      father,
      isChild: !!fatherId,
      deck,
      decks: deck ? repo.decks(deck.course_uuid) : [],
      // the words of the course, to warn when the one being written is already there
      courseWords: deck ? repo.courseWords(deck.course_uuid) : [],
      kids: repo.children(id),
      learnt: repo.learnt(),
      favorites: repo.favorites(),
    };
  }, [services, version, id, newDeck, newParent]);

  // AUTOMATIC SAVING, as on the website: with the switch on, the word is saved 1.8 s after the last change while
  // you write (a new word is created as soon as it has the word). `autoSave` is what to run now, set below.
  const autoSave = useRef<(() => void) | null>(null);
  // the word this page has already created: never a second one (autosave and the button/close in the same instant)
  const created = useRef<string | null>(null);
  useEffect(() => {
    if (!autoSave.current) return;
    const h = setTimeout(() => autoSave.current?.(), AUTOSAVE_MS);
    return () => clearTimeout(h);
  }, [edits, localPrefs.fcAutosave]);

  if (!services || typeof id !== 'string') return null;
  if (!data) {
    // la parola non c'è (più): si torna indietro
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, paddingTop: insets.top + 40, padding: 24 }}>
        <TextButton
          testID="lw-gone-back"
          label={t('comune.indietro')}
          onPress={() => router.back()}
        />
      </View>
    );
  }
  const { word, deck, decks, kids, learnt, favorites, isChild, father, courseWords } = data;
  const repo = services.languages;
  /** Saves the word (or the sub-card) itself. */
  const save = (p: Partial<WordText>) =>
    isChild ? repo.updateChild(id, p) : repo.updateWord(id, p);
  const table = isChild ? 'fc_vocab_subcards' : 'fc_vocab_cards';
  const map = deckMap(decks);
  const path = deck ? [...deckPath(map, deck.uuid), deck].map((d) => d.name).join(' › ') : '';
  const key = (scope: string, f: Field) => `${scope}:${f}`;
  // la parola si sente nella lingua che si studia, la traduzione (una volta sola) in quella che si conosce
  const course = deck ? repo.course(deck.course_uuid) : null;
  const learnLang = course?.learn_lang ?? 'en-GB';
  const knownLang = course?.known_lang ?? 'it';
  const learnVoice = langVoice(learnLang);
  const knownVoice = langVoice(knownLang);
  const ui = i18n.language?.startsWith('it') ? 'it' : 'en';
  const tone = catTones(deck?.color ?? th.brand);
  const autosave = localPrefs.fcAutosave;

  /** The parts of the word itself waiting to be saved (the word, translation, meaning, notes). */
  const mine: Field[] = ['word', 'translation', 'meaning', 'notes'];
  const pending = mine.filter((f) => edits[key(id, f)] !== undefined);
  const dirty = pending.length > 0;

  /** Saves what was written in one field (or all of the word's): an empty word is not saved and goes back. */
  const commit = (scope: string, fields: Field[], save: (patch: Partial<WordText>) => boolean) => {
    const patch: Partial<WordText> = {};
    for (const f of fields) {
      const v = edits[key(scope, f)];
      if (v !== undefined) patch[f] = v;
    }
    if (!Object.keys(patch).length) return;
    const ok = save(patch);
    setError(ok ? null : t('vocab.mi_serve_minimo'));
    const rest = { ...edits };
    for (const f of fields) delete rest[key(scope, f)];
    setEdits(rest);
    if (ok) setSavedAt(now());
    changed();
  };
  /** New word: the first save creates it (with the examples written here and the drawn picture). */
  const createWord = () => {
    if (created.current) return;
    const patch: Partial<WordText> = {};
    for (const f of mine) {
      const v = edits[key(NEW, f)];
      if (v !== undefined) patch[f] = v;
    }
    const uuid = isChild
      ? father
        ? repo.addChild(father.uuid, patch as WordText)
        : null
      : newDeck
        ? repo.addWord(newDeck, patch as WordText)
        : null;
    if (!uuid) {
      setError(t('vocab.mi_serve_minimo'));
      return;
    }
    for (const ex of drafts) repo.addExample(uuid, isChild, ex);
    if (draftEx.trim()) repo.addExample(uuid, isChild, draftEx);
    if (draftPic) {
      services.media.putFile(table, uuid, 'image', draftPic.uri, draftPic.mime);
      services.scheduler.trigger(0);
    }
    created.current = uuid;
    setError(null);
    setEdits({});
    setDrafts([]);
    setDraftEx('');
    setDraftPic(null);
    setCreatedId(uuid);
    setSavedAt(now());
    changed();
  };
  const saveWord = () => (isNew ? createWord() : commit(id, mine, save));
  // the latest save (with the latest edits) for the timer above, which is set before the early returns
  // eslint-disable-next-line react-hooks/refs
  autoSave.current =
    autosave && (isNew ? !!(edits[key(NEW, 'word')] ?? '').trim() : dirty) ? saveWord : null;

  /** Un campo di testo: si scrive; uscendo dal campo si salva (col salvataggio automatico), o col tasto verde. */
  const field = (
    scope: string,
    f: Field,
    current: string | null,
    save: (patch: Partial<WordText>) => boolean,
    props: {
      placeholder: string;
      multiline?: boolean;
      size?: number;
      bold?: boolean;
      speak?: { lang: string; once?: boolean };
      tint?: string;
    },
  ) => {
    const isWord = scope === id;
    const input = (
      <TextInput
        testID={`lw-${isWord ? '' : 'kid-'}${f}${isWord ? '' : `-${scope}`}`}
        value={edits[key(scope, f)] ?? current ?? ''}
        onChangeText={(v) => setEdits({ ...edits, [key(scope, f)]: v })}
        onBlur={() => {
          // the forms under the word save when you leave the field; the word itself with the save button, or by
          // itself while you write when automatic saving is on (above)
          if (isNew) return;
          if (!isWord || autosave) commit(scope, [f], save);
        }}
        placeholder={props.placeholder}
        placeholderTextColor={th.text3}
        multiline={props.multiline}
        autoCorrect={false}
        style={{
          color: th.text,
          fontSize: props.size ?? 16,
          fontWeight: props.bold ? '800' : '400',
          letterSpacing: props.bold ? -0.4 : 0,
          backgroundColor: props.tint ?? th.surface2,
          borderRadius: 12,
          paddingHorizontal: 13,
          paddingVertical: props.bold ? 11 : 10,
          minHeight: props.multiline ? 70 : undefined,
          textAlignVertical: props.multiline ? 'top' : 'center',
        }}
      />
    );
    if (!props.speak) return input;
    const spoken = isNew
      ? (edits[key(scope, f)] ?? '')
      : isWord
        ? f === 'word'
          ? word.word
          : word.translation
        : null;
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>{input}</View>
        <SpeakButton
          testID={`lw-speak-${f}${isWord ? '' : `-${scope}`}`}
          text={spoken ?? current ?? ''}
          lang={props.speak.lang}
          once={props.speak.once}
        />
      </View>
    );
  };

  /** A section card with the coloured line on its left, like the question and answer of a study card. */
  const section = (accent: string, children: React.ReactNode) => (
    <Card style={{ paddingVertical: 14, paddingLeft: 20, paddingRight: 16, gap: 10 }}>
      <View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 5,
          backgroundColor: accent,
        }}
      />
      {children}
    </Card>
  );

  /** The title of a section: a flag (or an icon), the name, and «(optional)». */
  const head = (lead: React.ReactNode, label: string, color: string, optional?: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
      {lead}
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
      {optional ? (
        <Text style={{ color: th.text3, fontSize: 11, fontWeight: '600' }}>
          {t('fcv.facoltativo')}
        </Text>
      ) : null}
    </View>
  );

  /** What is written now in one of the word's fields (being edited, or saved). */
  const now_ = (f: Field): string => edits[key(id, f)] ?? word[f] ?? '';
  // the other words of the course written the same (case and accents aside); a sub-card is not checked
  const fold = (x: string | null | undefined) =>
    (x ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  const typed = fold(now_('word'));
  const sameWords =
    isChild || !typed
      ? []
      : courseWords.filter((w) => w.uuid !== id && fold(w.word) === typed).slice(0, 3);

  /**
   * «Fill in» of the AI assistant, as on the website: the empty fields get what came back; if everything was already
   * filled, the meaning and the example are done again (pressing it then means wanting another one). The example
   * goes to the end of the examples (never twice the same).
   */
  const aiFilled = (r: WordAiFill) => {
    const examples = isNew ? drafts.map((d) => ({ example_text: d })) : repo.examples(id);
    const full = !!(now_('word') && now_('translation') && now_('meaning') && examples.length);
    const patch: Partial<WordText> = {};
    if (!now_('word').trim() && r.word) patch.word = r.word;
    if (!now_('translation').trim() && r.translation) patch.translation = r.translation;
    if ((!now_('meaning').trim() || full) && r.meaning) patch.meaning = r.meaning;
    if (autosave && !isNew) {
      // with automatic saving, what the AI wrote is saved at once (the other fields keep their own edits)
      const rest = { ...edits };
      for (const f of Object.keys(patch) as Field[]) delete rest[key(id, f)];
      if (Object.keys(patch).length && save(patch)) setSavedAt(now());
      setEdits(rest);
    } else {
      const next = { ...edits };
      for (const [f, v] of Object.entries(patch)) next[key(id, f as Field)] = v as string;
      setEdits(next);
    }
    const ex = r.example.trim();
    if (
      ex &&
      (!examples.length || full) &&
      !examples.some((e) => (e.example_text ?? '').trim() === ex)
    ) {
      if (isNew) setDrafts([...drafts, ex]);
      else repo.addExample(id, false, ex);
    }
    changed();
  };

  // with the autosave on, closing saves what was written (a new word only if it has the word); off, it asks first
  // eslint-disable-next-line react-hooks/refs
  leaveAct.current = {
    autosave,
    save: () => {
      if (isNew ? !!now_('word').trim() : dirty) saveWord();
    },
  };
  const close = leave;

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <BarDockProvider>
        <View
          style={{
            paddingTop: Math.max(insets.top - 20, 12),
            paddingBottom: 10,
            paddingHorizontal: 12,
            backgroundColor: th.headerGlass,
            borderBottomWidth: 0.5,
            borderBottomColor: th.hairline,
          }}
        >
          <View testID="lw-savebar" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BarIcon
              testID="lw-close"
              label={t('comune.chiudi')}
              glyph="close"
              color={th.text}
              bg={th.surface2}
              onPress={close}
            />
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <RoundFlag code={learnLang} size={12} />
                <Text
                  numberOfLines={1}
                  style={{
                    flexShrink: 1,
                    color: tone.color,
                    fontSize: 10,
                    fontWeight: '800',
                    letterSpacing: 0.8,
                    textTransform: 'uppercase',
                  }}
                >
                  {t(isNew ? (isChild ? 'fcv.tb_nuova_sotto' : 'fcv.tb_nuova') : 'fcv.tb_modifica')}
                </Text>
              </View>
              <Text
                testID="lw-path"
                numberOfLines={1}
                ellipsizeMode="head"
                onPress={
                  deck
                    ? () => router.push({ pathname: '/lang-deck', params: { id: deck.uuid } })
                    : undefined
                }
                style={{ color: th.text, fontSize: 14, fontWeight: '800', letterSpacing: -0.2 }}
              >
                {path}
              </Text>
            </View>
            {isNew ? (
              <SaveBox
                prefix="lw"
                autosave={autosave}
                onToggleAuto={() => updateLocalPrefs({ fcAutosave: !autosave })}
                savedAt={savedAt}
                dirty={!!now_('word').trim() || dirty}
                canSave={!!now_('word').trim()}
                onSave={saveWord}
              />
            ) : deleting ? (
              <>
                <TextButton
                  testID="lw-delete-cancel"
                  label={t('comune.annulla')}
                  onPress={() => setDeleting(false)}
                />
                <TextButton
                  testID="lw-delete-confirm"
                  danger
                  label={t('comune.elimina')}
                  onPress={() => {
                    if (isChild) repo.removeChild(id);
                    else repo.removeWord(id);
                    changed();
                    release();
                  }}
                />
              </>
            ) : (
              <>
                <BarIcon
                  testID="lw-delete"
                  label={t('vocab.eliminare_parola')}
                  glyph="trash"
                  color={th.red}
                  bg={rgba(th.red, 0.12)}
                  onPress={() => setDeleting(true)}
                />
                <SaveBox
                  prefix="lw"
                  autosave={autosave}
                  onToggleAuto={() => updateLocalPrefs({ fcAutosave: !autosave })}
                  savedAt={savedAt}
                  dirty={dirty}
                  canSave={dirty}
                  onSave={saveWord}
                />
              </>
            )}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40, gap: 14 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {isChild && father ? (
            // as on the website: the way back to the word this sub-card belongs to
            <Card>
              <Pressable
                testID="lw-father"
                accessibilityRole="button"
                onPress={() =>
                  newParent === father.uuid
                    ? router.back()
                    : router.push({ pathname: '/lang-word', params: { id: father.uuid } })
                }
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }}
              >
                <View style={{ transform: [{ rotate: '180deg' }] }}>
                  <Glyph name="chev" size={15} color={tone.color} stroke={2.6} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={{
                      color: th.text3,
                      fontSize: 11,
                      fontWeight: '800',
                      letterSpacing: 1,
                      textTransform: 'uppercase',
                    }}
                  >
                    {t('fc.vis_fcv_carta_padre')}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={{ color: th.text, fontSize: 17, fontWeight: '800' }}
                  >
                    {father.word}
                  </Text>
                </View>
              </Pressable>
            </Card>
          ) : null}

          {isNew && !isChild ? (
            <>
              {/* as on the website: many words at once, then the category the word goes in */}
              <PillButton
                testID="lw-bulk"
                label={t('fc.nc_molte')}
                tone={tone}
                glyph="plus"
                onPress={() => {
                  // the website's Bulk entry page (fc_insert.php), in this deck
                  if (newDeck)
                    router.replace({ pathname: '/fc-insert', params: { deck: newDeck } });
                }}
              />
              <Card
                style={{
                  paddingVertical: 12,
                  paddingHorizontal: 16,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <Text style={{ color: th.text, fontSize: 16, fontWeight: '800' }}>
                  {t('vocab.cat_categoria')}
                </Text>
                <Pressable
                  testID="lw-category"
                  accessibilityRole="button"
                  onPress={() => setMoving(true)}
                  style={{
                    flexShrink: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingVertical: 8,
                    paddingHorizontal: 14,
                    borderRadius: 999,
                    backgroundColor: tone.color,
                  }}
                >
                  <Glyph name="folder" size={15} color="#fff" />
                  <Text
                    numberOfLines={1}
                    style={{ flexShrink: 1, color: '#fff', fontSize: 15, fontWeight: '800' }}
                  >
                    {deck?.name ?? t('fc.ifc_scegli_cat')}
                  </Text>
                  <View style={{ transform: [{ rotate: '90deg' }] }}>
                    <Glyph name="chev" size={13} color="#fff" stroke={2.6} />
                  </View>
                </Pressable>
              </Card>
            </>
          ) : null}

          {/* the word, in the language being learnt */}
          {section(
            th.orange,
            <>
              {head(
                <RoundFlag code={learnLang} size={14} />,
                langName(learnLang, ui, false),
                th.orange,
              )}
              {field(id, 'word', word.word, save, {
                placeholder: t('fcv.ph_parola'),
                size: 24,
                bold: true,
                speak: { lang: learnVoice },
              })}
              {sameWords.map((w) => (
                // already in the course (Nico ended up with «give me» twice): one tap opens the one there is
                <Pressable
                  key={w.uuid}
                  testID={`lw-same-${w.uuid}`}
                  accessibilityRole="button"
                  onPress={() => router.push({ pathname: '/lang-word', params: { id: w.uuid } })}
                  style={{
                    marginTop: 8,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    padding: 10,
                    borderRadius: 12,
                    backgroundColor: `${th.orange}22`,
                  }}
                >
                  <Text style={{ fontSize: 14 }}>⚠️</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: th.orange, fontSize: 13, fontWeight: '800' }}>
                      {t('vocab.gia_presente', {
                        categoria: decks.find((d) => d.uuid === w.category_uuid)?.name ?? '',
                      })}
                    </Text>
                    <Text numberOfLines={1} style={{ color: th.text2, fontSize: 13 }}>
                      {w.word}
                      {w.translation ? ` — ${w.translation}` : ''}
                    </Text>
                  </View>
                  <Text style={{ color: th.orange, fontSize: 13, fontWeight: '800' }}>
                    {t('comune.apri')}
                  </Text>
                </Pressable>
              ))}
            </>,
          )}

          {/* the AI assistant (as on the website): fill in the fields, or draw a picture */}
          {course ? (
            <Card style={{ paddingVertical: 14, paddingHorizontal: 16 }}>
              <WordAiBox
                course={course.uuid}
                read={() => ({
                  word: now_('word'),
                  translation: now_('translation'),
                  example: isNew ? (drafts[0] ?? '') : (repo.examples(id)[0]?.example_text ?? ''),
                })}
                onFilled={aiFilled}
                onDrawn={(file) => {
                  if (isNew) {
                    // kept until the word exists
                    setDraftPic(file);
                    return;
                  }
                  services.media.putFile(table, id, 'image', file.uri, file.mime);
                  services.scheduler.trigger(0);
                  changed();
                }}
              />
            </Card>
          ) : null}

          {/* the translation, and the meaning (in the language being learnt) */}
          {section(
            tone.color,
            <>
              {head(<RoundFlag code={knownLang} size={14} />, t('fcv.traduzione'), tone.color)}
              {field(id, 'translation', word.translation, save, {
                placeholder: t('fcv.ph_traduzione'),
                speak: { lang: knownVoice, once: true },
              })}
              {head(null, t('fcv.significato'), th.text3, true)}
              {field(id, 'meaning', word.meaning, save, {
                placeholder: t('fcv.ph_significato'),
                multiline: true,
              })}
            </>,
          )}

          {error ? (
            <Text testID="lw-error" style={{ color: th.red, paddingHorizontal: 4 }}>
              {error}
            </Text>
          ) : null}

          {/* the examples */}
          {section(
            th.purple,
            <>
              {head(
                <SvgXml xml={EXAMPLES_ICON(th.purple)} width={14} height={14} />,
                t('fcv.es_titolo'),
                th.purple,
              )}
              {isNew ? (
                <View style={{ gap: 8 }}>
                  {drafts.map((d, i) => (
                    <View
                      key={`${i}-${d}`}
                      testID={`lw-draft-ex-${i}`}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                    >
                      <Text style={{ flex: 1, color: th.text, fontSize: 15 }}>{d}</Text>
                      <TextButton
                        danger
                        testID={`lw-draft-ex-remove-${i}`}
                        label={t('comune.elimina')}
                        onPress={() => setDrafts(drafts.filter((_, j) => j !== i))}
                      />
                    </View>
                  ))}
                  <TextInput
                    testID="lw-draft-ex"
                    value={draftEx}
                    onChangeText={setDraftEx}
                    placeholder={t('fcv.es_ph_nuovo')}
                    placeholderTextColor={th.text3}
                    multiline
                    style={{
                      color: th.text,
                      fontSize: 15,
                      backgroundColor: th.surface2,
                      borderRadius: 12,
                      paddingHorizontal: 13,
                      paddingVertical: 10,
                      minHeight: 60,
                      textAlignVertical: 'top',
                    }}
                  />
                  <PillButton
                    testID="lw-draft-ex-add"
                    label={t('fcv.es_aggiungi')}
                    tone={tone}
                    glyph="plus"
                    disabled={!draftEx.trim()}
                    onPress={() => {
                      setDrafts([...drafts, draftEx.trim()]);
                      setDraftEx('');
                    }}
                  />
                  <Text style={{ color: th.text3, fontSize: 13 }}>{t('fcv.es_con_parola')}</Text>
                </View>
              ) : (
                <ExamplesBlock
                  repo={repo}
                  target={id}
                  word={word.word}
                  voice={learnVoice}
                  isChild={isChild}
                  tag="lw"
                  onChange={changed}
                  hideTitle
                />
              )}
            </>,
          )}

          {/* the picture (a new word gets it once it exists, or from the AI) */}
          {isNew ? null : (
            <Card style={{ paddingVertical: 14, paddingHorizontal: 16, gap: 10 }}>
              <Eyebrow label={t('fcv.immagine')} color={th.text3} />
              <ImageField
                testID="lw-imgfield"
                table={table}
                uuid={id}
                slot="image"
                name={word.image}
                folder="vocab"
                label={t('vocab.immagine')}
              />
            </Card>
          )}

          {/* the notes: the yellow paper slip, as they look in the deck */}
          {section(
            '#E0A800',
            <>
              {head(
                <SvgXml xml={NOTE_ICON('#B38600')} width={14} height={14} />,
                t('fcv.note'),
                '#B38600',
                true,
              )}
              {field(id, 'notes', word.notes, save, {
                placeholder: t('fcv.ph_note'),
                multiline: true,
                tint: 'rgba(255,214,10,0.12)',
              })}
            </>,
          )}

          {isNew ? null : (
            <>
              <Card style={{ paddingVertical: 6, paddingHorizontal: 16 }}>
                <ToggleRow
                  testID="lw-learnt"
                  label={t('fchub.app_segna_imparata')}
                  value={learnt.has(id)}
                  color={th.green}
                  icon={
                    <Glyph
                      name="check"
                      size={16}
                      color={learnt.has(id) ? th.green : th.text3}
                      stroke={2.6}
                    />
                  }
                  onChange={(v) => {
                    repo.setLearnt(id, isChild, v);
                    changed();
                  }}
                />
                <View style={{ height: 0.5, backgroundColor: th.hairline, marginLeft: 44 }} />
                <ToggleRow
                  testID="lw-fav"
                  label={t('fchub.app_preferita')}
                  value={favorites.has(id)}
                  color="#FF2D55"
                  icon={
                    <HoIcon
                      name="heart"
                      size={16}
                      color={favorites.has(id) ? '#FF2D55' : th.text3}
                      sw={2.4}
                    />
                  }
                  onChange={(v) => {
                    repo.setFavorite(id, isChild, v);
                    changed();
                  }}
                />
              </Card>

              {/* the forms under the word (plural, conjugations…): a sub-card has none */}
              {isChild ? null : (
                <View style={{ gap: 10 }}>
                  <SectionHead
                    icon={<Glyph name="card" size={14} color={th.text3} stroke={2.3} />}
                    label={t('fchub.app_figlie')}
                  />
                  {kids.map((k) => (
                    <Card key={k.uuid} style={{ padding: 12, gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Pressable
                          testID={`lw-kid-learnt-${k.uuid}`}
                          accessibilityRole="checkbox"
                          accessibilityLabel={t('fchub.app_segna_imparata')}
                          accessibilityState={{ checked: learnt.has(k.uuid) }}
                          hitSlop={6}
                          onPress={() => {
                            repo.setLearnt(k.uuid, true, !learnt.has(k.uuid));
                            changed();
                          }}
                          style={{
                            width: 28,
                            height: 28,
                            borderRadius: 14,
                            alignItems: 'center',
                            justifyContent: 'center',
                            backgroundColor: learnt.has(k.uuid)
                              ? rgba(th.green, 0.16)
                              : th.surface2,
                          }}
                        >
                          <Glyph
                            name="check"
                            size={14}
                            color={learnt.has(k.uuid) ? th.green : th.text3}
                            stroke={2.6}
                          />
                        </Pressable>
                        <View style={{ flex: 1, gap: 6 }}>
                          {field(k.uuid, 'word', k.word, (p) => repo.updateChild(k.uuid, p), {
                            placeholder: t('fcv.ph_parola'),
                            bold: true,
                            speak: { lang: learnVoice },
                          })}
                          {field(
                            k.uuid,
                            'translation',
                            k.translation,
                            (p) => repo.updateChild(k.uuid, p),
                            {
                              placeholder: t('fcv.ph_traduzione'),
                              speak: { lang: knownVoice, once: true },
                            },
                          )}
                        </View>
                        <Pressable
                          testID={`lw-kid-fav-${k.uuid}`}
                          accessibilityRole="button"
                          accessibilityLabel={t('fchub.app_preferita')}
                          accessibilityState={{ selected: favorites.has(k.uuid) }}
                          hitSlop={6}
                          onPress={() => {
                            repo.setFavorite(k.uuid, true, !favorites.has(k.uuid));
                            changed();
                          }}
                        >
                          <HoIcon
                            name="heart"
                            size={18}
                            color={favorites.has(k.uuid) ? '#FF2D55' : th.text3}
                            sw={2.4}
                          />
                        </Pressable>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <TextButton
                          testID={`lw-kid-more-${k.uuid}`}
                          label={`${t('fcv.es_titolo')} ${openKid === k.uuid ? '▲' : '▼'}`}
                          onPress={() => setOpenKid(openKid === k.uuid ? null : k.uuid)}
                        />
                        <TextButton
                          testID={`lw-kid-open-${k.uuid}`}
                          label={t('comune.modifica')}
                          onPress={() =>
                            router.push({ pathname: '/lang-word', params: { id: k.uuid } })
                          }
                        />
                        <TextButton
                          danger
                          testID={`lw-kid-delete-${k.uuid}`}
                          label={t('comune.elimina')}
                          onPress={() => {
                            repo.removeChild(k.uuid);
                            changed();
                          }}
                        />
                      </View>
                      {openKid === k.uuid ? (
                        <ImageField
                          testID={`lw-kid-imgfield-${k.uuid}`}
                          table="fc_vocab_subcards"
                          uuid={k.uuid}
                          slot="image"
                          name={k.image}
                          folder="vocab"
                          label={t('vocab.immagine')}
                        />
                      ) : null}
                      {openKid === k.uuid ? (
                        <ExamplesBlock
                          repo={repo}
                          target={k.uuid}
                          word={k.word}
                          voice={learnVoice}
                          isChild
                          tag={`lw-kid-${k.uuid}`}
                          onChange={changed}
                        />
                      ) : null}
                    </Card>
                  ))}
                  {/* a new sub-card opens its own page, as on the website («Add a sub-card») */}
                  <PillButton
                    testID="lw-kid-add"
                    label={t('fc.mfc_aggiungi_sottocarta')}
                    tone={tone}
                    glyph="plus"
                    onPress={() => {
                      if (dirty) saveWord();
                      router.push({ pathname: '/lang-word', params: { parent: id } });
                    }}
                  />
                </View>
              )}

              {isChild ? null : (
                <Card>
                  <Pressable
                    testID="lw-move"
                    accessibilityRole="button"
                    onPress={() => setMoving(true)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14 }}
                  >
                    <Glyph name="folder" size={18} color={tone.color} />
                    <Text style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '600' }}>
                      {t('fc.app_sposta_carta')}
                    </Text>
                    <Glyph name="chev" size={16} color={th.text3} stroke={2.4} />
                  </Pressable>
                </Card>
              )}
            </>
          )}
        </ScrollView>
      </BarDockProvider>
      {moving ? (
        <Sheet
          visible
          title={t('fc.app_sposta_carta')}
          th={ht}
          onClose={() => setMoving(false)}
          testID="lw-move-sheet"
        >
          <View style={{ padding: 14, paddingBottom: 24 }}>
            <DeckPicker
              decks={decks}
              value={word.category_uuid}
              onPick={(p) => {
                if (isNew) {
                  if (p) setNewDeck(p);
                } else if (p && p !== word.category_uuid) repo.moveWord(id, p);
                setMoving(false);
                changed();
              }}
            />
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}
