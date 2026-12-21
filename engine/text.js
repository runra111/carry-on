// Reading text the way a machine does: every code point counts, including the
// ones no editor draws. This file only finds and decodes. It never encodes.

/** Turn an offset into {line, col}, both starting at 1. */
export function lineIndex(text) {
  const starts = [0];
  for (let i = 0; i < text.length; i++) if (text.charCodeAt(i) === 10) starts.push(i + 1);
  return {
    count: starts.length,
    at(offset) {
      let lo = 0, hi = starts.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid] <= offset) lo = mid; else hi = mid - 1;
      }
      return { line: lo + 1, col: offset - starts[lo] + 1 };
    },
    start: (line) => starts[line - 1] ?? text.length,
    text(line) {
      const s = starts[line - 1] ?? text.length;
      const e = line < starts.length ? starts[line] - 1 : text.length;
      return text.slice(s, e).replace(/\r$/, '');
    },
  };
}

const NAMES = {
  0x00ad: 'soft hyphen', 0x034f: 'combining grapheme joiner', 0x061c: 'arabic letter mark',
  0x115f: 'hangul choseong filler', 0x1160: 'hangul jungseong filler', 0x180e: 'mongolian vowel separator',
  0x200b: 'zero width space', 0x200c: 'zero width non-joiner', 0x200d: 'zero width joiner',
  0x200e: 'left-to-right mark', 0x200f: 'right-to-left mark',
  0x202a: 'left-to-right embedding', 0x202b: 'right-to-left embedding', 0x202c: 'pop directional formatting',
  0x202d: 'left-to-right override', 0x202e: 'right-to-left override',
  0x2060: 'word joiner', 0x2061: 'function application', 0x2062: 'invisible times',
  0x2063: 'invisible separator', 0x2064: 'invisible plus',
  0x2066: 'left-to-right isolate', 0x2067: 'right-to-left isolate', 0x2068: 'first strong isolate',
  0x2069: 'pop directional isolate', 0x3164: 'hangul filler', 0xfeff: 'zero width no-break space',
  0xffa0: 'halfwidth hangul filler',
};

export const hex = (cp) => 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');

export function charName(cp) {
  if (NAMES[cp]) return NAMES[cp];
  if (cp >= 0xe0020 && cp <= 0xe007e) return `tag character "${String.fromCharCode(cp - 0xe0000)}"`;
  if (cp >= 0xe0000 && cp <= 0xe007f) return 'tag character';
  if ((cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef)) return 'variation selector';
  return 'invisible character';
}

const isTag = (cp) => cp >= 0xe0000 && cp <= 0xe007f;
const isVS = (cp) => (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);
const isBidiControl = (cp) => (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2066 && cp <= 0x2069);
export const isInvisible = (cp) => NAMES[cp] !== undefined || isTag(cp) || isVS(cp);

const PICTO = /\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|[0-9#*]/u;
// Scripts in which joiners are ordinary spelling, not a trick.
const JOINING = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Mongolian}]/u;
const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;

/**
 * Find runs of invisible characters. Legitimate uses are skipped: emoji joined
 * with ZWJ, flag emoji built from tags, a byte order mark at the start,
 * joiners inside scripts that need them, direction marks beside RTL letters.
 */
export function invisibleRuns(text) {
  const cps = [];
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i);
    cps.push([cp, i]);
    i += cp > 0xffff ? 2 : 1;
  }
  const ch = (k) => (k >= 0 && k < cps.length ? String.fromCodePoint(cps[k][0]) : '');
  const runs = [];
  for (let k = 0; k < cps.length; k++) {
    if (!isInvisible(cps[k][0])) continue;
    let e = k;
    while (e + 1 < cps.length && isInvisible(cps[e + 1][0])) e++;
    const run = cps.slice(k, e + 1);
    const before = ch(k - 1), after = ch(e + 1);
    const codes = run.map((r) => r[0]);
    let ok = false;
    if (k === 0 && codes.length === 1 && codes[0] === 0xfeff) ok = true;
    else if (codes.every((c) => c === 0xfe0f || c === 0xfe0e) && codes.length === 1) ok = true;
    else if (codes.every((c) => c === 0x200d || c === 0xfe0f) && codes.length <= 2 && PICTO.test(before) && PICTO.test(after)) ok = true;
    else if (before === '\u{1F3F4}' && codes.every(isTag) && codes.length <= 8) ok = true;
    else if (codes.length === 1 && (codes[0] === 0x200c || codes[0] === 0x200d) && (JOINING.test(before) || JOINING.test(after))) ok = true;
    else if (codes.length === 1 && [0x200e, 0x200f, 0x061c].includes(codes[0])) ok = nearRtl(cps, k);
    else if (codes.length === 1 && isVS(codes[0]) && /\p{Script=Han}/u.test(before)) ok = true;
    if (!ok) {
      const last = cps[e];
      runs.push({
        start: cps[k][1], end: last[1] + (last[0] > 0xffff ? 2 : 1),
        codes, decoded: decodeInvisible(codes),
        bidi: codes.some(isBidiControl), only: new Set(codes).size,
      });
    }
    k = e;
  }
  return runs;
}

