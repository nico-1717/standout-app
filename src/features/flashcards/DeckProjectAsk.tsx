import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Services } from '@/core/app/AppProvider';
import { ProjectSheet } from '@/features/projects/ProjectSheet';
import { Text } from '@/ui/CappedText';
import { useThin } from '@/ui/thin';

import { linkDeckInto, type NamedDeck } from './focusTime';

/* the decks he closed the window for: not asked again until the app is opened again */
const later = new Set<string>();
export const askLater = (decks: NamedDeck[]) => decks.filter((d) => !later.has(d.uuid));
export const notNow = (decks: NamedDeck[]) => decks.forEach((d) => later.add(d.uuid));

/**
 * Decks always live in a project, because the time played counts as focused time there (Nico, 27/12/2026): for each deck
 * without one, the project selector opens and says why. «Close» leaves it for the next time: nobody is kept from playing.
 */
export function DeckProjectAsk({
  services,
  decks,
  onDone,
}: {
  services: Services;
  decks: NamedDeck[];
  /** when there is nothing more to ask; `linked` = at least one deck has a project now */
  onDone: (linked: boolean) => void;
}) {
  const { t } = useTranslation();
  const c = useThin();
  const [at, setAt] = useState(0);
  const [linked, setLinked] = useState(false);
  const deck = decks[at];
  if (!deck) return null;
  return (
    <ProjectSheet
      visible
      key={deck.uuid}
      title={t('fc.vis_collega_progetto')}
      testID="deck-project-ask"
      projects={services.projects.all()}
      value={null}
      noneLabel={false}
      note={
        <Text
          testID="deck-project-note"
          style={{
            color: c.t2,
            fontSize: 14,
            lineHeight: 20,
            textAlign: 'center',
            paddingBottom: 10,
          }}
        >
          {t('fc.collega_nota', { mazzo: deck.name })}
        </Text>
      }
      onPick={(project) => {
        const ok = !!project && linkDeckInto(services, deck.uuid, project) !== null;
        if (at + 1 < decks.length) {
          setLinked(linked || ok);
          setAt(at + 1);
        } else onDone(linked || ok);
      }}
      onClose={() => onDone(linked)}
    />
  );
}
