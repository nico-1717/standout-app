import * as Speech from 'expo-speech';

import { readyForSpeech } from './recognizer';

/**
 * Pronuncia delle parole (fc_speak.js del sito), con la voce del telefono: costa zero e funziona senza rete.
 * La parola si dice due volte, la seconda più lenta (la prima per sentirla com'è, la seconda per coglierne i suoni);
 * le frasi e le traduzioni una volta sola. Mai le voci robotiche (Eloquence e simili).
 */

export interface VoiceInfo {
  identifier: string;
  name: string;
  language: string;
  quality?: string;
}

const ROBOTIC = ['reed', 'shelley', 'sandy', 'rocko', 'flo', 'eddy', 'grandma', 'grandpa'];
const norm = (l: string): string => l.replace('_', '-').toLowerCase();

/** iOS voice tiers, from the identifier: premium and enhanced are the natural ones (downloaded in Settings). */
const appleTier = (id: string): number =>
  id.includes('.premium.') ? 3 : id.includes('.enhanced.') ? 2 : 1;
/** iOS novelty and Eloquence voices (Albert, Bad News, Zarvox, Reed, Rocko…): never for reading cards. */
const appleOdd = (id: string): boolean =>
  id.includes('speech.synthesis.voice') || id.includes('eloquence');

/**
 * La voce migliore per una lingua («en-GB»): la lingua esatta, poi le voci di qualità; `null` se non ce ne sono.
 * On iPhone only a premium or enhanced voice is chosen by name: otherwise `null`, and iOS uses its own default voice
 * for the language (a fixed pick could land on a novelty voice like «Albert»).
 */
export function pickVoice(voices: readonly VoiceInfo[], lang: string): VoiceInfo | null {
  const exact = norm(lang);
  const prefix = exact.split('-')[0]!;
  const sameLang = (v: VoiceInfo) => !!v.language && norm(v.language).startsWith(prefix);
  const apple = voices.filter((v) => v.identifier.toLowerCase().startsWith('com.apple.'));
  if (apple.length) {
    const good = apple
      .filter((v) => sameLang(v) && !appleOdd(v.identifier.toLowerCase()))
      .filter((v) => appleTier(v.identifier.toLowerCase()) > 1 || /enhanced/i.test(v.quality ?? ''))
      .map((v) => ({
        v,
        p:
          (norm(v.language) === exact ? 10 : 0) +
          Math.max(
            appleTier(v.identifier.toLowerCase()),
            /enhanced/i.test(v.quality ?? '') ? 2 : 1,
          ),
      }))
      .sort((a, b) => b.p - a.p);
    return good[0]?.v ?? null;
  }
  const valid = voices.filter((v) => {
    if (!sameLang(v)) return false;
    const name = v.name.toLowerCase();
    const id = v.identifier.toLowerCase();
    if (name.includes('eloquence') || id.includes('eloquence')) return false;
    return !ROBOTIC.includes(name);
  });
  const points = (v: VoiceInfo): number => {
    const n = v.name.toLowerCase();
    let p = 0;
    if (norm(v.language) === exact) p += 50;
    if (n.includes('google')) p += 40;
    if (/premium|enhanced|natural|online/.test(n) || /enhanced|premium/i.test(v.quality ?? ''))
      p += 30;
    return p;
  };
  return [...valid].sort((a, b) => points(b) - points(a))[0] ?? null;
}

/** On iPhone: is there a natural (premium or enhanced) voice for this language? If not, it is worth downloading one. */
export async function hasNaturalVoice(lang: string): Promise<boolean> {
  const voices = await loadVoices();
  const apple = voices.some((v) => v.identifier.toLowerCase().startsWith('com.apple.'));
  return !apple || pickVoice(voices, lang) !== null;
}

let voicesCache: Promise<VoiceInfo[]> | null = null;
const loadVoices = (): Promise<VoiceInfo[]> => {
  voicesCache ??= Speech.getAvailableVoicesAsync()
    .then((v) => v as VoiceInfo[])
    .catch(() => []);
  return voicesCache;
};

