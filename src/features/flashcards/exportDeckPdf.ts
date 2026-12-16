import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { requireOptionalNativeModule } from 'expo';

/** A4 in points (72 per inch), as the iPhone's PDF maker counts. */
const A4 = { width: 595, height: 842 };

/**
 * Is the iPhone's PDF maker in this build of the app? It came with the build of December 2026: an older app gets the
 * new screens by update but not the native part, and must say so instead of crashing.
 */
export function canMakePdf(): boolean {
  return requireOptionalNativeModule('ExpoPrint') !== null;
}

/** A name a file can have (letters of any language, digits, spaces, `. _ -`). */
export function pdfFileName(deckName: string, ext = 'pdf'): string {
  const clean = deckName
    .normalize('NFC')
    .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${clean || 'Deck'}.${ext}`;
}

/** The deck page → a PDF file (A4, no white frame: the page draws its own margins), named after the deck. */
export async function makeDeckPdf(html: string, deckName: string): Promise<string> {
  const made = await Print.printToFileAsync({
    html,
    width: A4.width,
    height: A4.height,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  });
  try {
    const named = new File(Paths.cache, pdfFileName(deckName));
    if (named.exists) named.delete();
    new File(made.uri).move(named);
    return named.uri;
  } catch {
    // the name could not be given: it is shared as it came
    return made.uri;
  }
}

/** The share sheet with the PDF: save to Files, send, print. The copy in the cache goes afterwards. */
export async function shareDeckPdf(uri: string): Promise<void> {
  try {
    await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' });
  } finally {
    try {
      const f = new File(uri);
      if (f.exists) f.delete();
    } catch {
      /* already gone */
    }
  }
}

/** The deck as text → a .txt file named after the deck (UTF-8, with a BOM so every app reads the accents right). */
export function makeDeckText(text: string, deckName: string): string {
  const file = new File(Paths.cache, pdfFileName(deckName, 'txt'));
  file.create({ overwrite: true });
  file.write('\uFEFF' + text);
  return file.uri;
}

/** The share sheet with the text file: save to Files, send, open in Notes. The copy in the cache goes afterwards. */
export async function shareDeckText(uri: string): Promise<void> {
  try {
    await Sharing.shareAsync(uri, { mimeType: 'text/plain', UTI: 'public.plain-text' });
  } finally {
    try {
      const f = new File(uri);
      if (f.exists) f.delete();
    } catch {
      /* already gone */
    }
  }
}
