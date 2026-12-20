/**
 * The text of a PDF, page by page, in plain JavaScript (the website uses pdf.js; the phone has no such library). It
 * reads what most PDFs from Word, LaTeX, Google Docs and slides are made of: compressed content streams, object
 * streams, fonts with a ToUnicode map (or simple 8-bit fonts). A scanned PDF has no text: it gives empty pages, and the
 * caller says so. Anything it cannot read becomes an empty page, never an error that stops the rest.
 */
import { inflate } from '@/core/files/inflate';

type PdfRef = { ref: number };
type PdfVal =
  number | string | boolean | null | PdfRef | PdfVal[] | { [k: string]: PdfVal } | PdfStr;
/** a string of the PDF: its bytes (the font decides what they mean) */
type PdfStr = { bytes: number[] };
type PdfDict = { [k: string]: PdfVal };

const isRef = (v: unknown): v is PdfRef => !!v && typeof v === 'object' && 'ref' in v;
const isStr = (v: unknown): v is PdfStr => !!v && typeof v === 'object' && 'bytes' in v;
const isDict = (v: unknown): boolean =>
  !!v && typeof v === 'object' && !Array.isArray(v) && !isRef(v) && !isStr(v);
/** The value as a dictionary, or null. */
const dictOf = (v: unknown): PdfDict | null => (isDict(v) ? (v as PdfDict) : null);

const WS = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%']);

/** A small reader of PDF syntax over a latin-1 string. */
class Lexer {
  pos = 0;
  constructor(readonly s: string) {}

  private skip(): void {
    const s = this.s;
    while (this.pos < s.length) {
      const c = s.charCodeAt(this.pos);
      if (WS.has(c)) this.pos++;
      else if (s[this.pos] === '%') {
        while (this.pos < s.length && s[this.pos] !== '\n' && s[this.pos] !== '\r') this.pos++;
      } else break;
    }
  }

  /** The next token: a value, or an operator/keyword as { op }. null at the end. */
  next(): PdfVal | { op: string } | undefined {
    this.skip();
    const s = this.s;
    if (this.pos >= s.length) return undefined;
    const c = s[this.pos]!;
    if (c === '/') {
      let e = this.pos + 1;
      while (e < s.length && !WS.has(s.charCodeAt(e)) && !DELIM.has(s[e]!)) e++;
      const name = s
        .slice(this.pos + 1, e)
        .replace(/#([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
      this.pos = e;
      return `/${name}`;
    }
    if (c === '(') return this.literal();
    if (c === '<') {
      if (s[this.pos + 1] === '<') {
        this.pos += 2;
        return this.dict();
      }
      const e = s.indexOf('>', this.pos);
      const hex = s.slice(this.pos + 1, e < 0 ? s.length : e).replace(/[^0-9a-fA-F]/g, '');
      this.pos = e < 0 ? s.length : e + 1;
      const bytes: number[] = [];
      for (let i = 0; i < hex.length; i += 2)
        bytes.push(parseInt((hex.slice(i, i + 2) + '0').slice(0, 2), 16));
      return { bytes };
    }
    if (c === '[') {
      this.pos++;
      const arr: PdfVal[] = [];
      for (;;) {
        this.skip();
        if (this.pos >= s.length) break;
        if (s[this.pos] === ']') {
          this.pos++;
          break;
        }
        const v = this.value();
        if (v === undefined) break;
        arr.push(v);
      }
      return arr;
    }
    if (c === ']' || c === '>' || c === ')' || c === '{' || c === '}') {
      this.pos++;
      return { op: c };
    }
    let e = this.pos;
    while (e < s.length && !WS.has(s.charCodeAt(e)) && !DELIM.has(s[e]!)) e++;
    if (e === this.pos) e++;
    const word = s.slice(this.pos, e);
    this.pos = e;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(word)) return Number(word);
    if (word === 'true') return true;
    if (word === 'false') return false;
    if (word === 'null') return null;
    return { op: word };
  }