/** La voce scelta per ogni lingua, calcolata una volta sola: la lettura parte subito. */
const picked = new Map<string, string | null>();
let voiceList: VoiceInfo[] | null = null;
const voiceFor = (lang: string): string | null => {
  if (!voiceList) return null;
  if (!picked.has(lang)) picked.set(lang, pickVoice(voiceList, lang)?.identifier ?? null);
  return picked.get(lang) ?? null;
};

/** Carica in anticipo l'elenco delle voci (all'apertura del gioco), così la prima lettura non aspetta. */
export function warmVoices(langs: readonly string[] = []): void {
  void loadVoices().then((v) => {
    voiceList = v;
    for (const l of langs) voiceFor(l);
  });
}

/** How loud the voice reads (the game's «Reading volume», 0.25 … 1). */
let readingVolume = 1;
export function setReadingVolume(v: number): void {
  readingVolume = Math.min(1, Math.max(0.05, v));
}

/** Si sta già parlando? Una lettura in catena non deve fermare quella prima. */
let busy = false;
/**
 * Which reading is the one speaking now. A sentence that was stopped says so a moment later, when the next one has
 * already begun: that late word must not mark the new one as finished (it could not be stopped any more, and it went
 * on talking after a tap on «Boss» or «Continue»).
 */
let current = 0;

/** Is the voice reading right now? While it is, nothing else may change the phone's audio or switch it off. */
export const isSpeaking = (): boolean => busy;

/** Dice `text` nella lingua `lang` (es. «en-GB»). `once` = una volta sola. `done` si chiama alla fine (o se non si può parlare). */
export async function speak(
  text: string,
  lang: string,
  opts: { once?: boolean; done?: () => void; chain?: boolean } = {},
): Promise<void> {
  const t = text.trim();
  if (!t) {
    opts.done?.();
    return;
  }
  const mine = ++current;
  try {
    // fermare costa qualche decimo di secondo su iPhone: solo se c'è davvero qualcosa che sta parlando
    if (!opts.chain && busy) void Speech.stop();
    if (!voiceList) {
      voiceList = await loadVoices();
      // stopped, or another reading began, while the voices were loading
      if (mine !== current) {
        opts.done?.();
        return;
      }
    }
    // after the microphone the audio may still be set up for listening (quiet): give it back to the speaker
    if (!opts.chain) readyForSpeech();
    const voice = voiceFor(lang);
    // the same volume and normal pitch every time: the voice must not change level from one sentence to the next
    const base = { language: lang, volume: readingVolume, pitch: 1, ...(voice ? { voice } : {}) };
    busy = true;
    const finish = () => {
      if (mine === current) busy = false;
      opts.done?.();
    };
    if (opts.once) {
      Speech.speak(t, { ...base, rate: 1, onDone: finish, onStopped: finish, onError: finish });
      return;
    }
    Speech.speak(t, { ...base, rate: 1 });
    Speech.speak(t, { ...base, rate: 0.8, onDone: finish, onStopped: finish, onError: finish });
  } catch {
    opts.done?.();
  }
}

/**
 * Stops the voice, only if it is speaking: stopping an idle voice right before a new sentence makes iPhone stumble on
 * the first word (it starts, stops, and starts again).
 */
export const stopSpeaking = (): void => {
  current++;
  if (!busy) return;
  busy = false;
  void Speech.stop();
};

let reading = 0;
/**
 * Legge dei pezzi uno dopo l'altro (la lettura automatica fuori dalla partita a voce). Una lettura nuova ferma quella
 * in corso.
 */
export function readAloud(parts: readonly { text: string; lang: string; once?: boolean }[]): void {
  const mine = ++reading;
  const list = parts.filter((p) => p.text.trim());
  stopSpeaking();
  let i = 0;
  const next = (): void => {
    if (mine !== reading) return;
    const p = list[i++];
    if (!p) return;
    void speak(p.text, p.lang, { once: p.once, chain: i > 1, done: next });
  };
  next();
}

/** Ferma la lettura automatica (si cambia schermata). */
export function stopReading(): void {
  reading++;
  stopSpeaking();
}
