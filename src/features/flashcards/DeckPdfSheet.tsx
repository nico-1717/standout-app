import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { FC_VIEW_STATUSES, type FcViewStatus } from '@/core/settings/localPrefs';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';

import { CARD_SORTS, type CardSort } from './cardList';
import type { PdfShow } from './deckPdf';
import { LEVEL_COLORS, LEVELS, type Level } from './levels';
import { Switch } from '@/ui/Switch';

export interface PdfChoice {
  status: FcViewStatus;
  /** none = all levels */
  level: Level[];
  sort: CardSort;
  show: PdfShow;
  paper: 'screen' | 'white';
  /** a PDF (as on screen) or a plain text file with all the information */
  format: 'pdf' | 'txt';
}

const STATUS_LABELS: Record<FcViewStatus, string> = {
  all: 'fc.vis_tutte_carte',
  '0': 'vocab.vi_da_imparare',
  '1': 'vocab.vi_imparate',
  fav: 'fc.gm_preferiti',
  dup: 'vocab.vi_duplicati',
};

export const SORT_LABELS: Record<CardSort, string> = {
  position: 'fc.vis_posizione',
  newest: 'fc.vis_id_recenti',
  oldest: 'fc.vis_id_meno_recenti',
  question: 'fc.vis_domanda_az',
  hardest: 'fcv.vis_piu_difficili',
};

export const DEFAULT_PDF_SHOW: PdfShow = {
  answer: true,
  examples: true,
  subcards: true,
  level: true,
  notes: true,
  images: true,
  marks: true,
  deckNote: true,
};

/**
 * «Export as PDF», from the deck's settings: which cards (as the filters of the deck), in which order, what to show
 * of each, and the colours; then the PDF. It opens with the choices of the deck as it is on screen.
 */