  /** A value: numbers followed by «0 R» become a reference. */
  value(): PdfVal | undefined {
    const t = this.next();
    if (t === undefined) return undefined;
    if (typeof t === 'number' && Number.isInteger(t)) {
      const save = this.pos;
      const g = this.next();
      if (typeof g === 'number') {
        const r = this.next();
        if (r && typeof r === 'object' && 'op' in r && r.op === 'R') return { ref: t };
      }
      this.pos = save;
      return t;
    }
    if (t && typeof t === 'object' && 'op' in t) return null;
    return t;
  }

  private dict(): { [k: string]: PdfVal } {
    const out: { [k: string]: PdfVal } = {};
    const s = this.s;
    for (;;) {
      this.skip();
      if (this.pos >= s.length) break;
      if (s[this.pos] === '>' && s[this.pos + 1] === '>') {
        this.pos += 2;
        break;
      }
      const k = this.next();
      if (typeof k !== 'string') continue;
      const v = this.value();
      if (v === undefined) break;
      out[k.slice(1)] = v;
    }
    return out;
  }

  private literal(): PdfStr {
    const s = this.s;
    const bytes: number[] = [];
    let depth = 0;
    let i = this.pos + 1;
    for (; i < s.length; i++) {
      const ch = s[i]!;
      if (ch === '\\') {
        const n = s[++i];
        if (n === undefined) break;
        const map: Record<string, number> = {
          n: 10,
          r: 13,
          t: 9,
          b: 8,
          f: 12,
          '(': 40,
          ')': 41,
          '\\': 92,
        };
        if (n in map) bytes.push(map[n]!);
        else if (/[0-7]/.test(n)) {
          let oct = n;
          while (oct.length < 3 && /[0-7]/.test(s[i + 1] ?? '')) oct += s[++i];
          bytes.push(parseInt(oct, 8) & 255);
        } else if (n === '\r') {
          if (s[i + 1] === '\n') i++;
        } else if (n !== '\n') bytes.push(n.charCodeAt(0));
        continue;
      }
      if (ch === '(') depth++;
      else if (ch === ')') {
        if (depth === 0) break;
        depth--;
      }
      bytes.push(ch.charCodeAt(0) & 255);
    }
    this.pos = i + 1;
    return { bytes };
  }
}

const latin1 = (b: Uint8Array): string => {
  let out = '';
  for (let i = 0; i < b.length; i += 8192)
    out += String.fromCharCode.apply(null, Array.from(b.subarray(i, i + 8192)));
  return out;
};

type Obj = { val: PdfVal; stream?: Uint8Array };

/** All the objects of the file (a later one with the same number wins: incremental updates). */
function readObjects(bytes: Uint8Array, s: string): Map<number, Obj> {
  const objs = new Map<number, Obj>();
  const re = /(\d+)\s+(\d+)\s+obj\b/g;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    const num = Number(m[1]);
    const lx = new Lexer(s);
    lx.pos = m.index + m[0].length;
    const val = lx.value();
    if (val === undefined) continue;
    const after = s.slice(lx.pos, lx.pos + 30);
    const sm = /^\s*stream(\r\n|\n|\r)?/.exec(after);
    let stream: Uint8Array | undefined;
    const vd = dictOf(val);
    if (sm && vd) {
      const start = lx.pos + sm[0].length;
      const len = typeof vd.Length === 'number' ? vd.Length : -1;
      let end =
        len >= 0 && s.slice(start + len, start + len + 20).includes('endstream') ? start + len : -1;
      if (end < 0) {
        end = s.indexOf('endstream', start);
        if (end < 0) end = s.length;
        while (end > start && (s[end - 1] === '\n' || s[end - 1] === '\r')) end--;
      }
      stream = bytes.subarray(start, end);
      re.lastIndex = end;
    }
    objs.set(num, { val, ...(stream ? { stream } : {}) });
  }
  // objects kept inside object streams (PDF 1.5+)
  for (const o of [...objs.values()]) {
    const od = dictOf(o.val);
    if (!od || od.Type !== '/ObjStm' || !o.stream) continue;
    const data = decode(od, o.stream);
    if (!data) continue;
    const text = latin1(data);
    const n = typeof od.N === 'number' ? od.N : 0;
    const first = typeof od.First === 'number' ? od.First : 0;
    const head = new Lexer(text.slice(0, first));
    const pairs: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = head.next();
      const b = head.next();
      if (typeof a !== 'number' || typeof b !== 'number') break;
      pairs.push([a, b]);
    }
    for (const [num, off] of pairs) {
      if (objs.has(num)) continue;
      const lx = new Lexer(text);
      lx.pos = first + off;
      const v = lx.value();
      if (v !== undefined) objs.set(num, { val: v });
    }
  }
  return objs;
}

