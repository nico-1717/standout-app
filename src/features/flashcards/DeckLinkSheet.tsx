import { useMemo, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';
import type { Project } from '@/features/projects/logic';

import { langName } from '@/features/languages/langs';
import type { LanguagesRepo } from '@/features/languages/repo';

import { DeckPicker, type PickLang } from './DeckPicker';
import type { FlashcardsRepo } from './repo';

export const CONFLICT_KEY = {
  self: 'progetti.materia_gia_collegata',
  parent: 'progetti.materia_padre_gia_collegata',
  child: 'progetti.sotto_materia_gia_collegata',
} as const;

/** The deck is already of another project: it moves here, with all its games, only if he says so. */
export const askMove = (t: TFunction, deck: string, project: string, move: () => void) =>
  Alert.alert(
    t('progetti.mazzo_sposta_titolo', { mazzo: deck, progetto: project }),
    t('progetti.mazzo_sposta_testo'),
    [
      { text: t('comune.annulla'), style: 'cancel' },
      { text: t('progetti.mazzo_sposta_si'), onPress: move },
    ],
  );

/** The languages as they are chosen next to the decks. */
export const pickLangs = (repo: LanguagesRepo | null | undefined, ui: 'it' | 'en'): PickLang[] =>
  (repo?.courses() ?? []).map((c) => ({
    uuid: c.uuid,
    name: langName(c.learn_lang, ui, false),
    lang: c.learn_lang,
  }));

/**
 * Chooses the flashcards of a project: a deck or a whole language. A project has one or the other, and each of them is of one
 * project only (or its hours would be of two): if it is already of another it asks before moving it here, with all its games.
 */
export function DeckLinkSheet(p: {
  repo: FlashcardsRepo;
  languages?: LanguagesRepo | null;
  /** some sub-projects have a deck: only a language can be chosen here */
  below?: boolean;
  projects: Project[];
  project: string;
  changed: () => void;
  onClose: () => void;
}) {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const [problem, setProblem] = useState<string | null>(null);
  const decks = p.repo.decks();
  const own = p.repo.linkedDeck(p.project);
  const language = p.languages?.ofProject(p.project) ?? null;
  const langs = pickLangs(p.languages, i18n.language === 'en' ? 'en' : 'it');
  const projectName = (id: string | null) => p.projects.find((x) => x.uuid === id)?.name ?? '';
  const link = (deck: string | null) => {
    if (!p.repo.linkDeck(p.project, deck, { move: true })) return;
    if (language) p.languages?.setProject(language.uuid, null);
    p.changed();
    p.onClose();
  };
  const pick = (deck: string | null) => {
    setProblem(null);
    if (deck !== null && p.below) {
      setProblem(t('progetti.deck_nei_figli'));
      return;
    }
    const taken = deck === null ? null : p.repo.deckLinkConflict(deck, p.project);
    if (!taken) {
      link(deck);
      return;
    }
    const name = decks.find((d) => d.uuid === taken.deck)?.name ?? '';
    const from = projectName(taken.project);
    if (taken.kind === 'self') askMove(t, name, from, () => link(deck));
    else setProblem(t(CONFLICT_KEY[taken.kind], { materia: name, progetto: from }));
  };
  const linkLang = (course: string) => {
    if (p.languages?.setProject(course, p.project, { swap: true }) !== true) return;
    if (own) p.repo.linkDeck(p.project, null);
    p.changed();
    p.onClose();
  };
  const pickLang = (course: string) => {
    setProblem(null);
    const from = p.languages?.course(course)?.project_uuid ?? null;
    const name = langs.find((l) => l.uuid === course)?.name ?? '';
    if (from && from !== p.project) askMove(t, name, projectName(from), () => linkLang(course));
    else linkLang(course);
  };
  return (
    <Sheet
      visible
      title={t('progetti.collega_materia')}
      th={ht}
      onClose={p.onClose}
      testID="proj-deck-sheet"
    >
      <View style={{ padding: 20, gap: 12 }}>
        {problem ? (
          <Text testID="proj-deck-problem" style={{ color: '#FF3B30' }}>
            {problem}
          </Text>
        ) : null}
        <DeckPicker
          decks={decks}
          value={own ?? language?.uuid ?? null}
          onPick={pick}
          langs={langs}
          onLang={pickLang}
          allowRoot
          rootLabel={t('progetti.nessuna_materia')}
        />
      </View>
    </Sheet>
  );
}
