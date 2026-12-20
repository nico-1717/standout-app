/**
 * «Generate with AI» for study cards in Big Insert (fc_ai_panel.php, section «ia»; fc_ai_panel.js and fc_ai_client.js):
 * from a file (PDF, Word, Excel, text; a page range when it is long), from your own list, or from a topic. First the
 * AI finds the concepts (they can be corrected, struck out, made fewer or more), then it writes the cards in batches
 * of 12, each batch with only the piece of the document around its concepts. The cards arrive as rows of the page;
 * the save creates them, as on the website.
 */
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { ApiError } from '@/core/api/httpApi';
import { useApp } from '@/core/app/AppProvider';
import { pickDocument } from '@/core/media/pickFile';
import { useTheme } from '@/core/theme/ThemeProvider';

import {
  AiOptionsSheet,
  optionsWire,
  useOptionsSummary,
  type AiOptions,
  type AiSource,
} from './AiOptions';
import {
  AI_MAX_CHARS,
  applyAdditions,
  applyMerges,
  excerptFor,
  lastPossiblePage,
  pageRange,
  readDocument,
  textIndex,
  type Concept,
  type Extracted,
} from './aiSource';
import { Icon } from './game/GameUi';
import { PanelChip, PanelNote } from './InsertSection';

const BATCH = 12;

export type AiCard = { i: number; q: string; a: string; e?: string; p: number | null };
/** What «Improve with AI» needs to find a card's piece of the document again. */
export type AiContext = { text: string; concepts: Concept[] };

/** The message for an error of the AI call. */
export function aiError(e: unknown, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (e instanceof ApiError) {
    if (e.status === 402) return t('fcv.ia_crediti_finiti');
    if (e.data.reason === 'ai_credit') return t('fcv.ia_credito_google');
  }
  return t('fc.ibfai_errore_ia');
}