/** The data of a stream: FlateDecode (with or without the zlib header) or none. Other filters: null. */
function decode(dict: PdfDict, raw: Uint8Array): Uint8Array | null {
  const f = dict.Filter;
  const filters = Array.isArray(f) ? f : f ? [f] : [];
  let data = raw;
  for (const x of filters) {
    if (x === '/ASCII85Decode' || x === '/A85') {
      data = ascii85(data);
      continue;
    }
    if (x === '/ASCIIHexDecode' || x === '/AHx') {
      const hex = latin1(data).replace(/[^0-9a-fA-F]/g, '');
      const out = new Uint8Array(Math.floor(hex.length / 2));
      for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      data = out;
      continue;
    }
    if (x !== '/FlateDecode' && x !== '/Fl') return null;
    try {
      const zlib =
        data.length > 2 && (data[0]! & 0x0f) === 8 && ((data[0]! << 8) | data[1]!) % 31 === 0;
      data = inflate(zlib ? data.subarray(2) : data);
    } catch {
      return null;
    }
  }
  return data;
}

function ascii85(data: Uint8Array): Uint8Array {
  const text = latin1(data)
    .replace(/^<~/, '')
    .replace(/~>[\s\S]*$/, '')
    .replace(/\s+/g, '');
  const out: number[] = [];
  let group: number[] = [];
  const flush = (n: number) => {
    while (group.length < 5) group.push(84);
    const v = group.reduce((acc, c) => acc * 85 + c, 0);
    const b = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    out.push(...b.slice(0, n));
    group = [];
  };
  for (const ch of text) {
    if (ch === 'z' && !group.length) {
      out.push(0, 0, 0, 0);
      continue;
    }
    const c = ch.charCodeAt(0) - 33;
    if (c < 0 || c > 84) continue;
    group.push(c);
    if (group.length === 5) flush(4);
  }
  if (group.length) flush(group.length - 1);
  return new Uint8Array(out);
}

/* ------------------------------------------------------------------ fonts */

/** TeX fonts without a ToUnicode map put the ligatures in the low codes (OT1 and T1). */
const LIGATURES: Record<number, string> = {
  0x0b: 'ff',
  0x0c: 'fi',
  0x0d: 'fl',
  0x0e: 'ffi',
  0x0f: 'ffl',
  0x1b: 'ff',
  0x1c: 'fi',
  0x1d: 'fl',
  0x1e: 'ffi',
  0x1f: 'ffl',
};
const UNI_LIGATURES: Record<string, string> = { ﬀ: 'ff', ﬁ: 'fi', ﬂ: 'fl', ﬃ: 'ffi', ﬄ: 'ffl' };

type Font = { map: Map<number, string> | null; width: 1 | 2 };

const utf16 = (b: number[]): string => {
  let out = '';
  for (let i = 0; i + 1 < b.length; i += 2) out += String.fromCharCode((b[i]! << 8) | b[i + 1]!);
  return out;
};
const num = (b: number[]): number => b.reduce((n, x) => n * 256 + x, 0);