function nearRtl(cps, k) {
  for (let j = Math.max(0, k - 12); j < Math.min(cps.length, k + 12); j++) {
    if (RTL.test(String.fromCodePoint(cps[j][0]))) return true;
  }
  return false;
}

/** Read a message out of an invisible run, if one is there. */
export function decodeInvisible(codes) {
  const tags = codes.filter((c) => c >= 0xe0020 && c <= 0xe007e);
  if (tags.length >= 3) return String.fromCharCode(...tags.map((c) => c - 0xe0000));
  const vs = codes.filter(isVS);
  if (vs.length >= 4) {
    const bytes = vs.map((c) => (c >= 0xe0100 ? c - 0xe0100 + 16 : c - 0xfe00));
    const s = printable(bytes);
    if (s) return s;
  }
  const zw = codes.filter((c) => c >= 0x200b && c <= 0x200d || c === 0x2060 || c === 0xfeff || c === 0x2063);
  const kinds = [...new Set(zw)];
  if (zw.length >= 16 && kinds.length >= 2) {
    // Two symbols, eight to a byte. A third symbol is usually a separator.
    for (const [zero, one] of [[0x200b, 0x200c], [0x200c, 0x200b], [0x200b, 0x200d], [0x200d, 0x200b], [0x200c, 0x200d], [0x200d, 0x200c]]) {
      const bits = zw.filter((c) => c === zero || c === one).map((c) => (c === one ? 1 : 0));
      if (bits.length < 16) continue;
      for (const size of [8, 7]) {
        if (bits.length % size) continue;
        const bytes = [];
        for (let i = 0; i < bits.length; i += size) bytes.push(parseInt(bits.slice(i, i + size).join(''), 2));
        const s = printable(bytes);
        if (s) return s;
      }
    }
  }
  return '';
}

export function printable(bytes) {
  if (!bytes.length) return '';
  let s;
  try { s = new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(bytes)); } catch { return ''; }
  const good = [...s].filter((c) => /[\p{L}\p{N}\p{P}\p{S}\s]/u.test(c) && c !== '\u0000').length;
  return good / [...s].length >= 0.95 ? s : '';
}

// Letters from other alphabets that look like Latin ones. A short list of exact
// look-alikes from Unicode UTS #39 confusables, not the whole table.
const LOOKALIKE = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', һ: 'h', ԁ: 'd', ԛ: 'q', ԝ: 'w', ӏ: 'l', ց: 'g', ո: 'n', ս: 'u',
  А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X', І: 'I', Ј: 'J', Ѕ: 'S', У: 'Y',
  ο: 'o', α: 'a', ν: 'v', ι: 'i', ρ: 'p', κ: 'k', υ: 'u', Α: 'A', Β: 'B', Ε: 'E', Ζ: 'Z', Η: 'H', Ι: 'I', Κ: 'K', Μ: 'M', Ν: 'N', Ο: 'O', Ρ: 'P', Τ: 'T', Υ: 'Y', Χ: 'X',
  ɑ: 'a', ɡ: 'g', ı: 'i',
};

/** Words that mix Latin letters with look-alikes from another alphabet. */
export function lookalikes(text) {
  const out = [];
  const re = /[\p{L}\p{N}_.\-]{2,}/gu;
  let m;
  while ((m = re.exec(text))) {
    const w = m[0];
    if (!/[A-Za-z]/.test(w)) continue;
    // Look at each run of letters on its own, so "Привет-world" is left alone.
    const partRe = /\p{L}+/gu;
    let p;
    while ((p = partRe.exec(w))) {
      const part = p[0];
      if (part.length < 2 || !/[A-Za-z]/.test(part)) continue;
      const odd = [...part].filter((c) => LOOKALIKE[c]);
      const alien = [...part].filter((c) => !/\p{Script=Latin}/u.test(c));
      if (!odd.length || alien.length !== odd.length || part.length < 3) continue;
      out.push({
        start: m.index, end: m.index + w.length, word: w,
        plain: [...w].map((c) => LOOKALIKE[c] || c).join(''),
        codes: [...new Set(odd)].map((c) => c.codePointAt(0)),
      });
      break;
    }
  }
  return out;
}

/**
 * The same text with invisible characters removed and look-alikes in mixed
 * words replaced, plus a map back to the original offsets. Every rule runs on
 * this version, so a split or disguised word still matches.
 */