export function DeckPdfSheet(p: {
  visible: boolean;
  color: string;
  vocab: boolean;
  /** the deck has notes: the choice to put them in the PDF */
  hasNote: boolean;
  initial: PdfChoice;
  /** how many cards these choices give */
  count: (c: PdfChoice) => number;
  /** the build has no PDF maker yet: the button explains instead */
  available: boolean;
  /** makes it; '' when done, otherwise what went wrong */
  onCreate: (c: PdfChoice) => Promise<string>;
  onClose: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const ht = habitsTheme(th.scheme, undefined, th.style);
  const [choice, setChoice] = useState<PdfChoice>(p.initial);
  const [openedWith, setOpenedWith] = useState<PdfChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  // each time the sheet opens it starts from the deck as it is on screen
  if (p.visible && openedWith !== p.initial) {
    setOpenedWith(p.initial);
    setChoice(p.initial);
    setFailed('');
  }
  const n = p.count(choice);
  const txt = choice.format === 'txt';
  // the text file needs no PDF maker: only the PDF waits for the new build
  const available = txt || p.available;
  const set = (patch: Partial<PdfChoice>) => setChoice((c) => ({ ...c, ...patch }));
  const setShow = (k: keyof PdfShow, v: boolean) =>
    setChoice((c) => ({ ...c, show: { ...c.show, [k]: v } }));

  const label = (text: string) => (
    <Text
      style={{
        color: th.text3,
        fontSize: 11,
        fontWeight: '800',
        letterSpacing: 1,
        textTransform: 'uppercase',
        paddingHorizontal: 2,
        paddingBottom: 8,
        paddingTop: 14,
      }}
    >
      {text}
    </Text>
  );
  const chips = <V extends string>(
    tag: string,
    value: V | readonly V[],
    items: readonly (readonly [V, string, string?])[],
    pick: (v: V) => void,
  ) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {items.map(([v, text, dot]) => {
        const on =
          typeof value === 'string'
            ? v === value
            : v === ''
              ? value.length === 0
              : value.includes(v);
        return (
          <Pressable
            key={v || 'all'}
            testID={`${tag}-${v || 'all'}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => pick(v)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              paddingVertical: 8,
              paddingHorizontal: 12,
              borderRadius: 99,
              backgroundColor: on ? p.color + '22' : th.surface2,
              borderWidth: 1.5,
              borderColor: on ? p.color : 'transparent',
            }}
          >
            {dot ? (
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} />
            ) : null}
            <Text style={{ color: th.text, fontSize: 13.5, fontWeight: on ? '800' : '600' }}>
              {text}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
  const toggle = (k: keyof PdfShow, text: string) => (
    <View
      key={k}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        paddingVertical: 10,
        paddingHorizontal: 14,
        backgroundColor: th.surface2,
        borderRadius: 14,
      }}
    >
      <Text style={{ flex: 1, color: th.text, fontSize: 15, fontWeight: '600' }}>{text}</Text>
      <Switch
        testID={`fcd-pdf-show-${k}`}
        value={choice.show[k]}
        onValueChange={(v) => setShow(k, v)}
        trackColor={{ true: p.color }}
      />
    </View>
  );

  const create = async () => {
    if (busy || !n || !available) return;
    setBusy(true);
    setFailed('');
    const problem = await p.onCreate(choice);
    setBusy(false);
    if (problem) setFailed(problem);
  };

  return (
    <Sheet
      visible={p.visible}
      title={t(txt ? 'fc.txt_esporta' : 'fc.pdf_esporta')}
      th={ht}
      onClose={p.onClose}
      testID="fcd-pdf-sheet"
      footer={
        <View style={{ flex: 1, gap: 8 }}>
          {!available ? (
            <Text
              testID="fcd-pdf-update"
              style={{ color: th.text2, fontSize: 13.5, textAlign: 'center' }}
            >
              {t('fc.pdf_serve_aggiornare')}
            </Text>
          ) : failed ? (
            <View testID="fcd-pdf-failed" style={{ gap: 2 }}>
              <Text style={{ color: th.red, fontSize: 13.5, textAlign: 'center' }}>
                {t(txt ? 'fc.txt_errore' : 'fc.pdf_errore')}
              </Text>
              <Text style={{ color: th.text3, fontSize: 11.5, textAlign: 'center' }}>{failed}</Text>
            </View>
          ) : !n ? (
            <Text
              testID="fcd-pdf-none"
              style={{ color: th.text2, fontSize: 13.5, textAlign: 'center' }}
            >
              {t('fc.pdf_nessuna')}
            </Text>
          ) : null}
          <Pressable
            testID="fcd-pdf-create"
            accessibilityRole="button"
            accessibilityState={{ disabled: busy || !n || !available, busy }}
            onPress={() => void create()}
            style={({ pressed }) => ({
              flexDirection: 'row',
              gap: 10,
              paddingVertical: 15,
              borderRadius: th.radiusButton,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: p.color,
              opacity: !n || !available ? 0.45 : 1,
              transform: [{ scale: pressed && n ? 0.97 : 1 }],
            })}
          >
            {busy ? <ActivityIndicator color="#fff" /> : null}
            <Text style={{ color: '#fff', fontSize: 16, fontWeight: '800' }}>
              {busy
                ? t(txt ? 'fc.txt_creando' : 'fc.pdf_creando')
                : n === 1
                  ? t(txt ? 'fc.txt_crea_una' : 'fc.pdf_crea_una')
                  : t(txt ? 'fc.txt_crea' : 'fc.pdf_crea', { n })}
            </Text>
          </Pressable>
        </View>
      }
    >
      <ScrollView
        style={{ maxHeight: 520 }}
        contentContainerStyle={{ paddingHorizontal: 18 }}
        showsVerticalScrollIndicator={false}
      >
        <Text style={{ color: th.text2, fontSize: 13.5 }}>
          {txt ? t('fc.txt_esporta_txt') : `${t('fc.pdf_esporta_txt')}. ${t('fc.pdf_intere')}`}
        </Text>

        {label(t('fc.vis_quali_carte'))}
        {chips(
          'fcd-pdf-status',
          choice.status,
          FC_VIEW_STATUSES.map((v) => [v, t(STATUS_LABELS[v])] as const),
          (v) => set({ status: v }),
        )}

        {label(t('fcv.vis_livello'))}
        {chips<Level | ''>(
          'fcd-pdf-level',
          choice.level,
          [
            ['', t('fc.cg_tutti_livelli')] as const,
            ...LEVELS.map((l) => [l, t(`fcv.liv_${l}`), LEVEL_COLORS[l]] as const),
          ],
          // several levels can be ticked; «All levels» clears them
          (v) =>
            set({
              level: !v
                ? []
                : choice.level.includes(v)
                  ? choice.level.filter((x) => x !== v)
                  : [...choice.level, v],
            }),
        )}

        {label(t('fc.vis_ordina'))}
        {chips(
          'fcd-pdf-sort',
          choice.sort,
          CARD_SORTS.map((s) => [s, t(SORT_LABELS[s])] as const),
          (v) => set({ sort: v }),
        )}

        {label(t('fc.pdf_mostra'))}
        <View style={{ gap: 8 }}>
          {p.hasNote ? toggle('deckNote', t('fc.pdf_nota_mazzo')) : null}
          {toggle('answer', t('fc.pdf_risposte'))}
          {toggle('examples', t('fc.pdf_esempi'))}
          {p.vocab ? toggle('notes', t('fc.pdf_note')) : toggle('subcards', t('fc.pdf_sottocarte'))}
          {toggle('level', t('fc.pdf_livello'))}
          {txt ? null : toggle('images', t('fc.pdf_immagini'))}
          {toggle('marks', t('fc.pdf_segni'))}
        </View>

        {txt ? null : (
          <>
            {label(t('fc.pdf_colori'))}
            {chips(
              'fcd-pdf-paper',
              choice.paper,
              [
                ['screen', t('fc.pdf_come_schermo')],
                ['white', t('fc.pdf_carta_bianca')],
              ] as const,
              (v) => set({ paper: v }),
            )}
          </>
        )}
        <View style={{ height: 12 }} />
      </ScrollView>
    </Sheet>
  );
}