export function StudyAiPanel(p: {
  options: AiOptions;
  onOptions: (o: AiOptions) => void;
  /** there are rows a new generation would replace */
  hasRows: () => boolean;
  /** a generation starts: the rows there are go (saved ones as stubs, restorable until the save) */
  onStart: () => void;
  /** a batch of cards is ready */
  onCards: (cards: AiCard[]) => void;
  /** the document and concepts now in use (for «Improve with AI»: the piece a card came from) */
  onContext: (c: AiContext) => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const { account } = useApp();
  const [source, setSource] = useState<AiSource>('file');
  const [file, setFile] = useState<{ name: string; doc: Extracted } | null>(null);
  const [range, setRange] = useState<[number, number]>([1, 1]);
  const [listTitle, setListTitle] = useState('');
  const [listText, setListText] = useState('');
  const [topic, setTopic] = useState('');
  const [directions, setDirections] = useState('');
  const [settings, setSettings] = useState(false);
  const [concepts, setConcepts] = useState<Concept[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'file' | 'find' | 'density' | 'cards' | null>(null);
  const [note, setNote] = useState<{ text: string; kind?: 'ok' | 'err' } | null>(null);
  const [query, setQuery] = useState('');
  const summary = useOptionsSummary(p.options);
  const input = {
    backgroundColor: th.surface2,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 12,
    color: th.text,
    fontSize: 15,
  } as const;
  const label = (s: string) => (
    <Text
      style={{ color: th.text2, fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 6 }}
    >
      {s}
    </Text>
  );

  const fileText = file ? pageRange(file.doc, range[0], range[1]) : '';

  const choose = async () => {
    setNote(null);
    setBusy('file');
    try {
      const d = await pickDocument();
      if (!d) return;
      const doc = readDocument(d.name, d.bytes);
      if (!doc.hasText) {
        setFile(null);
        setNote({ text: t('fc.ibfai_nessun_testo'), kind: 'err' });
        return;
      }
      setFile({ name: d.name, doc });
      setRange([1, lastPossiblePage(doc, 1)]);
    } catch (e) {
      setFile(null);
      setNote({
        text:
          e instanceof Error && e.message === 'old_format'
            ? t('fc.ibfai_formato_vecchio')
            : t('fc.ibfai_errore_ia'),
        kind: 'err',
      });
    } finally {
      setBusy(null);
    }
  };

  const find = async () => {
    if (busy || !account) return;
    const body: Record<string, unknown> = {
      opzioni: optionsWire(p.options, directions),
      lingua: 'italiano',
      indicazioni: directions.trim(),
    };
    let srcText = '';
    if (source === 'file') {
      if (!fileText.trim()) return setNote({ text: t('fc.ibfai_vuoto'), kind: 'err' });
      if (fileText.length > AI_MAX_CHARS)
        return setNote({ text: t('fc.ibfai_troppo_lungo'), kind: 'err' });
      body.fonte = 'file';
      body.testo = fileText;
      srcText = fileText;
    } else if (source === 'list') {
      const lines = listText
        .split('\n')
        .map((r) => r.trim())
        .filter(Boolean);
      if (!lines.length) return setNote({ text: t('fc.ibfai_vuoto'), kind: 'err' });
      body.fonte = 'elenco';
      body.elenco = lines;
      body.titolo = listTitle.trim();
    } else {
      if (!topic.trim()) return setNote({ text: t('fc.ibfai_vuoto'), kind: 'err' });
      body.fonte = 'argomento';
      body.titolo = topic.trim();
    }
    setBusy('find');
    setNote({ text: t('fc.ibfai_cerco') });
    try {
      const r = await account.fcAi('concetti', body);
      const list = (Array.isArray(r.concetti) ? r.concetti : [])
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
        .map((c): Concept => ({
          t: typeof c.t === 'string' ? c.t : '',
          a: typeof c.a === 'string' ? c.a : '',
          p: typeof c.p === 'number' ? c.p : null,
          e: c.e ? 1 : 0,
        }))
        .filter((c) => c.t);
      setConcepts(list);
      setText(srcText);
      p.onContext({ text: srcText, concepts: list });
      setNote({ text: t('fc.ibfai_concetti_trovati', { n: list.length }) });
    } catch (e) {
      setNote({ text: aiError(e, t), kind: 'err' });
    } finally {
      setBusy(null);
    }
  };

  const density = async (way: 'piu' | 'meno') => {
    if (busy || !account || !concepts?.length) return;
    setBusy('density');
    try {
      const r = await account.fcAi('densita', {
        verso: way,
        titoli: concepts.map((c) => c.t),
        testo: way === 'piu' ? text : '',
        lingua: 'italiano',
      });
      let next = concepts;
      if (way === 'meno' && r.modificato && Array.isArray(r.fusioni))
        next = applyMerges(
          concepts,
          (r.fusioni as unknown[]).map((g) =>
            Array.isArray(g) ? g.filter((x): x is number => typeof x === 'number') : [],
          ),
          Array.isArray(r.titoli) ? r.titoli.map((x) => (typeof x === 'string' ? x : '')) : [],
        );
      if (way === 'piu' && Array.isArray(r.aggiunte))
        next = applyAdditions(
          concepts,
          (r.aggiunte as Record<string, unknown>[]).map((x) => ({
            t: typeof x.t === 'string' ? x.t : '',
            a: typeof x.a === 'string' ? x.a : '',
            d: typeof x.d === 'number' ? x.d : concepts.length - 1,
          })),
        );
      setConcepts(next);
      p.onContext({ text, concepts: next });
      setNote({ text: t('fc.ibfai_concetti_trovati', { n: next.length }) });
    } catch (e) {
      setNote({ text: aiError(e, t), kind: 'err' });
    } finally {
      setBusy(null);
    }
  };

  const run = async () => {
    if (!concepts || !account) return;
    // the empty and struck out concepts go first, and the fathers are renumbered
    const map = new Map<number, number>();
    const live: Concept[] = [];
    concepts.forEach((c, i) => {
      if (c.t.trim() && !c.off) {
        map.set(i, live.length);
        live.push(c);
      }
    });
    const list = live.map((c) => ({
      ...c,
      p: c.p !== null && map.has(c.p) ? map.get(c.p)! : null,
    }));
    if (!list.length) return;
    setConcepts(list);
    p.onContext({ text, concepts: list });
    p.onStart();
    setBusy('cards');
    const idx = textIndex(text);
    const opts = optionsWire(p.options, directions);
    let made = 0;
    try {
      for (let i = 0; i < list.length; i += BATCH) {
        const group = list.slice(i, i + BATCH).map((c, k) => ({
          i: i + k,
          t: c.t,
          // a child gets its example only when asked for children too (as on the website)
          e: c.e && (opts.esempi_figli || c.p === null) ? 1 : 0,
          p: c.p,
          a: c.a,
        }));
        setNote({ text: t('fc.ibfai_generate_progresso', { fatti: i, tot: list.length }) });
        const r = await account.fcAi('carte', {
          concetti: group.map((c) => ({ i: c.i, t: c.t, e: c.e, p: c.p })),
          estratto: text ? excerptFor(idx, group as Concept[]) : '',
          opzioni: opts,
          nota: '',
          lingua: 'italiano',
        });
        const cards = (Array.isArray(r.carte) ? r.carte : [])
          .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
          .map((c): AiCard => {
            const ci = typeof c.i === 'number' ? c.i : -1;
            return {
              i: ci,
              q: typeof c.q === 'string' ? c.q : '',
              a: typeof c.a === 'string' ? c.a : '',
              ...(typeof c.e === 'string' && c.e.trim() ? { e: c.e } : {}),
              p: list[ci]?.p ?? null,
            };
          });
        made += cards.length;
        p.onCards(cards);
      }
      setNote({ text: t('fc.ibfai_carte_generate', { n: made }), kind: 'ok' });
    } catch (e) {
      setNote({ text: aiError(e, t), kind: 'err' });
    } finally {
      setBusy(null);
    }
  };

  const generate = () => {
    if (busy) return;
    if (!p.hasRows()) return void run();
    Alert.alert(t('fc.ibfai_ricrea_tit'), t('fc.ibfai_ricrea_testo'), [
      { text: t('fc.ibfai_annulla'), style: 'cancel' },
      { text: t('fc.ibfai_si_ricrea'), onPress: () => void run() },
    ]);
  };

  const pages = file?.doc.pages.length ?? 0;
  const maxTo = file ? lastPossiblePage(file.doc, range[0]) : 1;
  const step = (which: 0 | 1, d: number) => {
    const next: [number, number] = [...range];
    next[which] = Math.max(1, Math.min(pages, next[which] + d));
    if (next[0] > next[1]) next[which === 0 ? 1 : 0] = next[which];
    setRange(next);
  };
  const round = (which: 0 | 1, d: -1 | 1, title: string) => (
    <Pressable
      testID={`fci-ai-page-${which}-${d < 0 ? 'minus' : 'plus'}`}
      accessibilityRole="button"
      accessibilityLabel={`${title} ${d < 0 ? '−' : '+'}`}
      onPress={() => step(which, d)}
      style={{
        width: 34,
        height: 34,
        borderRadius: 17,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: th.surface,
      }}
    >
      <Text style={{ color: th.text, fontSize: 18, fontWeight: '700' }}>{d < 0 ? '−' : '+'}</Text>
    </Pressable>
  );
  const stepper = (which: 0 | 1, title: string) => (
    <View style={{ flex: 1, gap: 4 }}>
      <Text style={{ color: th.text2, fontSize: 12, fontWeight: '600' }}>{title}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {round(which, -1, title)}
        <Text
          testID={`fci-ai-page-${which}`}
          style={{
            color: th.text,
            fontSize: 16,
            fontWeight: '700',
            minWidth: 30,
            textAlign: 'center',
          }}
        >
          {range[which]}
        </Text>
        {round(which, 1, title)}
      </View>
    </View>
  );

  const shown = (concepts ?? [])
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => !query.trim() || c.t.toLowerCase().includes(query.trim().toLowerCase()));
  const editConcept = (i: number, patch: Partial<Concept>) => {
    if (!concepts) return;
    const next = concepts.map((c, k) => (k === i ? { ...c, ...patch } : c));
    setConcepts(next);
    p.onContext({ text, concepts: next });
  };
  const button = (
    id: string,
    text_: string,
    onPress: () => void,
    tone: 'blue' | 'green' | 'ghost',
    isBusy = false,
  ) => (
    <Pressable
      testID={id}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!busy, busy: isBusy }}
      disabled={!!busy}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 46,
        borderRadius: 14,
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 12,
        backgroundColor: tone === 'blue' ? th.blue : tone === 'green' ? th.green : th.surface2,
        opacity: busy && !isBusy ? 0.6 : 1,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {isBusy ? <ActivityIndicator color={tone === 'ghost' ? th.text : '#fff'} /> : null}
      <Text style={{ color: tone === 'ghost' ? th.text : '#fff', fontSize: 15, fontWeight: '700' }}>
        {text_}
      </Text>
    </Pressable>
  );

  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        {(
          [
            ['file', 'fc.ibfai_fonte_file'],
            ['list', 'fc.ibfai_fonte_elenco'],
            ['topic', 'fc.ibfai_fonte_argomento'],
          ] as const
        ).map(([s, k]) => (
          <PanelChip
            key={s}
            testID={`fci-ai-source-${s}`}
            label={t(k)}
            on={source === s}
            onPress={() => setSource(s)}
          />
        ))}
      </View>

      {source === 'file' ? (
        <View>
          <Pressable
            testID="fci-ai-file"
            accessibilityRole="button"
            onPress={() => void choose()}
            style={({ pressed }) => ({
              alignItems: 'center',
              gap: 6,
              paddingVertical: 22,
              paddingHorizontal: 14,
              borderRadius: 12,
              borderWidth: 1.5,
              borderStyle: 'dashed',
              borderColor: pressed ? th.blue : th.hairline2,
            })}
          >
            {busy === 'file' ? (
              <ActivityIndicator />
            ) : (
              <Icon
                d={['M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z', 'M14 3v5h5']}
                size={26}
                color={th.text2}
              />
            )}
            <Text style={{ color: th.text2, fontSize: 14, textAlign: 'center' }}>
              {busy === 'file' ? t('fc.ibfai_leggendo_file') : t('fc.ibfai_drop_testo')}
            </Text>
          </Pressable>
          {file ? (
            <View
              testID="fci-ai-file-info"
              style={{
                marginTop: 12,
                padding: 12,
                borderRadius: 12,
                backgroundColor: th.surface2,
                gap: 10,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text
                    numberOfLines={1}
                    style={{ color: th.text, fontSize: 14.5, fontWeight: '700' }}
                  >
                    {file.name}
                  </Text>
                  <Text style={{ color: th.text2, fontSize: 12.5 }}>
                    {pages} {pages === 1 ? t('fc.ibfai_pagina_sing') : t('fc.ibfai_pagina_plur')} ·{' '}
                    {fileText.length.toLocaleString()} {t('fc.ibfai_caratteri')}
                  </Text>
                </View>
                <Pressable
                  testID="fci-ai-file-clear"
                  accessibilityRole="button"
                  accessibilityLabel={t('comune.elimina')}
                  onPress={() => setFile(null)}
                  hitSlop={8}
                >
                  <Icon d="M18 6L6 18M6 6l12 12" size={16} color={th.text3} width={2.4} />
                </Pressable>
              </View>
              {pages > 1 ? (
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  {stepper(0, t('fc.ibfai_dalla_pagina'))}
                  {stepper(1, t('fc.ibfai_alla'))}
                </View>
              ) : null}
              <View
                style={{
                  height: 6,
                  borderRadius: 99,
                  overflow: 'hidden',
                  backgroundColor: th.surface,
                }}
              >
                <View
                  style={{
                    height: '100%',
                    width: `${Math.min(100, (fileText.length / AI_MAX_CHARS) * 100)}%`,
                    backgroundColor: fileText.length > AI_MAX_CHARS ? th.red : th.blue,
                  }}
                />
              </View>
              {fileText.length > AI_MAX_CHARS ? (
                <PanelNote
                  testID="fci-ai-range-note"
                  kind="err"
                  text={t('fc.ibfai_intervallo_max', { da: range[0], fino: maxTo })}
                />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : source === 'list' ? (
        <View>
          {label(t('fc.ibfai_elenco_titolo_lbl'))}
          <TextInput
            testID="fci-ai-list-title"
            value={listTitle}
            onChangeText={setListTitle}
            placeholder={t('fc.ibfai_elenco_titolo_ph')}
            placeholderTextColor={th.text3}
            style={input}
          />
          {label(t('fc.ibfai_elenco_concetti_lbl'))}
          <TextInput
            testID="fci-ai-list-text"
            value={listText}
            onChangeText={setListText}
            placeholder={t('fc.ibfai_elenco_concetti_ph')}
            placeholderTextColor={th.text3}
            multiline
            style={[input, { minHeight: 110, textAlignVertical: 'top' }]}
          />
        </View>
      ) : (
        <View>
          {label(t('fc.ibfai_argomento_lbl'))}
          <TextInput
            testID="fci-ai-topic-study"
            value={topic}
            onChangeText={setTopic}
            placeholder={t('fc.ibfai_argomento_ph')}
            placeholderTextColor={th.text3}
            style={input}
          />
        </View>
      )}

      {label(t('fc.ibfai_indicazioni_generali_lbl'))}
      <TextInput
        testID="fci-ai-directions-study"
        value={directions}
        onChangeText={setDirections}
        placeholder={t('fc.ibfai_indicazioni_generali_ph')}
        placeholderTextColor={th.text3}
        multiline
        style={[input, { minHeight: 80, textAlignVertical: 'top' }]}
      />
      <Pressable
        testID="fci-ai-settings-open"
        accessibilityRole="button"
        onPress={() => setSettings(true)}
        style={({ pressed }) => ({
          marginTop: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          padding: 12,
          borderRadius: 12,
          backgroundColor: pressed ? th.surface2 : 'transparent',
          borderWidth: 0.5,
          borderColor: th.hairline2,
        })}
      >
        <Icon
          d={[
            'M4 6h10M18 6h2M4 12h2M10 12h10M4 18h10M18 18h2',
            'M16 4a2 2 0 1 0 0 4 2 2 0 1 0 0-4z',
            'M8 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4z',
            'M16 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4z',
          ]}
          size={18}
          color={th.text2}
        />
        <Text numberOfLines={1} style={{ flex: 1, color: th.text, fontSize: 14 }}>
          {t('fc.ibfai_impostazioni')} · <Text style={{ color: th.text2 }}>{summary}</Text>
        </Text>
        <Icon d="m9 6 6 6-6 6" size={16} color={th.text3} width={2.4} />
      </Pressable>
      <View style={{ flexDirection: 'row', marginTop: 16 }}>
        {button(
          'fci-ai-find',
          t('fc.ibfai_trova_concetti'),
          () => void find(),
          'blue',
          busy === 'find',
        )}
      </View>
      {note ? <PanelNote testID="fci-ai-study-note" text={note.text} kind={note.kind} /> : null}

      {concepts && concepts.length ? (
        <View testID="fci-ai-concepts" style={{ marginTop: 14, gap: 8 }}>
          {concepts.length > 30 ? (
            <TextInput
              testID="fci-ai-concepts-search"
              value={query}
              onChangeText={setQuery}
              placeholder={t('fc.ibfai_cerca_ph')}
              placeholderTextColor={th.text3}
              style={input}
            />
          ) : null}
          {shown.map(({ c, i }) => (
            <View
              key={i}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                marginLeft: c.p !== null ? 22 : 0,
                opacity: c.off ? 0.45 : 1,
              }}
            >
              <Pressable
                testID={`fci-ai-concept-${i}-on`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: !c.off }}
                accessibilityLabel={c.t}
                onPress={() => editConcept(i, { off: !c.off })}
                hitSlop={8}
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: c.off ? th.surface2 : th.blue,
                }}
              >
                {c.off ? null : <Icon d="M20 6L9 17l-5-5" size={14} color="#fff" width={3} />}
              </Pressable>
              <Text style={{ color: th.text3, fontSize: 12, fontWeight: '700', minWidth: 20 }}>
                {i + 1}
              </Text>
              <TextInput
                testID={`fci-ai-concept-${i}`}
                value={c.t}
                onChangeText={(v) => editConcept(i, { t: v })}
                style={[
                  input,
                  {
                    flex: 1,
                    paddingVertical: 8,
                    textDecorationLine: c.off ? 'line-through' : 'none',
                  },
                ]}
              />
            </View>
          ))}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            {button(
              'fci-ai-fewer',
              t('fc.ibfai_meno_concetti'),
              () => void density('meno'),
              'ghost',
              false,
            )}
            {button(
              'fci-ai-more',
              t('fc.ibfai_piu_concetti'),
              () => void density('piu'),
              'ghost',
              false,
            )}
          </View>
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            {button(
              'fci-ai-generate-cards',
              `+ ${t('fc.ibfai_genera_flashcard')}`,
              generate,
              'green',
              busy === 'cards',
            )}
          </View>
        </View>
      ) : null}

      <AiOptionsSheet
        visible={settings}
        value={p.options}
        source={source}
        onChange={p.onOptions}
        onClose={() => setSettings(false)}
      />
    </View>
  );
}