/** A ToUnicode map: character code → text. */
function readCMap(text: string): Font {
  const map = new Map<number, string>();
  let width: 1 | 2 = 1;
  const cs = /begincodespacerange([\s\S]*?)endcodespacerange/.exec(text);
  if (cs) {
    const h = /<([0-9a-fA-F]+)>/.exec(cs[1]!);
    if (h && h[1]!.length >= 4) width = 2;
  }
  const lx = new Lexer(text);
  let mode: 'char' | 'range' | null = null;
  const vals: PdfVal[] = [];
  for (let t = lx.next(); t !== undefined; t = lx.next()) {
    if (t && typeof t === 'object' && 'op' in t) {
      if (t.op === 'beginbfchar') mode = 'char';
      else if (t.op === 'beginbfrange') mode = 'range';
      else if (t.op === 'endbfchar' || t.op === 'endbfrange') {
        if (mode === 'char')
          for (let i = 0; i + 1 < vals.length; i += 2) {
            const a = vals[i];
            const b = vals[i + 1];
            if (isStr(a) && isStr(b)) map.set(num(a.bytes), utf16(b.bytes));
          }
        else if (mode === 'range')
          for (let i = 0; i + 2 < vals.length; i += 3) {
            const lo = vals[i];
            const hi = vals[i + 1];
            const dst = vals[i + 2];
            if (!isStr(lo) || !isStr(hi)) continue;
            const a = num(lo.bytes);
            const b = Math.min(num(hi.bytes), a + 65535);
            if (Array.isArray(dst))
              dst.forEach((d, k) => isStr(d) && map.set(a + k, utf16(d.bytes)));
            else if (isStr(dst)) {
              const base = utf16(dst.bytes);
              const lastCode = base.charCodeAt(base.length - 1);
              for (let c = a; c <= b; c++)
                map.set(c, base.slice(0, -1) + String.fromCharCode(lastCode + (c - a)));
            }
          }
        mode = null;
        vals.length = 0;
      }
      continue;
    }
    if (mode) vals.push(t);
  }
  return { map, width };
}

/* ------------------------------------------------------------------ the pages */

export function pdfPages(bytes: Uint8Array): string[] {
  const s = latin1(bytes);
  if (!s.startsWith('%PDF')) throw new Error('pdf');
  const objs = readObjects(bytes, s);
  const get = (v: PdfVal | undefined, depth = 0): PdfVal | undefined =>
    isRef(v) && depth < 20 ? get(objs.get(v.ref)?.val, depth + 1) : v;
  const fontCache = new Map<number, Font>();

  const fontOf = (v: PdfVal | undefined): Font => {
    const key = isRef(v) ? v.ref : -1;
    const cached = fontCache.get(key);
    if (cached && key >= 0) return cached;
    const d = dictOf(get(v));
    let font: Font = { map: null, width: 1 };
    if (d) {
      const tu = d.ToUnicode;
      const o = isRef(tu) ? objs.get(tu.ref) : undefined;
      const od = o ? dictOf(o.val) : null;
      const data = o?.stream && od ? decode(od, o.stream) : null;
      if (data) font = readCMap(latin1(data));
      else if (d.Subtype === '/Type0') font = { map: null, width: 2 };
    }
    if (key >= 0) fontCache.set(key, font);
    return font;
  };

  // the pages in order, with the resources they inherit
  const pages: { dict: PdfDict; res: PdfVal | undefined }[] = [];
  const walk = (v: PdfVal | undefined, res: PdfVal | undefined, depth: number) => {
    const d = dictOf(get(v));
    if (!d || depth > 30 || pages.length > 3000) return;
    const r = d.Resources ?? res;
    if (d.Type === '/Pages' || Array.isArray(get(d.Kids))) {
      const kids = get(d.Kids);
      if (Array.isArray(kids)) for (const k of kids) walk(k, r, depth + 1);
    } else pages.push({ dict: d, res: r });
  };
  const catalog = [...objs.values()].map((o) => dictOf(o.val)).find((d) => d?.Type === '/Catalog');
  if (catalog) walk(catalog.Pages, undefined, 0);

  return pages.map((p) => {
    try {
      const res = dictOf(get(p.res));
      const fonts = dictOf(res ? get(res.Font) : undefined) ?? {};
      const contents = get(p.dict.Contents);
      const parts = Array.isArray(contents) ? contents : [p.dict.Contents];
      let data = '';
      for (const c of parts) {
        const o = isRef(c) ? objs.get(c.ref) : undefined;
        const od = o ? dictOf(o.val) : null;
        if (!o?.stream || !od) continue;
        const d = decode(od, o.stream);
        if (d) data += `${latin1(d)}\n`;
      }
      return pageText(data, (name) => fontOf(fonts[name.slice(1)]));
    } catch {
      return '';
    }
  });
}

