import { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useTheme } from '@/core/theme/ThemeProvider';
import { Sheet } from '@/features/habits/Sheet';
import { habitsTheme } from '@/features/habits/habitsTheme';
import type { Project } from '@/features/projects/logic';

import { DeckPicker } from './DeckPicker';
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

/** Chooses the deck of a project; a deck already of another project says so. */
export function DeckLinkSheet(p: {
  repo: FlashcardsRepo;
  projects: Project[];
  project: string;
  changed: () => void;
  onClose: () => void;
}) {
  const th = useTheme();
  const { t } = useTranslation();
  const ht = useMemo(() => habitsTheme(th.scheme, undefined, th.style), [th.scheme, th.style]);
  const [problem, setProblem] = useState<string | null>(null);
  const decks = p.repo.decks();
  const own = p.repo.linkedDeck(p.project);
  const pick = (deck: string | null) => {
    setProblem(null);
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
      p.changed();
      p.onClose();
    }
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
          value={own}
          onPick={pick}
          allowRoot
          rootLabel={t('progetti.nessuna_materia')}
        />
      </View>
    </Sheet>
  );
}