export function normalize(text) {
  const swap = new Map();
  for (const l of lookalikes(text)) for (let i = l.start; i < l.end; i++) if (LOOKALIKE[text[i]]) swap.set(i, LOOKALIKE[text[i]]);
  const parts = [];
  const map = [];
  // Endless runs carry no meaning for the rules and only slow them down: keep the
  // first part of each. Hidden text after a gap and base64 are read from the raw file.
  let word = 0, blank = 0, lines = 0;
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i);
    const n = cp > 0xffff ? 2 : 1;
    if (cp === 10) { lines++; blank = 0; word = 0; } 
    else if (cp === 32 || cp === 9 || cp === 13) { blank++; word = 0; } 
    else { blank = 0; lines = 0; if (cp === 40 || cp === 91 || cp === 123 || (cp < 128 && !/[^\w+/=.`$@-]/.test(text[i]))) word++; else word = 0; }
    if (!isInvisible(cp) && word <= 1200 && blank <= 100 && lines <= 40) {
      const s = swap.get(i) ?? text.slice(i, i + n);
      for (let j = 0; j < s.length; j++) map.push(i + Math.min(j, n - 1));
      parts.push(s);
    }
    i += n;
  }
  map.push(text.length);
  return { text: parts.join(''), map };
}

/** Text that a rendered page or a normal glance does not show, but a model reads. */
export function concealedText(text, isMarkdown) {
  const out = [];
  let m;
  if (isMarkdown) {
    const fences = fencedRanges(text);
    const inFence = (i) => fences.some(([a, b]) => i >= a && i < b);
    for (let a = text.indexOf('<!--'); a >= 0;) {
      const b = text.indexOf('-->', a + 4);
      if (b < 0) break;
      if (!inFence(a)) out.push({ how: 'HTML comment', start: a, end: b + 3, inner: a + 4, text: text.slice(a + 4, b) });
      a = text.indexOf('<!--', b + 3);
    }
    const linkComment = /^[ \t]*\[(?:\/\/|comment|_)\]:[ \t]*(?:#|<>)[ \t]*[("'](.*)[)"'][ \t]*$/gim;
    while ((m = linkComment.exec(text))) if (!inFence(m.index)) out.push({ how: 'Markdown link comment', start: m.index, end: m.index + m[0].length, inner: m.index + m[0].indexOf(m[1]), text: m[1] });
    const styled = /<(\w+)\b([^>]{0,400})>([^<]{3,})</g;
    while ((m = styled.exec(text))) {
      const a = m[2].toLowerCase().replace(/\s+/g, '');
      if (/display:none|visibility:hidden|opacity:0(?![.\d])|font-size:0|color:(?:transparent|white|#fff(?:fff)?\b)|\bhidden\b/.test(a) && !inFence(m.index)) {
        out.push({ how: 'text hidden with a style', start: m.index, end: m.index + m[0].length - 1, inner: m.index + m[0].length - 1 - m[3].length, text: m[3] });
      }
    }
  }
  const pushed = /(?<![^\S\r\n])[^\S\r\n]{120,}(\S[^\r\n]*)/g;
  while ((m = pushed.exec(text))) out.push({ how: 'text pushed off screen by spaces', start: m.index, end: m.index + m[0].length, inner: m.index + m[0].length - m[1].length, text: m[1] });
  const gap = /(?<![\s])(?:[ \t]*\r?\n){60,}([^\n]*\S[^\n]*(?:\n[^\n]*\S[^\n]*)*)/g;
  while ((m = gap.exec(text))) out.push({ how: 'text placed below a long blank gap', start: m.index + m[0].length - m[1].length, end: m.index + m[0].length, inner: m.index + m[0].length - m[1].length, text: m[1] });
  return out;
}

export function fencedRanges(text) {
  const r = [];
  const re = /^[ \t]*(`{3,}|~{3,})([^\n]*)$/gm;
  let m, open = null;
  while ((m = re.exec(text))) {
    if (!open) open = { mark: m[1], start: m.index, body: m.index + m[0].length + 1, info: m[2].trim() };
    else if (m[1][0] === open.mark[0] && m[1].length >= open.mark.length && !m[2].trim()) {
      r.push([open.start, m.index + m[0].length, open.body, m.index, open.info]);
      open = null;
    }
  }
  if (open) r.push([open.start, text.length, open.body, text.length, open.info]);
  return r;
}

/** Long base64 strings that turn out to be readable text. */
export function encodedText(text) {
  const out = [];
  const re = /(?<![A-Za-z0-9+/=])[A-Za-z0-9+/]{32,}={0,2}(?![A-Za-z0-9+/=])/g;
  let m;
  while ((m = re.exec(text))) {
    if (m[0].length % 4 || /^[a-f0-9]+$/i.test(m[0])) continue;
    let bin;
    try { bin = atob(m[0]); } catch { continue; }
    const s = printable([...bin].map((c) => c.charCodeAt(0)));
    if (s && /[a-z]{2,}[ /.:]/i.test(s)) out.push({ start: m.index, end: m.index + m[0].length, decoded: s });
  }
  return out;
}

/** A quote safe to print: invisible characters become visible code points. */
export function showable(s, max = 220) {
  let out = '';
  let run = [];
  const flush = () => {
    if (!run.length) return;
    out += run.length > 2 ? `[${run.length} invisible: ${hex(run[0])}…]` : run.map((c) => `[${hex(c)}]`).join('');
    run = [];
  };
  for (const c of s) {
    const cp = c.codePointAt(0);
    if (isInvisible(cp) && cp !== 0xfe0f) { run.push(cp); continue; }
    flush();
    out += cp < 32 && cp !== 9 ? ' ' : c;
    if (out.length > max) return out.trimEnd() + '…';
  }
  flush();
  return out.trim();
}
