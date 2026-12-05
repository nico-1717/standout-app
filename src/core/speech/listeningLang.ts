/**
 * The listening language chosen in Settings, for every microphone of the app ('' = the app's language).
 * The app keeps it here when the preference changes, so the microphones read it without depending on the screens.
 */
let chosen = '';

export function setListeningLang(lang: string): void {
  chosen = lang;
}

/** The language to listen in: the one chosen in Settings, otherwise `fallback` (from the app's language). */
export function listeningLang(fallback: string): string {
  return chosen || fallback;
}
