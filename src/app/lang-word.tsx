import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Image } from 'expo-image';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import type { PickedFile } from '@/core/media/pickImage';
import { useTheme } from '@/core/theme/ThemeProvider';
import { BarDockProvider } from '@/features/flashcards/BarDock';
import { CardImage } from '@/features/flashcards/CardImage';
import { DeckPicker } from '@/features/flashcards/DeckPicker';
import {
  AddMore,
  BackToFather,
  BulkCard,
  CategoryCard,
  EditorBar,
  EditorSection,
  EditorTitle,
  FamilySection,
  SubCardsSection,
  type FamilyCard,
} from '@/features/flashcards/EditorLook';
import { PickSubCards } from '@/features/flashcards/PickSubCards';
import { type LeaveAct, useLeaveGuard } from '@/features/flashcards/SaveBar';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { ExamplesBlock, type ExampleStore } from '@/features/languages/ExamplesBlock';
import { langName, langVoice } from '@/features/languages/langs';
import { CHILD_TRANSLATION_MAX, type WordExample, type WordText } from '@/features/languages/repo';
import { RoundFlag } from '@/features/languages/VocabCardBody';
import { WordAiBox, type WordAiFill } from '@/features/languages/WordAiBox';
import { ImageCompare } from '@/features/media/ImageCompare';
import { UploadNote } from '@/features/media/UploadNote';
import { TextButton } from '@/ui/kit';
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