/** The text drawn by a content stream: Tj / TJ / ' / ", with new lines where the text moves down. */
function pageText(content: string, font: (name: string) => Font): string {
  const lx = new Lexer(content);
  const stack: PdfVal[] = [];
  let f: Font = { map: null, width: 1 };
  let out = '';
  let lastY: number | null = null;
  const show = (v: PdfVal) => {
    if (!isStr(v)) return;
    const b = v.bytes;
    if (f.width === 2) {
      for (let i = 0; i + 1 < b.length; i += 2) {
        const code = (b[i]! << 8) | b[i + 1]!;
        out += f.map?.get(code) ?? (code < 256 ? String.fromCharCode(code) : '');
      }
    } else for (const c of b) out += f.map?.get(c) ?? LIGATURES[c] ?? String.fromCharCode(c);
  };
  const newline = () => {
    if (out && !out.endsWith('\n')) out += '\n';
  };
  for (let t = lx.next(); t !== undefined; t = lx.next()) {
    if (!(t && typeof t === 'object' && 'op' in t)) {
      stack.push(t);
      if (stack.length > 64) stack.shift();
      continue;
    }
    const op = t.op;
    const nums = stack.filter((x): x is number => typeof x === 'number');
    switch (op) {
      case 'Tf': {
        const name = stack.find((x) => typeof x === 'string' && x.startsWith('/'));
        if (typeof name === 'string') f = font(name);
        break;
      }
      case 'Tj':
        show(stack[stack.length - 1] ?? null);
        break;
      case "'":
      case '"':
        newline();
        show(stack[stack.length - 1] ?? null);
        break;
      case 'TJ': {
        const arr = stack[stack.length - 1];
        if (Array.isArray(arr))
          for (const x of arr) {
            if (typeof x === 'number') {
              if (x < -250 && !out.endsWith(' ')) out += ' ';
            } else show(x);
          }
        break;
      }
      case 'Td':
      case 'TD': {
        const ty = nums[nums.length - 1] ?? 0;
        const tx = nums[nums.length - 2] ?? 0;
        if (Math.abs(ty) > 0.5) newline();
        else if (tx > 0.5 && !out.endsWith(' ') && !out.endsWith('\n')) out += ' ';
        break;
      }
      case 'T*':
        newline();
        break;
      case 'Tm': {
        const y = nums[nums.length - 1] ?? 0;
        if (lastY !== null && Math.abs(y - lastY) > 0.5) newline();
        else if (lastY !== null && !out.endsWith(' ') && !out.endsWith('\n')) out += ' ';
        lastY = y;
        break;
      }
      case 'ET':
        if (!out.endsWith('\n') && !out.endsWith(' ')) out += ' ';
        break;
      case 'BI': {
        // an inline image: its bytes are not text
        const e = content.indexOf('EI', lx.pos);
        lx.pos = e < 0 ? content.length : e + 2;
        break;
      }
      default:
        break;
    }
    stack.length = 0;
  }
  return out
    .replace(/[ﬀﬁﬂﬃﬄ]/g, (l) => UNI_LIGATURES[l] ?? l)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
}
