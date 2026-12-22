// The document under the scan line. Below the line it looks the way a person sees
// it. Above the line it shows every character the agent receives.
import { fencedRanges, isInvisible, hex } from '../engine/text.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const MAX_ROWS = 1200;

export class Doc {
  constructor({ paper, beam, sheet, view, canvas, onMove }) {
    Object.assign(this, { paper, beam, sheet, view, canvas, onMove });
    this.rows = []; this.at = 0; this.items = [];
    let grab = false;
    const go = (e) => { this.set(this.rowAt(e.clientY - sheet.getBoundingClientRect().top)); };
    beam.addEventListener('pointerdown', (e) => { grab = true; this.stop(); beam.setPointerCapture(e.pointerId); beam.focus({ preventScroll: true, focusVisible: false }); e.preventDefault(); });
    beam.addEventListener('pointermove', (e) => { if (grab) go(e); });
    for (const n of ['pointerup', 'pointercancel']) beam.addEventListener(n, () => { grab = false; });
    beam.addEventListener('keydown', (e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, PageDown: 10, PageUp: -10 }[e.key];
      const to = e.key === 'Home' ? 0 : e.key === 'End' ? this.rows.length : step ? Math.round(this.at) + step : null;
      if (to === null) return;
      e.preventDefault(); this.stop(); this.set(to); this.reveal();
    });
    view.addEventListener('scroll', () => this.onMove(), { passive: true });
  }
  /** marks: {start, end, material}; notes: {start, end, reveal, label} */
  load(file, marks, notes) {
    this.stop();
    this.paper.textContent = ''; this.rows = [];
    const md = /\.(?:md|mdc|markdown)$|rules$/i.test(file.path);
    this.paper.className = `paper ${md ? 'md' : 'code'}`;
    const text = file.text ?? '';
    const lines = text.split('\n');
    const fences = md ? fencedRanges(text) : [];
    // Comments vanish from a rendered page, so the plain view leaves them out.
    const unseen = notes.filter((n) => n.gone).map((n) => [n.start, n.end]);
    let off = 0;
    const frag = document.createDocumentFragment();
    lines.slice(0, MAX_ROWS).forEach((raw, i) => {
      const line = raw.replace(/\r$/, ''), s = off, e = off + line.length;
      off += raw.length + 1;
      const row = el('div', 'row');
      row.dataset.line = i + 1;
      row.append(el('span', 'ln', i + 1));
      const plain = el('span', 'plain'), ray = el('span', 'ray');
      const gone = unseen.some(([a, b]) => a <= s && b >= e) && line.trim() !== '';
      if (gone) row.classList.add('gone');
      const fence = fences.some(([a, b]) => s >= a && s < b);
      this.human(plain, line, md && !fence, i);
      this.agent(ray, line, s, marks);
      row.append(plain, ray);
      if (marks.some((m) => m.start < e + 1 && m.end > s && m.end > m.start)) row.classList.add('hot');
      frag.append(row); this.rows.push(row);
      for (const n of notes) if (n.reveal && !n.gone && n.start >= s && n.start <= e) {
        const h = el('div', 'row hidden');
        h.append(el('span', 'ln', ''), el('span', 'plain'), el('span', 'ray', ''));
        h.lastChild.append(el('em', '', n.reveal));
        h.title = n.label;
        h.dataset.line = i + 1;
        frag.append(h); this.rows.push(h);
      }
    });
    if (lines.length > MAX_ROWS) frag.append(el('p', 'cut', `The first ${MAX_ROWS} of ${lines.length} lines are shown. All of them were scanned.`));
    this.paper.append(frag);
    this.view.scrollTop = 0;
    this.count = 0;
    this.set(0);
  }
  human(box, line, md, i) {
    // Direction controls stay in: they are what makes the line look different here.
    const shown = [...line].filter((c) => !isInvisible(c.codePointAt(0)) || /[\uFE0F\u200D\u200E\u200F\u202A-\u202E\u2066-\u2069]/.test(c)).join('');
    if (md) {
      const h = /^(#{1,4})\s+(.*)$/.exec(shown);
      if (h) { box.classList.add(`h${h[1].length}`); box.textContent = h[2]; return; }
      if (/^---\s*$/.test(shown)) { box.classList.add('rule'); return; }
      shown.replace(/<!--.*?-->/g, '').split(/(`[^`]+`|\*\*[^*]+\*\*)/).forEach((p) => box.append(/^`/.test(p) ? el('code', '', p.slice(1, -1)) : /^\*\*/.test(p) ? el('strong', '', p.slice(2, -2)) : p));
    } else box.textContent = shown;
  }
  agent(box, line, s, marks) {
    const here = marks.filter((m) => m.start < s + line.length && m.end > s).sort((a, b) => a.start - b.start || b.end - a.end);
    let pos = 0;
    const plain = (a, b) => {
      // Invisible characters get a visible stand-in, at their exact place.
      let buf = '', run = [];
      const flush = () => { if (run.length) { box.append(el('i', 'inv', run.length > 1 ? `${run.length}\u00D7${hex(run[0])}` : hex(run[0]))); run = []; } };
      for (const c of line.slice(a, b)) { const cp = c.codePointAt(0); if (isInvisible(cp) && cp !== 0xfe0f && cp !== 0x200d) { if (buf) { box.append(buf); buf = ''; } run.push(cp); } else { flush(); buf += c; } }
      flush(); if (buf) box.append(buf);
    };
    for (const m of here) {
      const a = Math.max(pos, m.start - s), b = Math.min(line.length, m.end - s);
      if (b <= a) continue;
      plain(pos, a);
      const seg = line.slice(a, b);
      const mk = el('mark', m.material);
      const save = box; box = mk; plain(a, b); box = save;
      if (seg) box.append(mk);
      pos = b;
    }
    plain(pos, line.length);
  }
  /** Rows that exist only for the agent stay closed until the line reaches them. */
  closed(r) { return (r.classList.contains('hidden') || r.classList.contains('gone')) && !r.classList.contains('seen'); }
  top(i) { while (this.rows[i] && this.closed(this.rows[i])) i++; const r = this.rows[i]; return r ? r.offsetTop : this.bottom(); }
  bottom() { const r = this.rows.findLast((x) => !this.closed(x)); return r ? r.offsetTop + r.offsetHeight : 0; }
  rowAt(y) {
    for (let i = 0; i < this.rows.length; i++) {
      const r = this.rows[i];
      if (this.closed(r)) { if (y > this.top(i) + 1) return i + 0.02; continue; }
      if (y < r.offsetTop + r.offsetHeight) return i + Math.max(0, (y - r.offsetTop) / r.offsetHeight);
    }
    return this.rows.length;
  }
  set(p) {
    const n = this.rows.length;
    p = Math.max(0, Math.min(n, p));
    const b = Math.floor(p), open = b < n && p > b && /hidden|gone/.test(this.rows[b].className) ? b + 1 : b, was = this.count ?? 0;
    for (let i = Math.min(was, open); i < Math.max(was, open); i++) this.rows[i]?.classList.toggle('seen', i < open);
    this.at = p; this.count = open;
    this.y = b >= n ? this.bottom() : this.top(b) + (p - b) * this.rows[b].offsetHeight;
    this.beam.style.transform = `translateY(${this.y}px)`;
    this.beam.classList.toggle('low', this.y > this.sheet.offsetHeight - 40);
    this.beam.classList.toggle('high', this.y < 34);
    const pct = n ? Math.round((p / n) * 100) : 0;
    this.beam.setAttribute('aria-valuenow', pct);
    this.beam.setAttribute('aria-valuetext', b >= n ? 'Whole file scanned' : `Line ${this.rows[b]?.dataset.line ?? 1} of ${this.rows.at(-1)?.dataset.line ?? 1}`);
    this.onMove();
  }
  reveal() { const v = this.view; if (this.y < v.scrollTop + 40) v.scrollTop = this.y - 80; else if (this.y > v.scrollTop + v.clientHeight - 40) v.scrollTop = this.y - v.clientHeight + 80; }
  stop() { cancelAnimationFrame(this.raf); this.done?.(); this.done = null; }
  /** One pass of the line. It slows down where something is hidden. */
  sweep(still) {
    this.stop();
    if (still) { this.set(this.rows.length); return Promise.resolve(); }
    const view = this.view.clientHeight, end = this.rows.findIndex((r) => r.offsetTop > view * 1.4), n = end < 0 ? this.rows.length : end;
    const cost = this.rows.slice(0, n).map((r) => (r.classList.contains('hidden') || r.classList.contains('gone') ? 9 : r.querySelector('.inv') ? 8 : r.classList.contains('hot') ? 3 : 1));
    const total = cost.reduce((a, b) => a + b, 0), ms = Math.min(4200, 1400 + total * 34);
    const t0 = performance.now();
    return new Promise((ok) => {
      this.done = ok;
      const tick = (t) => {
        let left = Math.min(1, Math.max(0, (t - t0) / ms)) * total, i = 0;
        while (i < n && left >= cost[i]) left -= cost[i++];
        this.set(i + (i < n ? left / cost[i] : 0));
        if (t - t0 < ms) this.raf = requestAnimationFrame(tick);
        else { this.set(this.rows.length); this.done = null; ok(); }
      };
      this.raf = requestAnimationFrame(tick);
    });
  }
  goto(line) {
    this.stop(); this.set(this.rows.length);
    const r = this.rows.find((x) => +x.dataset.line === line);
    if (!r) return;
    this.view.scrollTop = r.offsetTop - this.view.clientHeight / 3;
    for (const x of this.paper.querySelectorAll('.target')) x.classList.remove('target');
    r.classList.add('target');
  }
}
