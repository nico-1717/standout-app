import { Platform } from 'react-native';

import { StandoutSpeech } from '../../../modules/standout-speech';
import { phoneEngine, type EngineError, type SpeechEngine } from './recognizer';

const known: readonly EngineError[] = ['language-not-supported', 'audio-capture', 'not-allowed'];

/**
 * The always-on microphone of the hands-free game (iPhone, `modules/standout-speech`): one session for the whole game,
 * Apple's new engine on iOS 26 and the classic one before. A new card changes the expected words without stopping the
 * audio, so the voice reading the card is never cut. `null` when this build does not have it.
 */
export function makeLiveEngine(): SpeechEngine | null {
  const m = StandoutSpeech;
  if (!m || Platform.OS !== 'ios') return null;
  return {
    keepsAlive: true,
    requestPermission: () => phoneEngine.requestPermission(),
    available: () => true,
    start(o) {
      m.start({ lang: o.lang, hints: o.hints.slice(0, 100), alternatives: o.alternatives });
    },
    update(lang, hints) {
      m.update(lang, hints.slice(0, 100));
    },
    stop() {
      m.stop();
    },
    abort() {
      m.stop();
    },
    release() {
      phoneEngine.release?.();
    },
    onResult(cb) {
      const sub = m.addListener('onResult', (e) =>
        cb({ alternatives: e.alternatives, isFinal: e.isFinal, source: e.source }),
      );
      return () => sub.remove();
    },
    onError(cb) {
      const sub = m.addListener('onError', (e) =>
        cb(known.includes(e.code as EngineError) ? (e.code as EngineError) : 'unknown'),
      );
      return () => sub.remove();
    },
    onStart(cb) {
      const sub = m.addListener('onStart', () => cb());
      return () => sub.remove();
    },
    onEnd(cb) {
      const sub = m.addListener('onEnd', () => cb());
      return () => sub.remove();
    },
  };
}

let cached: SpeechEngine | null | undefined;

/**
 * The engine of the hands-free game. The always-on native microphone stopped hearing after the first card on iPhone
 * (iOS 18), so the game uses the expo engine, which works on every card; the native one stays off until it is fixed.
 */
export const USE_LIVE_ENGINE = false;

export function gameEngine(): SpeechEngine {
  if (!USE_LIVE_ENGINE) return phoneEngine;
  if (cached === undefined) cached = makeLiveEngine();
  return cached ?? phoneEngine;
}

/** The microphone's status line (iPhone build with the always-on microphone): for finding problems on the phone. */
export function onLiveStatus(cb: (line: string) => void): () => void {
  const m = StandoutSpeech;
  if (!m || Platform.OS !== 'ios' || !USE_LIVE_ENGINE) return () => undefined;
  const sub = m.addListener('onDebug', (e) => cb(e.line));
  return () => sub.remove();
}
