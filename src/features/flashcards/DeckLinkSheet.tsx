import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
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

/** The deck a project is linked to: its own, or the one of the closest project above that has one. */
export function deckOfProject(
  repo: FlashcardsRepo,
  projects: Project[],
  project: string,
): { deck: string; own: boolean } | null {
  const up = new Map(projects.map((p) => [p.uuid, p.parent_uuid]));
  let cur: string | null = project;
  for (let guard = 0; cur && guard < 100; guard++) {
    const deck = repo.linkedDeck(cur);
    if (deck) return { deck, own: cur === project };
    cur = up.get(cur) ?? null;
  }
  return null;
}

/** The languages as they are chosen next to the decks. */
export const pickLangs = (repo: LanguagesRepo | null | undefined, ui: 'it' | 'en'): PickLang[] =>
  (repo?.courses() ?? []).map((c) => ({
    uuid: c.uuid,
    name: langName(c.learn_lang, ui, false),
    lang: c.learn_lang,
  }));

/**
 * Chooses the flashcards of a project: a deck (already of another project, it says so) or a whole language, which leaves the
 * project it had. A project has one or the other.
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
  const pick = (deck: string | null) => {
    setProblem(null);
    if (deck !== null && p.below) {
      setProblem(t('progetti.deck_nei_figli'));
      return;
    }
    if (deck !== null) {
      const c = p.repo.deckLinkConflict(deck, p.project);
      if (c) {
        setProblem(
          t(CONFLICT_KEY[c.kind], {
            materia: decks.find((d) => d.uuid === c.deck)?.name ?? '',
            progetto: p.projects.find((x) => x.uuid === c.project)?.name ?? '',
          }),
        );
        return;
      }
    }
    if (p.repo.linkDeck(p.project, deck)) {
      if (language) p.languages?.setProject(language.uuid, null);
      p.changed();
      p.onClose();
    }
  };
  const pickLang = (course: string) => {
    if (p.languages?.setProject(course, p.project, { swap: true }) !== true) return;
    if (own) p.repo.linkDeck(p.project, null);
    p.changed();
    p.onClose();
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
