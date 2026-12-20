import { learnedTotals } from './learned';
import type { Services } from '@/core/app/AppProvider';
import { langFlag, langName } from '@/features/languages/langs';

import { homeCards, type OpenGame } from './homeCards';
import { homeNumbers, type HomeNumbers } from './numbers';

export interface HubCourse {
  uuid: string;
  flag: string;
  /** i codici delle due lingue: la bandiera grande (che impari) e quella piccola (da cui parti) */
  learnLang: string;
  knownLang: string;
  name: string;
  words: number;
  pct: number;
  open: OpenGame | null;
  /** «Due today»: how many cards of the course to review today */
  due: number;
}

/** I numeri della pagina principale delle flashcard (`fc_home.php` del sito): studio, lingue e la giornata. */
export interface Hub {
  today: number;
  goal: number;
  numbers: HomeNumbers;
  study: {
    decks: number;
    cards: number;
    known: number;
    pct: number;
    open: OpenGame | null;
    due: number;
  };
  courses: HubCourse[];
  vocab: { words: number; known: number };
  /** la frase sotto il titolo, come la sceglie il sito */
  phrase: { key: string; n?: number };
}

const pct = (known: number, total: number): number =>
  total > 0 ? Math.min(100, Math.round((known / total) * 100)) : 0;

export function hubSummary(s: Services, today: string, ui: 'it' | 'en'): Hub {
  const cards = homeCards(s, today, ui);
  const numbers = homeNumbers(s, today);

  // come fc_riepilogo del sito: i mazzi non archiviati (anche i sotto-mazzi), le carte vere di tutti i mazzi e quelle
  // che sai (col tastino, a «la sai» o in un ramo archiviato)
  const studyDecks = s.flashcards.decks().filter((d) => !d.archived);
  const study = learnedTotals(s.db, 'study');
  const cardsN = study.units;
  const known = study.known;
  const vocab = learnedTotals(s.db, 'vocab');

  let words = 0;
  let wordsKnown = 0;
  const courses: HubCourse[] = s.languages.courses().map((c) => {
    const games = s.languages.games(c.uuid);
    const unfinished = games.unfinished();
    const n = vocab.perCourse.get(c.uuid);
    const w = n?.units ?? 0;
    const k = n?.known ?? 0;
    words += w;
    wordsKnown += k;
    return {
      uuid: c.uuid,
      flag: langFlag(c.learn_lang),
      learnLang: c.learn_lang,
      knownLang: c.known_lang,
      name: langName(c.learn_lang, ui, false),
      words: w,
      pct: pct(k, w),
      due: games.dueToday().count,
      open: unfinished
        ? {
            game: unfinished.game.uuid,
            position: unfinished.position,
            closed: unfinished.closed,
            total: unfinished.total,
            label: unfinished.label,
          }
        : null,
    };
  });

  const phrase =
    cards.today >= cards.goal
      ? { key: 'fchub.obiettivo_raggiunto' }
      : cards.today > 0
        ? { key: 'fchub.ancora_n', n: cards.goal - cards.today }
        : numbers.streak > 0
          ? { key: 'fchub.salva_serie' }
          : { key: 'fchub.inizia_oggi' };

  return {
    today: cards.today,
    goal: cards.goal,
    numbers,
    study: {
      decks: studyDecks.length,
      cards: cardsN,
      known,
      pct: pct(known, cardsN),
      open: cards.study.open,
      due: s.games.dueToday().count,
    },
    courses,
    vocab: { words, known: wordsKnown },
    phrase,
  };
}
