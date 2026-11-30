import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { docHasContent, docToPlain, parseDoc } from '@/features/flashcards/doc';
import { DocView } from '@/features/flashcards/DocView';
import { Glyph, catTones, type CatTones } from '@/features/flashcards/deckUi';
import { DeckPicker } from '@/features/flashcards/DeckPicker';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';
import { BarDockProvider } from '@/features/flashcards/BarDock';
import { CardAudio } from '@/features/flashcards/CardAudio';
import { CardImage } from '@/features/flashcards/CardImage';
import { RichEditor } from '@/features/flashcards/RichEditor';
import { deckMap, deckPath } from '@/features/flashcards/logic';
import { rgba } from '@/features/grades/ui';
import { HoIcon } from '@/features/home/HomeKit';
import {
  AudioPreview,
  MicButton,
  PhotoButton,
  PhotoPreview,
  StageMicButton,
  StagePhotoButton,
  StagedPreview,
  type StagedFile,
} from '@/features/media/MediaIcons';
import { AutoSave, BarIcon, SaveBox } from '@/features/flashcards/SaveBar';
import { Card, TextButton } from '@/ui/kit';

type Side = 'q' | 'a';

/** L'ora di adesso (fuori dal disegno: si chiama solo quando si salva). */
const now = (): number => Date.now();

/**
 * Una carta (o una carta figlia): si legge con il suo formato come sul sito; si scrive come testo semplice.
 * Un testo con formato (grassetto, elenchi, formule…) si legge ma non si riscrive da qui: si può sostituire con testo semplice.
 * Parametri: `id` (carta), `sub` (carta figlia), `deck` (nuova carta in quel mazzo), `parent` (nuova carta figlia sotto quella carta).
 */
