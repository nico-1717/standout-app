import type { Theme } from '@/core/theme/ThemeProvider';
import { surfacesFor, shapeFor } from '@/core/theme/skin';
import { palettes } from '@/core/theme/tokens';

import { TEXT_COLORS } from './doc';
import type { PdfLook } from './deckPdf';

/**
 * The colours of the PDF: the app's own (light or dark, as on screen), or its light version for «white paper».
 * The colour marks of the text (red, blue…) take the theme's colour when it has one, as on screen.
 */
export function pdfLook(th: Theme, paper: 'screen' | 'white'): PdfLook {
  const base =
    paper === 'white' && th.scheme === 'dark'
      ? {
          ...palettes.light,
          ...surfacesFor(th.style, 'light', th.highContrast),
          ...shapeFor(th.style, 'light'),
          scheme: 'light' as const,
        }
      : { ...th, scheme: th.scheme };
  const marks: Record<string, string> = {};
  for (const k of Object.keys(TEXT_COLORS)) {
    const v = (base as unknown as Record<string, unknown>)[k];
    if (typeof v === 'string' && v.startsWith('#')) marks[k] = v;
  }
  return {
    scheme: base.scheme,
    bg: paper === 'white' ? '#FFFFFF' : base.bg,
    surface: base.surface,
    surface2: base.surface2,
    text: base.text,
    text2: base.text2,
    text3: base.text3,
    hairline: base.hairline,
    hairline2: base.hairline2,
    green: base.green,
    purple: base.purple,
    radiusCard: base.radiusCard,
    marks,
  };
}
