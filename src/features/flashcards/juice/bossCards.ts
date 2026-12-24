import { gapText } from '@/features/languages/gap';

import type { GameKit } from '../gameKit';
import type { Target } from '../gameJuice';

/** Una carta del boss: la domanda, e quello che si scopre con «Mostra». */
export interface BossCard {
  key: string;
  /** the card (or sub-card) and its parent card: a miss in the boss is written on it */
  target: string;
  isChild: boolean;
  father: string;
  /** in lingua: il significato da tradurre; in studio: la domanda (testo ricco) */
  prompt: string;
  /** l'esempio con la parola nascosta (solo lingue) */
  example: string | null;
  /** the part of the example hidden until the answer is shown (`gap_text`; null = found by itself) */
  exampleGap: string | null;
  /** in lingua: la parola; in studio: la risposta (testo ricco) */
  reveal: string;
  /** il significato che accompagna la parola (solo lingue) */
  meaning: string | null;
  /** what the voice reads as the question, when it is not `prompt` (a completion: the example with its blank) */
  promptSpoken?: string;
  promptImage: string | null;
  revealImage: string | null;
  /** la lingua con cui la voce legge `prompt` e `reveal` («en-GB»); `null` = non si legge */
  promptLang: string | null;
  revealLang: string | null;
}

/**
 * Le carte sbagliate del tratto, pronte per il boss. In lingua il boss mostra il significato e chiede la parola; in studio
 * mostra la domanda e poi la risposta.
 */
export function bossCards(kit: GameKit, game: string, missed: readonly Target[]): BossCard[] {
  return missed.map((m) => {
    const v = kit.view(game, m.position, m.target, m.isChild);
    const key = `${m.isChild ? 'c' : 'p'}${m.target}`;
    const who = {
      target: m.target,
      isChild: m.isChild,
      father: kit.games.peekCard(game, m.position) ?? m.target,
    };
    if (!kit.vocab) {
      return {
        key,
        ...who,
        prompt: v.question ?? '',
        example: null,
        exampleGap: null,
        reveal: v.answer ?? '',
        meaning: null,
        promptImage: v.questionImage,
        revealImage: v.answerImage,
        promptLang: v.questionVoice?.lang ?? null,
        revealLang: v.answerVoice?.lang ?? null,
      };
    }
    // la parola è un lato solo della carta: l'altro è la traduzione, qualunque sia il verso di questa posizione
    const word = v.word || (v.answer ?? '');
    const first = v.completion ? v.examples[0] : undefined;
    // no translation: the example with its blank is the question (it is shown under, `prompt` stays empty)
    const translation = first ? '' : v.question === word ? (v.answer ?? '') : (v.question ?? '');
    return {
      key,
      ...who,
      prompt: translation,
      example: v.examples[0]?.text ?? null,
      exampleGap: v.examples[0]?.gap ?? null,
      reveal: word,
      meaning: v.meaning,
      ...(first ? { promptSpoken: gapText(first.text, word, first.gap) } : {}),
      promptImage: null,
      revealImage: null,
      // la parola si legge nella lingua che si impara, la traduzione nell'altra
      promptLang: (v.question === word ? v.answerVoice : v.questionVoice)?.lang ?? null,
      revealLang: v.exampleVoice,
    };
  });
}
