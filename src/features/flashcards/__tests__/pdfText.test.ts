import { deflateSync } from 'zlib';

import { pdfPages } from '../pdfText';

/** A small PDF put together by hand: the objects in order (no cross-reference table is needed to read it). */
function pdf(objects: (string | { dict: string; data: Buffer })[]): Uint8Array {
  const parts: Buffer[] = [Buffer.from('%PDF-1.7\n', 'latin1')];
  objects.forEach((o, i) => {
    parts.push(Buffer.from(`${i + 1} 0 obj\n`, 'latin1'));
    if (typeof o === 'string') parts.push(Buffer.from(`${o}\nendobj\n`, 'latin1'));
    else {
      parts.push(Buffer.from(`<< ${o.dict} /Length ${o.data.length} >>\nstream\n`, 'latin1'));
      parts.push(o.data, Buffer.from('\nendstream\nendobj\n', 'latin1'));
    }
  });
  parts.push(Buffer.from('trailer << /Root 1 0 R >>\n%%EOF', 'latin1'));
  return new Uint8Array(Buffer.concat(parts));
}

describe('the text of a PDF', () => {
  test('compressed pages with a simple font: lines, spaces from kerning, escapes, page order', () => {
    const page1 = deflateSync(
      Buffer.from(
        'BT /F1 12 Tf 72 700 Td (Il teorema di Bayes) Tj 0 -14 Td [(pro) -300 (babilit\\340)] TJ ET',
        'latin1',
      ),
    );
    const page2 = deflateSync(
      Buffer.from('BT /F1 12 Tf 72 700 Td (Seconda pagina) Tj ET', 'latin1'),
    );
    const file = pdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /Resources << /Font << /F1 5 0 R >> >> >>',
      '<< /Type /Page /Parent 2 0 R /Contents 6 0 R >>',
      '<< /Type /Page /Parent 2 0 R /Contents 7 0 R >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
      { dict: '/Filter /FlateDecode', data: page1 },
      { dict: '/Filter /FlateDecode', data: page2 },
    ]);
    const pages = pdfPages(file);
    expect(pages[0]!.trim()).toBe('Il teorema di Bayes\npro babilità');
    expect(pages[1]!.trim()).toBe('Seconda pagina');
  });

  test('a two-byte font is read through its ToUnicode map', () => {
    const cmap = deflateSync(
      Buffer.from(
        '/CIDInit /ProcSet findresource begin begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange ' +
          '2 beginbfchar <0003> <0020> <0010> <00E8> endbfchar 1 beginbfrange <0020> <0039> <0061> endbfrange endcmap',
        'latin1',
      ),
    );
    // «ciao è»: c=0x22 i=0x28 a=0x20 o=0x2E, space=0x03, è=0x10
    const content = deflateSync(
      Buffer.from('BT /F2 10 Tf <002200280020002E000300100003> Tj ET', 'latin1'),
    );
    const file = pdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /Resources << /Font << /F2 4 0 R >> >> /Contents 5 0 R >>',
      '<< /Type /Font /Subtype /Type0 /BaseFont /ABC /ToUnicode 6 0 R >>',
      { dict: '/Filter /FlateDecode', data: content },
      { dict: '/Filter /FlateDecode', data: cmap },
    ]);
    expect(pdfPages(file)[0]!.trim()).toBe('ciao è');
  });

  test('not a PDF: an error; a page it cannot read: empty', () => {
    expect(() => pdfPages(new Uint8Array([1, 2, 3]))).toThrow();
    const file = pdf([
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>',
      { dict: '/Filter /DCTDecode', data: Buffer.from([255, 216, 255]) },
    ]);
    expect(pdfPages(file)).toEqual(['']);
  });
});
