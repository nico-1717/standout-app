import { requireOptionalNativeModule, type NativeModule } from 'expo';

export type StandoutSpeechEvents = {
  onResult: (e: { alternatives: string[]; isFinal: boolean; source: string }) => void;
  onStart: () => void;
  onEnd: () => void;
  onError: (e: { code: string; message: string }) => void;
  /** which engine is listening now: «analyzer» (iOS 26) or «classic» */
  onEngine: (e: { engine: string; lang: string }) => void;
  /** every 2 seconds: a short status line (engines, audio, when each model last heard something) */
  onDebug: (e: { line: string }) => void;
};

declare class StandoutSpeechModule extends NativeModule<StandoutSpeechEvents> {
  isAvailable(): boolean;
  engineFor(lang: string): Promise<string>;
  start(options: { lang: string; hints: string[]; alternatives: number }): void;
  update(lang: string, hints: string[]): void;
  stop(): void;
}

/**
 * The microphone of the hands-free game (iPhone only): one session for the whole game, the language and the expected
 * words change without touching the audio. `null` in a build without it (or on Android): the game uses the other one.
 */
export const StandoutSpeech = requireOptionalNativeModule<StandoutSpeechModule>('StandoutSpeech');
