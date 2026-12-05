/*
 * The arrow waits until the app under the opening has loaded: drawing it while the app is still being built
 * made it stutter or jump straight to the end. The app says when it is ready; after 2.5 s it goes anyway.
 */
let appReady = false;
const readyListeners = new Set<() => void>();
export function markAppReady(): void {
  if (appReady) return;
  appReady = true;
  for (const l of readyListeners) l();
  readyListeners.clear();
}
export function whenAppReady(cb: () => void): () => void {
  if (appReady) {
    cb();
    return () => undefined;
  }
  readyListeners.add(cb);
  return () => readyListeners.delete(cb);
}
