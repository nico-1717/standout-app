/**
 * Small messages between screens about a deck: a screen on top (the new word) asks the deck screen under it to open
 * something of its own (the import sheet) after going back.
 */
type Listener = (deck: string) => void;
const pasteListeners = new Set<Listener>();

/** Ask the deck screen of `deck` to open its import sheet. */
export function askPaste(deck: string): void {
  for (const l of pasteListeners) l(deck);
}

/** The deck screen listens; the return value stops listening. */
export function onAskPaste(l: Listener): () => void {
  pasteListeners.add(l);
  return () => {
    pasteListeners.delete(l);
  };
}