/** The words written the same, case and accents aside. */
const fold = (x: string | null | undefined) =>
  (x ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const asCard = (w: { uuid: string; word: string; translation: string | null }): FamilyCard => ({
  uuid: w.uuid,
  front: w.word,
  back: w.translation ?? '',
});

/**
 * One word, drawn as the website's page (fc_card_edit.php), section by section: category, the word, the AI assistant,
 * translation and meaning, examples, image, notes, its sub-cards, and the button for another card in the deck. A
 * sub-card (`id` of one) has its father and siblings instead of the sub-cards.
 *
 * NEW WORD (`?deck=`) and NEW SUB-CARD (`?parent=`): the same page in insert mode. The first save creates it with its
 * examples and its picture, and from then the page is its editor. Learnt and favourite are not here, as on the
 * website: they are in the deck and in the game.
 */
export default function LangWordScreen() {
  const p = useLocalSearchParams<{ id?: string; deck?: string; parent?: string; n?: string }>();
  // «another card» replaces this page with an empty one of the same kind: `n` makes it start from nothing
  return <WordPage key={[p.id, p.deck, p.parent, p.n].join('|')} />;
}

function WordPage() {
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
  const [drafts, setDrafts] = useState<WordExample[]>([]);
  const [draftEx, setDraftEx] = useState('');
  // the picture chosen or marked for removal: it counts from the next save, as on the website
  const [picked, setPicked] = useState<PickedFile | null>(null);
  const [removing, setRemoving] = useState(false);
  // the page to go to once everything here is saved («another card»)
  const [next, setNext] = useState<Href | null>(null);
  const id: string | undefined =
    typeof params.id === 'string'
      ? params.id
      : (createdId ?? (newDeck || newParent ? NEW : undefined));
  const isNew = id === NEW;
  const { services, version, changed, localPrefs, updateLocalPrefs } = useApp();

  const [edits, setEdits] = useState<Partial<Record<string, string>>>({});
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [moving, setMoving] = useState(false);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // leaving with something written and not saved: saved with the autosave on, otherwise asked (useLeaveGuard)
  const leaveAct = useRef<LeaveAct | null>(null);
  const unsaved =
    Object.values(edits).some((v) => v !== undefined) ||
    (isNew && drafts.length > 0) ||
    !!draftEx.trim() ||
    !!picked ||
    removing;
  const { leave, release } = useLeaveGuard(unsaved, leaveAct);
  useEffect(() => {
    if (next && !unsaved) router.replace(next);
  }, [next, unsaved, router]);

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
      siblings: father ? repo.children(father.uuid) : [],
      examples: id === NEW ? [] : repo.examples(id),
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
  }, [edits, picked, removing, localPrefs.fcAutosave]);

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
  const { word, deck, decks, kids, siblings, isChild, father, courseWords } = data;
  const repo = services.languages;
  /** Saves the word (or the sub-card) itself. */
  const save = (p: Partial<WordText>) =>
    isChild ? repo.updateChild(id, p) : repo.updateWord(id, p);
  const table = isChild ? 'fc_vocab_subcards' : 'fc_vocab_cards';
  const key = (f: Field) => `${id}:${f}`;
  const course = deck ? repo.course(deck.course_uuid) : null;
  const learnLang = course?.learn_lang ?? 'en-GB';
  const knownLang = course?.known_lang ?? 'it';
  const learnVoice = langVoice(learnLang);
  const ui = i18n.language?.startsWith('it') ? 'it' : 'en';
  const deckColor = deck?.color ?? th.brand;
  const autosave = localPrefs.fcAutosave;

  const mine: Field[] = ['word', 'translation', 'meaning', 'notes'];
  /** What is written now in one of the fields (being edited, or saved). */
  const written = (f: Field): string => edits[key(f)] ?? word[f] ?? '';
  const patchOf = (fields: readonly Field[]): Partial<WordText> => {
    const patch: Partial<WordText> = {};
    for (const f of fields) {
      const v = edits[key(f)];
      if (v !== undefined) patch[f] = v;
    }
    return patch;
  };
  const dirty = Object.keys(patchOf(mine)).length > 0 || !!picked || removing;

  /** Saves the texts of some fields: an empty word is not saved and goes back to what it was. */
  const commit = (fields: readonly Field[]) => {
    const patch = patchOf(fields);
    if (!Object.keys(patch).length) return;
    const ok = save(patch);
    setError(ok ? null : t('vocab.mi_serve_minimo'));
    const rest = { ...edits };
    for (const f of fields) delete rest[key(f)];
    setEdits(rest);
    if (ok) setSavedAt(now());
    changed();
  };
  const putImage = (uuid: string, file: PickedFile) => {
    services.media.putFile(table, uuid, 'image', file.uri, file.mime);
    services.scheduler.trigger(0);
  };
  /** The picture chosen here: with automatic saving it is the word's at once, otherwise it waits for the save. */
  const choosePicture = (file: PickedFile) => {
    setRemoving(false);
    if (isNew || !autosave) {
      setPicked(file);
      return;
    }
    putImage(id, file);
    setSavedAt(now());
    changed();
  };
  /** The first save creates it, with the examples and the picture chosen here. */
  const createWord = (withDraft: boolean) => {
    if (created.current) return;
    const patch = patchOf(mine) as WordText;
    const uuid = isChild
      ? father
        ? repo.addChild(father.uuid, patch)
        : null
      : newDeck
        ? repo.addWord(newDeck, patch)
        : null;
    if (!uuid) {
      setError(t('vocab.mi_serve_minimo'));
      return;
    }
    for (const ex of drafts) {
      const made = repo.addExample(uuid, isChild, ex.example_text ?? '');
      if (made && ex.gap_text) repo.setExampleGap(made, ex.gap_text);
    }
    if (withDraft && draftEx.trim()) {
      repo.addExample(uuid, isChild, draftEx);
      setDraftEx('');
    }
    if (picked) putImage(uuid, picked);
    created.current = uuid;
    setError(null);
    setEdits({});
    setDrafts([]);
    setPicked(null);
    setCreatedId(uuid);
    setSavedAt(now());
    changed();
  };
  /** Saves everything on the page. `withDraft`: also a sentence written and not added yet (never by itself). */
  const saveWord = (withDraft: boolean) => {
    if (isNew) {
      createWord(withDraft);
      return;
    }
    if (picked) putImage(id, picked);
    else if (removing) {
      services.media.removeFile(table, id, 'image');
      services.scheduler.trigger(0);
    }
    if (withDraft && draftEx.trim()) {
      repo.addExample(id, isChild, draftEx);
      setDraftEx('');
    }
    setPicked(null);
    setRemoving(false);
    setSavedAt(now());
    commit(mine);
    changed();
  };
  // the latest save (with the latest edits) for the timer above, which is set before the early returns
  // eslint-disable-next-line react-hooks/refs
  autoSave.current =
    autosave && (isNew ? !!written('word').trim() : dirty) ? () => saveWord(false) : null;

  /** A field: with automatic saving, leaving it saves it. */
  const field = (
    f: Field,
    placeholder: string,
    look: {
      size: number;
      weight: '500' | '600' | '700';
      padY: number;
      padX: number;
      minHeight?: number;
      tint?: string;
    },
  ) => (
    <TextInput
      testID={`lw-${f}`}
      value={edits[key(f)] ?? word[f] ?? ''}
      onChangeText={(v) => setEdits({ ...edits, [key(f)]: v })}
      onBlur={() => {
        if (!isNew && autosave) commit([f]);
      }}
      placeholder={placeholder}
      placeholderTextColor={th.text3}
      multiline={!!look.minHeight}
      autoCorrect={false}
      style={{
        color: th.text,
        fontSize: look.size,
        fontWeight: look.weight,
        backgroundColor: look.tint ?? th.surface2,
        borderRadius: 13,
        borderWidth: 0.5,
        borderColor: th.hairline,
        paddingHorizontal: look.padX,
        paddingVertical: look.padY,
        minHeight: look.minHeight,
        textAlignVertical: look.minHeight ? 'top' : 'center',
      }}
    />
  );

  // the other words of the course written the same; a sub-card is not checked
  const typed = fold(written('word'));
  const sameWords =
    isChild || !typed
      ? []
      : courseWords.filter((w) => w.uuid !== id && fold(w.word) === typed).slice(0, 3);

  /** The examples: of the word, or kept here until it exists (they are saved with it). */
  const examples = isNew ? drafts : data.examples;
  const store: ExampleStore = isNew
    ? {
        examples: () => drafts,
        addExample: (_target, _child, text) => {
          const example_text = text.trim();
          if (!example_text) return null;
          const uuid = `draft-${now()}-${drafts.length}`;
          setDrafts([
            ...drafts,
            {
              uuid,
              card_uuid: null,
              child_uuid: null,
              example_text,
              gap_text: null,
              example_image: null,
              example_audio: null,
            },
          ]);
          return uuid;
        },
        updateExample: (uuid, text) => {
          setDrafts(drafts.map((d) => (d.uuid === uuid ? { ...d, example_text: text } : d)));
          return true;
        },
        setExampleGap: (uuid, gap) => {
          setDrafts(drafts.map((d) => (d.uuid === uuid ? { ...d, gap_text: gap || null } : d)));
          return true;
        },
        removeExample: (uuid) => setDrafts(drafts.filter((d) => d.uuid !== uuid)),
      }
    : repo;

  /**
   * «Fill in» of the AI assistant, as on the website: the empty fields get what came back; if everything was already
   * filled, the meaning and the example are done again (pressing it then means wanting another one). The example
   * goes to the end of the examples (never twice the same).
   */
  const aiFilled = (r: WordAiFill) => {
    const full = !!(
      written('word') &&
      written('translation') &&
      written('meaning') &&
      examples.length
    );
    const patch: Partial<WordText> = {};
    if (!written('word').trim() && r.word) patch.word = r.word;
    if (!written('translation').trim() && r.translation) patch.translation = r.translation;
    if ((!written('meaning').trim() || full) && r.meaning) patch.meaning = r.meaning;
    if (autosave && !isNew) {
      // with automatic saving, what the AI wrote is saved at once (the other fields keep their own edits)
      const rest = { ...edits };
      for (const f of Object.keys(patch) as Field[]) delete rest[key(f)];
      if (Object.keys(patch).length && save(patch)) setSavedAt(now());
      setEdits(rest);
    } else {
      const filled = { ...edits };
      for (const [f, v] of Object.entries(patch)) filled[key(f as Field)] = v as string;
      setEdits(filled);
    }
    const ex = r.example.trim();
    if (
      ex &&
      (!examples.length || full) &&
      !examples.some((e) => (e.example_text ?? '').trim() === ex)
    ) {
      store.addExample(id, isChild, ex);
    }
    changed();
  };

  // with the autosave on, closing saves what was written (a new word only if it has the word); off, it asks first
  // eslint-disable-next-line react-hooks/refs
  leaveAct.current = {
    autosave,
    save: () => {
      if (isNew ? !!written('word').trim() : unsaved) saveWord(true);
    },
  };
  /** Opens another page over this one: what was written here is saved first, as on the website. */
  const open = (params: { id: string } | { parent: string }) => {
    if (!isNew && unsaved) saveWord(true);
    router.push({ pathname: '/lang-word', params });
  };
  const toFather = () => {
    if (!father) return;
    // from its word's page (a new sub-card just asked for): simply back to it
    if (newParent === father.uuid) leave();
    else open({ id: father.uuid });
  };
  /** Another card in the place of this one. */
  const another = (params: { deck: string } | { parent: string }) => {
    if (unsaved) saveWord(true);
    setNext({ pathname: '/lang-word', params: { ...params, n: String(now()) } });
  };

  const waiting = isNew ? undefined : services.media.pending(table, id, 'image');
  const current =
    waiting?.op === 'delete' || isNew ? null : waiting?.op === 'put' ? (
      <Image
        testID="lw-image-local"
        source={{ uri: waiting.uri ?? undefined }}
        contentFit="contain"
        accessibilityIgnoresInvertColors
        style={{ width: '100%', height: 96, borderRadius: 9 }}
      />
    ) : word.image ? (
      <CardImage testID="lw-image-remote" name={word.image} folder="vocab" height={96} />
    ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <BarDockProvider>
        <EditorBar
          prefix="lw"
          top={insets.top}
          lead={<RoundFlag code={learnLang} size={14} />}
          over={langName(learnLang, ui, false)}
          title={t(isNew ? (isChild ? 'fcv.tb_nuova_sotto' : 'fcv.tb_nuova') : 'fcv.tb_modifica')}
          onClose={leave}
          onDelete={
            isNew
              ? undefined
              : () => {
                  if (isChild) repo.removeChild(id);
                  else repo.removeWord(id);
                  changed();
                  release();
                }
          }
          autosave={autosave}
          onToggleAuto={() => updateLocalPrefs({ fcAutosave: !autosave })}
          savedAt={savedAt}
          dirty={isNew ? !!written('word').trim() : unsaved}
          onSave={() => saveWord(true)}
        />

        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: insets.bottom + 40, gap: 14 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {isChild ? <BackToFather testID="lw-father" onPress={toFather} /> : null}
          {isNew && !isChild ? (
            <BulkCard
              testID="lw-bulk"
              color={deckColor}
              onPress={() => {
                // the website's Bulk entry page (fc_insert.php), in this deck
                if (newDeck) router.replace({ pathname: '/fc-insert', params: { deck: newDeck } });
              }}
            />
          ) : null}
          <CategoryCard
            testID="lw-category"
            name={deck?.name ?? null}
            color={deckColor}
            onPress={isChild ? undefined : () => setMoving(true)}
          />

          {/* the word, in the language being learnt */}
          <EditorSection accent={th.blue}>
            <EditorTitle
              lead={<RoundFlag code={learnLang} size={18} />}
              label={langName(learnLang, ui, false)}
              color={th.blue}
              right={
                <SpeakButton
                  testID="lw-speak-word"
                  text={written('word')}
                  lang={learnVoice}
                  look="title"
                />
              }
            />
            {field('word', t('fcv.ph_parola'), { size: 22, weight: '700', padY: 14, padX: 16 })}
            {sameWords.map((w) => (
              // already in the course (Nico ended up with «give me» twice): one tap opens the one there is
              <Pressable
                key={w.uuid}
                testID={`lw-same-${w.uuid}`}
                accessibilityRole="button"
                onPress={() => open({ id: w.uuid })}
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
          </EditorSection>

          {/* the AI assistant (as on the website): fill in the fields, or draw a picture */}
          {course ? (
            <EditorSection>
              <WordAiBox
                course={course.uuid}
                read={() => ({
                  word: written('word'),
                  translation: written('translation'),
                  example: examples[0]?.example_text ?? '',
                })}
                onFilled={aiFilled}
                onDrawn={choosePicture}
              />
            </EditorSection>
          ) : null}

          {/* the translation, and the meaning (in the language being learnt) */}
          <EditorSection accent={th.green}>
            <EditorTitle
              lead={<RoundFlag code={knownLang} size={18} />}
              label={t('fcv.traduzione')}
              color={th.green}
            />
            {field('translation', t('fcv.ph_traduzione'), {
              size: 17,
              weight: '600',
              padY: 12,
              padX: 14,
            })}
            <Text
              style={{
                color: th.text2,
                fontSize: 11.5,
                fontWeight: '800',
                letterSpacing: 0.5,
                textTransform: 'uppercase',
                marginTop: 14,
                marginBottom: 7,
                marginHorizontal: 2,
              }}
            >
              {t('fcv.significato')}{' '}
              <Text style={{ fontWeight: '600', letterSpacing: 0, textTransform: 'none' }}>
                {t('fcv.facoltativo')}
              </Text>
            </Text>
            {field('meaning', t('fcv.ph_significato'), {
              size: 15,
              weight: '500',
              padY: 12,
              padX: 14,
              minHeight: 66,
            })}
          </EditorSection>

          {error ? (
            <Text testID="lw-error" style={{ color: th.red, paddingHorizontal: 4 }}>
              {error}
            </Text>
          ) : null}

          <EditorSection>
            <EditorTitle
              lead={<SvgXml xml={EXAMPLES_ICON(th.purple)} width={16} height={16} />}
              label={t('fcv.es_titolo')}
              color={th.purple}
              count={examples.length}
            />
            <ExamplesBlock
              repo={store}
              target={id}
              word={written('word')}
              voice={learnVoice}
              isChild={isChild}
              tag="lw"
              onChange={changed}
              draft={draftEx}
              onDraft={setDraftEx}
              hideTitle
            />
            {isNew ? (
              <Text style={{ color: th.text3, fontSize: 12, marginTop: 9, marginHorizontal: 6 }}>
                {t('fcv.es_con_parola')}
              </Text>
            ) : null}
          </EditorSection>

          <EditorSection>
            <EditorTitle label={t('fcv.immagine')} />
            <ImageCompare
              testID="lw-imgfield"
              current={current}
              picked={picked}
              removing={removing}
              onPicked={choosePicture}
              onRemoving={setRemoving}
              note={
                waiting ? <UploadNote testID="lw-imgfield-waiting" failed={waiting.failed} /> : null
              }
            />
          </EditorSection>

          <EditorSection>
            <EditorTitle
              lead={<SvgXml xml={NOTE_ICON('#E0A800')} width={16} height={16} />}
              label={t('fcv.note')}
              optional
            />
            {field('notes', t('fcv.ph_note'), {
              size: 15,
              weight: '500',
              padY: 12,
              padX: 14,
              minHeight: 87,
              tint: 'rgba(255,214,10,0.12)',
            })}
          </EditorSection>

          {isChild && father ? (
            <FamilySection
              prefix="lw"
              father={asCard(father)}
              siblings={siblings.map(asCard)}
              here={isNew ? null : id}
              onFather={toFather}
              onOpen={(uuid) => open({ id: uuid })}
            />
          ) : isNew ? null : (
            <SubCardsSection
              prefix="lw"
              cards={kids.map(asCard)}
              onOpen={(uuid) => open({ id: uuid })}
              onAdd={() => open({ parent: id })}
              onPick={() => setPicking(true)}
            />
          )}

          {/* another card, once this one exists */}
          {isNew ? null : isChild && father ? (
            <AddMore
              prefix="lw"
              onSibling={() => another({ parent: father.uuid })}
              onInDeck={() => another({ deck: father.category_uuid })}
            />
          ) : (
            <AddMore prefix="lw" onSibling={() => another({ deck: word.category_uuid })} />
          )}
        </ScrollView>
      </BarDockProvider>
      {picking ? (
        <PickSubCards
          prefix="lw"
          ht={ht}
          cards={decks
            .flatMap((d) => repo.words(d.uuid))
            .filter((w) => w.uuid !== id)
            .map((w) => ({
              uuid: w.uuid,
              deck: w.category_uuid,
              front: w.word,
              back: w.translation ?? '',
              no: w.is_father
                ? 'mother'
                : (w.translation ?? '').length > CHILD_TRANSLATION_MAX
                  ? 'long'
                  : undefined,
            }))}
          decks={decks}
          here={word.category_uuid}
          onAdd={(uuids) => {
            repo.joinWords(id, uuids);
            setPicking(false);
            changed();
          }}
          onClose={() => setPicking(false)}
        />
      ) : null}
      {moving ? (
        <Sheet
          visible
          title={t('fc.ifc_scegli_cat')}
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