export default function CardScreen() {
  const th = useTheme();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    id?: string;
    sub?: string;
    deck?: string;
    parent?: string;
  }>();
  const { services, version, changed, localPrefs, updateLocalPrefs } = useApp();

  const [micFailed, setMicFailed] = useState<{ q: boolean; a: boolean }>({ q: false, a: false });
  const [draft, setDraft] = useState<{ q: string | null; a: string | null }>({ q: null, a: null });
  // ciò che è già salvato (le stesse bozze): sporco = la bozza è diversa
  const [saved, setSaved] = useState<{ q: string | null; a: string | null }>({ q: null, a: null });
  const [savedAt, setSavedAt] = useState<number | null>(null);
  // una carta nuova esiste dal primo salvataggio: da lì in poi è una carta come le altre
  const [born, setBorn] = useState<{ kind: 'card' | 'sub'; id: string } | null>(null);
  const [moving, setMoving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // una carta nuova: la foto e il suono scelti aspettano il primo salvataggio, poi le si attaccano
  const [staged, setStaged] = useState<
    Record<Side, { img: StagedFile | null; aud: StagedFile | null }>
  >({ q: { img: null, aud: null }, a: { img: null, aud: null } });
  const [stagedFailed, setStagedFailed] = useState<{ q: boolean; a: boolean }>({
    q: false,
    a: false,
  });
  const [needText, setNeedText] = useState(false);

  const cid = params.id ?? (born?.kind === 'card' ? born.id : null);
  const sub = params.sub ?? (born?.kind === 'sub' ? born.id : null);
  const isNew = !cid && !sub;
  const isSub = !!sub || !!params.parent;

  const data = useMemo(() => {
    void version;
    if (!services) return null;
    const repo = services.flashcards;
    if (cid) {
      const c = repo.card(cid);
      if (!c) return null;
      return {
        item: {
          q: c.question_desc,
          a: c.answer_desc,
          qImg: c.question_image,
          aImg: c.answer_image,
          qAud: c.question_audio,
          aAud: c.answer_audio,
          media: hasAudio(c),
        },
        deckId: c.category_uuid,
        parentCard: null as string | null,
        subs: repo.subcards(c.uuid),
        decks: repo.decks(),
      };
    }
    if (sub) {
      const s = repo.subcard(sub);
      if (!s) return null;
      const parent = repo.card(s.parent_uuid);
      return {
        item: {
          q: s.question_desc,
          a: s.answer_desc,
          qImg: s.question_image,
          aImg: s.answer_image,
          qAud: s.question_audio,
          aAud: s.answer_audio,
          media: hasAudio(s),
        },
        deckId: parent?.category_uuid ?? null,
        parentCard: s.parent_uuid,
        subs: [],
        decks: repo.decks(),
      };
    }
    if (params.deck && repo.deck(params.deck)) {
      return {
        item: { q: null, a: null, qImg: null, aImg: null, qAud: null, aAud: null, media: false },
        deckId: params.deck,
        parentCard: null,
        subs: [],
        decks: repo.decks(),
      };
    }
    if (params.parent) {
      const p = repo.card(params.parent);
      if (!p) return null;
      return {
        item: { q: null, a: null, qImg: null, aImg: null, qAud: null, aAud: null, media: false },
        deckId: p.category_uuid,
        parentCard: p.uuid,
        subs: [],
        decks: repo.decks(),
      };
    }
    return null;
  }, [services, version, cid, sub, params.deck, params.parent]);

  const target = cid ?? sub ?? null;
  const study = useMemo(() => {
    void version;
    if (!services || !target) return null;
    return {
      learnt: services.study.isLearnt(target),
      favorite: services.study.isFavorite(target),
      examples: services.study.examples(target),
    };
  }, [services, version, target]);

  // un'interruttore o un esempio su una carta non ancora salvata la salva prima: i campi ci sono da subito
  const flags = study ?? {
    learnt: false,
    favorite: false,
    examples: [] as NonNullable<typeof study>['examples'],
  };

  if (!services) return null;
  if (!data) {
    return (
      <View style={{ flex: 1, backgroundColor: th.bg, paddingTop: insets.top + 40, padding: 24 }}>
        <TextButton
          testID="fcc-gone-back"
          label={t('comune.indietro')}
          onPress={() => router.back()}
        />
      </View>
    );
  }
  const repo = services.flashcards;
  const { item } = data;
  const map = deckMap(data.decks);
  const crumbs = data.deckId ? [...deckPath(map, data.deckId), map.get(data.deckId)!] : [];

  const raw = (s: Side) => (s === 'q' ? item.q : item.a);
  const row = sub ?? cid ?? null;
  const table = sub ? 'fc_study_subcards' : 'fc_study_cards';
  const set = (s: Side, v: string | null) => setDraft({ ...draft, [s]: v ?? '' });

  // la bozza è già il campo da salvare ('' = svuotato, null = non toccato); sporco = diversa da ciò che è già salvato
  const hasStaged = staged.q.img || staged.q.aud || staged.a.img || staged.a.aud;
  const dirty = draft.q !== saved.q || draft.a !== saved.a || (isNew && !!hasStaged);
  const canSave = dirty && (!isNew || !!(draft.q || draft.a || hasStaged));
  const autosave = localPrefs.fcAutosave;

  /**
   * Salva la bozza (la carta nuova nasce qui, con la foto e il suono scelti) e resta sulla pagina: con il salvataggio
   * automatico si salva di continuo. Ritorna la carta, o null se non c'è ancora niente da salvare.
   */
  const persist = (): string | null => {
    if (!canSave) return cid ?? sub ?? null;
    const q = draft.q !== null ? draft.q || null : undefined;
    const a = draft.a !== null ? draft.a || null : undefined;
    let made: string | null = cid ?? sub ?? null;
    if (isNew) {
      const id = params.parent
        ? repo.addSubcard(params.parent, q ?? null, a ?? null)
        : repo.addCard(params.deck!, q ?? null, a ?? null);
      if (!id) return null;
      made = id;
      setBorn({ kind: params.parent ? 'sub' : 'card', id });
      const tbl = params.parent ? 'fc_study_subcards' : 'fc_study_cards';
      let files = false;
      (['q', 'a'] as const).forEach((side) => {
        const pre = side === 'q' ? 'question' : 'answer';
        const m = staged[side];
        if (m.img) {
          services.media.putFile(tbl, id, `${pre}_image`, m.img.uri, m.img.mime);
          files = true;
        }
        if (m.aud) {
          services.media.putFile(tbl, id, `${pre}_audio`, m.aud.uri, m.aud.mime);
          files = true;
        }
      });
      if (files) services.scheduler.trigger(0);
      setStaged({ q: { img: null, aud: null }, a: { img: null, aud: null } });
    } else {
      const ok = sub
        ? repo.updateSubcard(sub, { question: q, answer: a })
        : repo.updateCard(cid!, { question: q, answer: a });
      if (!ok) return null;
    }
    setSaved(draft);
    setSavedAt(now());
    changed();
    return made;
  };
  const save = () => void persist();

  /** La carta a cui attaccare esempi e interruttori: se non esiste ancora la si salva adesso (serve almeno un testo o un file). */
  const ensureTarget = (): string | null => {
    const made = target ?? persist();
    setNeedText(!made);
    return made;
  };

  const deck = data.deckId ? map.get(data.deckId) : undefined;
  const tone = catTones(deck?.color ?? th.brand);
  const path = crumbs.map((c) => c.name).join(' › ');

  /**
   * L'esempio si scrive nella sua pagina (come la finestra del sito). La carta, se non c'è ancora, nasce adesso, e le
   * modifiche non salvate si salvano prima: l'IA legge la carta com'è.
   */
  const openExample = (exampleId?: string) => {
    const tgt = ensureTarget();
    if (!tgt) return;
    if (target) persist();
    router.push({
      pathname: '/fc-example',
      params: {
        card: tgt,
        ...(isSub ? { sub: '1' } : {}),
        ...(exampleId ? { id: exampleId } : {}),
      },
    });
  };

  const field = (s: Side) => {
    const label = s === 'q' ? t('fc.ifc_domanda') : t('fc.ifc_risposta');
    const accent = s === 'q' ? th.orange : tone.color;
    return (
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
        <Eyebrow label={label} color={accent} />
        <RichEditor
          testID={`fcc-${s}`}
          value={raw(s)}
          onChange={(v) => set(s, v)}
          placeholder={label}
        />
        {row ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <PhotoButton
                testID={`fcc-${s}-imgfield`}
                table={table}
                uuid={row}
                slot={s === 'q' ? 'question_image' : 'answer_image'}
                name={s === 'q' ? item.qImg : item.aImg}
                color={tone.color}
              />
              <MicButton
                testID={`fcc-${s}-audfield`}
                table={table}
                uuid={row}
                slot={s === 'q' ? 'question_audio' : 'answer_audio'}
                name={s === 'q' ? item.qAud : item.aAud}
                color={tone.color}
                onError={(failed) => setMicFailed({ ...micFailed, [s]: failed })}
              />
            </View>
            <PhotoPreview
              testID={`fcc-${s}-imgfield`}
              table={table}
              uuid={row}
              slot={s === 'q' ? 'question_image' : 'answer_image'}
              name={s === 'q' ? item.qImg : item.aImg}
            />
            <AudioPreview
              testID={`fcc-${s}-audfield`}
              table={table}
              uuid={row}
              slot={s === 'q' ? 'question_audio' : 'answer_audio'}
              name={s === 'q' ? item.qAud : item.aAud}
              failed={micFailed[s]}
            />
          </>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <StagePhotoButton
                testID={`fcc-${s}-imgfield`}
                color={tone.color}
                value={staged[s].img}
                onChange={(f) => setStaged({ ...staged, [s]: { ...staged[s], img: f } })}
              />
              <StageMicButton
                testID={`fcc-${s}-audfield`}
                color={tone.color}
                value={staged[s].aud}
                onChange={(f) => setStaged({ ...staged, [s]: { ...staged[s], aud: f } })}
                onError={(failed) => setStagedFailed({ ...stagedFailed, [s]: failed })}
              />
            </View>
            <StagedPreview
              testID={`fcc-${s}-staged`}
              image={staged[s].img}
              audio={staged[s].aud}
              failed={stagedFailed[s]}
              onClearImage={() => setStaged({ ...staged, [s]: { ...staged[s], img: null } })}
              onClearAudio={() => setStaged({ ...staged, [s]: { ...staged[s], aud: null } })}
            />
          </>
        )}
      </Card>
    );
  };

  const title = isNew
    ? isSub
      ? t('fc.app_nuova_carta_figlia')
      : t('fc.mfc_tb_nuova')
    : t('fc.mfc_tb_modifica');

  const remove = () => {
    if (sub) repo.removeSubcard(sub);
    else repo.removeCard(cid!);
    changed();
    router.back();
  };

  return (
    <View style={{ flex: 1, backgroundColor: th.bg }}>
      <BarDockProvider>
        <View
          style={{
            // la pagina è un foglio: l'area sicura in alto è già in parte coperta, non va contata due volte
            paddingTop: Math.max(insets.top - 20, 12),
            paddingBottom: 10,
            paddingHorizontal: 12,
            backgroundColor: th.headerGlass,
            borderBottomWidth: 0.5,
            borderBottomColor: th.hairline,
          }}
        >
          <AutoSave on={autosave && canSave} onSave={save} />
          <View testID="fcc-savebar" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BarIcon
              testID="fcc-close"
              label={t('comune.chiudi')}
              glyph="close"
              color={th.text}
              bg={th.surface2}
              onPress={() => router.back()}
            />
            <View testID="fcc-hero" style={{ flex: 1, minWidth: 0 }}>
              <Text
                numberOfLines={1}
                style={{
                  color: tone.color,
                  fontSize: 10,
                  fontWeight: '800',
                  letterSpacing: 0.8,
                  textTransform: 'uppercase',
                }}
              >
                {title}
              </Text>
              <Text
                testID="fcc-path"
                numberOfLines={1}
                ellipsizeMode="head"
                style={{ color: th.text, fontSize: 14, fontWeight: '800', letterSpacing: -0.2 }}
              >
                {path || '—'}
              </Text>
            </View>
            {deleting ? (
              <>
                <TextButton
                  testID="fcc-delete-cancel"
                  label={t('comune.annulla')}
                  onPress={() => setDeleting(false)}
                />
                <TextButton
                  testID="fcc-delete-confirm"
                  danger
                  label={t('comune.elimina')}
                  onPress={remove}
                />
              </>
            ) : (
              <>
                {!isNew ? (
                  <BarIcon
                    testID="fcc-delete"
                    label={t('comune.elimina')}
                    glyph="trash"
                    color={th.red}
                    bg={rgba(th.red, 0.12)}
                    onPress={() => setDeleting(true)}
                  />
                ) : null}
                <SaveBox
                  prefix="fcc"
                  autosave={autosave}
                  onToggleAuto={() => updateLocalPrefs({ fcAutosave: !autosave })}
                  savedAt={savedAt}
                  dirty={dirty}
                  canSave={canSave}
                  onSave={save}
                />
              </>
            )}
          </View>
        </View>

        <ScrollView
          contentContainerStyle={{
            padding: 14,
            paddingBottom: insets.bottom + 40,
            gap: 14,
          }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {isNew && !isSub ? (
            <PillButton
              testID="fcc-bulk"
              label={t('fc.nc_molte')}
              tone={tone}
              glyph="plus"
              onPress={() =>
                router.replace({ pathname: '/fc-insert', params: { deck: params.deck } })
              }
            />
          ) : null}
          {field('q')}
          {field('a')}

          {flags ? (
            <Card style={{ paddingVertical: 6, paddingHorizontal: 16 }}>
              <ToggleRow
                testID="fcc-learnt"
                label={t('fc.gm_imparato')}
                value={flags.learnt}
                color={th.green}
                icon={
                  <Glyph
                    name="check"
                    size={16}
                    color={flags.learnt ? th.green : th.text3}
                    stroke={2.6}
                  />
                }
                onChange={(v) => {
                  const tgt = ensureTarget();
                  if (!tgt) return;
                  services.study.setLearnt(tgt, isSub, v);
                  changed();
                }}
              />
              <View style={{ height: 0.5, backgroundColor: th.hairline, marginLeft: 44 }} />
              <ToggleRow
                testID="fcc-favorite"
                label={t('fc.gm_preferiti')}
                value={flags.favorite}
                color="#FF2D55"
                icon={
                  <HoIcon
                    name="heart"
                    size={16}
                    color={flags.favorite ? '#FF2D55' : th.text3}
                    sw={2.4}
                  />
                }
                onChange={(v) => {
                  const tgt = ensureTarget();
                  if (!tgt) return;
                  services.study.setFavorite(tgt, isSub, v);
                  changed();
                }}
              />
            </Card>
          ) : null}

          {flags ? (
            <View style={{ gap: 10 }}>
              <SectionHead
                icon={<HoIcon name="bulb" size={14} color={th.text3} sw={2.3} />}
                label={t('fc.exm_conteggio', { n: flags.examples.length })}
              />
              {flags.examples.length ? (
                <Card>
                  {flags.examples.map((ex, i) => (
                    <View
                      key={ex.uuid}
                      style={{
                        padding: 14,
                        gap: 8,
                        borderTopWidth: i ? 0.5 : 0,
                        borderTopColor: th.hairline,
                      }}
                    >
                      {docHasContent(ex.example_text) ? (
                        <DocView raw={ex.example_text} size={16} />
                      ) : null}
                      <CardImage
                        testID={`fcc-ex-image-${ex.uuid}`}
                        folder="example"
                        name={ex.example_image}
                        height={150}
                        zoom
                      />
                      {ex.example_audio ? (
                        <CardAudio testID={`fcc-ex-audio-${ex.uuid}`} name={ex.example_audio} />
                      ) : null}
                      <View style={{ flexDirection: 'row', gap: 18 }}>
                        <Pressable
                          testID={`fcc-ex-edit-${ex.uuid}`}
                          accessibilityRole="button"
                          onPress={() => openExample(ex.uuid)}
                        >
                          <Text style={{ color: tone.color, fontWeight: '700' }}>
                            {t('comune.modifica')}
                          </Text>
                        </Pressable>
                        <Pressable
                          testID={`fcc-ex-delete-${ex.uuid}`}
                          accessibilityRole="button"
                          onPress={() => {
                            services.study.removeExample(ex.uuid);
                            changed();
                          }}
                        >
                          <Text style={{ color: th.red, fontWeight: '700' }}>
                            {t('comune.elimina')}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </Card>
              ) : null}
              {needText ? (
                <Text testID="fcc-need-text" style={{ color: th.red, fontSize: 13 }}>
                  {t('fc.nc_prima_scrivi')}
                </Text>
              ) : null}
              <PillButton
                testID="fcc-ex-add"
                label={t('fc.exm_aggiungi_nuovo')}
                tone={tone}
                glyph="plus"
                onPress={() => openExample()}
              />
            </View>
          ) : null}

          {!isNew && !isSub ? (
            <View style={{ gap: 10 }}>
              <SectionHead
                icon={<Glyph name="card" size={14} color={th.text3} stroke={2.3} />}
                label={t('fc.app_carte_figlie')}
              />
              {data.subs.length ? (
                <Card>
                  {data.subs.map((s, i) => (
                    <Pressable
                      key={s.uuid}
                      testID={`fcc-sub-${s.uuid}`}
                      accessibilityRole="button"
                      onPress={() => router.push({ pathname: '/fc-card', params: { sub: s.uuid } })}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 10,
                        padding: 14,
                        borderTopWidth: i ? 0.5 : 0,
                        borderTopColor: th.hairline,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={{ color: th.text, fontWeight: '700' }} numberOfLines={2}>
                          {docToPlain(parseDoc(s.question_desc)) || '—'}
                        </Text>
                        <Text style={{ color: th.text2 }} numberOfLines={2}>
                          {docToPlain(parseDoc(s.answer_desc))}
                        </Text>
                      </View>
                      <Glyph name="chev" size={16} color={th.text3} stroke={2.4} />
                    </Pressable>
                  ))}
                </Card>
              ) : null}
              <PillButton
                testID="fcc-add-sub"
                label={t('fc.ifc_aggiungi_figlio')}
                tone={tone}
                glyph="plus"
                onPress={() => router.push({ pathname: '/fc-card', params: { parent: cid } })}
              />
            </View>
          ) : null}

          {sub && data.parentCard ? (
            <PillButton
              testID="fcc-split"
              label={t('vocab.vi_separa')}
              tone={tone}
              onPress={() => {
                const made = repo.unjoinSubcard(sub!);
                if (!made) return;
                changed();
                router.replace({ pathname: '/fc-card', params: { id: made } });
              }}
            />
          ) : null}

          {sub && data.parentCard ? (
            <PillButton
              testID="fcc-to-parent"
              label={t('fc.vis_una_carta')}
              tone={tone}
              onPress={() =>
                router.replace({ pathname: '/fc-card', params: { id: data.parentCard! } })
              }
            />
          ) : null}

          {!isNew && !isSub ? (
            <Card>
              <Pressable
                testID="fcc-move"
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
          ) : null}
        </ScrollView>
      </BarDockProvider>
      {moving ? (
        <Sheet
          visible
          title={t('fc.app_sposta_carta')}
          th={ht}
          onClose={() => setMoving(false)}
          testID="fcc-move-sheet"
        >
          <View style={{ padding: 14, paddingBottom: 24 }}>
            <DeckPicker
              decks={data.decks}
              value={data.deckId}
              onCreate={(name, parent) => repo.createDeck({ name, parent })}
              onPick={(d) => {
                if (d && d !== data.deckId) repo.moveCard(cid!, d);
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

/** L'etichetta piccola in maiuscolo sopra a un campo («DOMANDA», «RISPOSTA»), col suo pallino. */
function Eyebrow({ label, color }: { label: string; color: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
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
    </View>
  );
}

/** L'intestazione di una sezione (esempi, carte figlie): icona e titolo piccolo in maiuscolo. */
function SectionHead({ icon, label }: { icon: ReactNode; label: string }) {
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4 }}>
      {icon}
      <Text
        style={{
          color: th.text3,
          fontSize: 11,
          fontWeight: '800',
          letterSpacing: 1,
          textTransform: 'uppercase',
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/** Una riga con interruttore: pallino con l'icona, nome e il tasto. */
function ToggleRow({
  testID,
  label,
  value,
  color,
  icon,
  onChange,
}: {
  testID: string;
  label: string;
  value: boolean;
  color: string;
  icon: ReactNode;
  onChange: (v: boolean) => void;
}) {
  const th = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: value ? rgba(color, 0.16) : th.surface2,
        }}
      >
        {icon}
      </View>
      <Text style={{ flex: 1, color: th.text, fontSize: 16, fontWeight: '600' }}>{label}</Text>
      <Switch testID={testID} value={value} onValueChange={onChange} trackColor={{ true: color }} />
    </View>
  );
}

/** Un tasto a pillola nel colore del mazzo (aggiungi, separa…). */
function PillButton({
  testID,
  label,
  tone,
  glyph,
  disabled,
  onPress,
}: {
  testID: string;
  label: string;
  tone: CatTones;
  glyph?: 'plus';
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingVertical: 9,
        paddingHorizontal: 16,
        borderRadius: 99,
        backgroundColor: tone.soft,
        opacity: disabled ? 0.5 : 1,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      {glyph ? <Glyph name={glyph} size={15} color={tone.color} stroke={2.6} /> : null}
      <Text style={{ color: tone.color, fontSize: 14.5, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  );
}

const hasAudio = (c: { question_audio: string | null; answer_audio: string | null }): boolean =>
  !!(c.question_audio || c.answer_audio);
