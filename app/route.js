// The route film: the same objects, laid out from the first step to the way out.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const NS = 'http://www.w3.org/2000/svg';

export class Route {
  constructor({ film, canvas, svg, list, paint, onRemove, onOpen }) { Object.assign(this, { film, canvas, svg, list, paint, onRemove, onOpen }); }
  load(result) {
    const nodes = new Map(result.graph.nodes.map((n) => [n.id, n]));
    // Many combinations share few nodes. Take routes, strongest first, while they fit.
    const use = new Set(), paths = [];
    for (const p of result.paths) { const add = p.nodes.filter((n) => !use.has(n)); if (paths.length && use.size + add.length > 16) continue; add.forEach((n) => use.add(n)); paths.push(p); }
    this.paths = paths;
    this.nodes = [...use].map((id) => ({ ...nodes.get(id) }));
    const by = new Map(this.nodes.map((n) => [n.id, n]));
    this.edges = result.graph.edges.filter((e) => paths.some((p) => p.edges.includes(e.id))).map((e) => ({ ...e, a: by.get(e.from), b: by.get(e.to) }));
    for (const n of this.nodes) n.layer = 0;
    for (let i = 0; i < this.nodes.length; i++) for (const e of this.edges) if (e.b.layer < e.a.layer + 1 && e.a.layer + 1 < this.nodes.length) e.b.layer = e.a.layer + 1;
    // All ways out share the last column, outside the machine.
    const last = Math.max(...this.nodes.map((n) => n.layer));
    for (const n of this.nodes) if (n.type === 'out') n.layer = last;
    this.columns = Array.from({ length: last + 1 }, (_, i) => this.nodes.filter((n) => n.layer === i)).filter((c) => c.length);
    this.columns.forEach((c, i) => c.forEach((n) => { n.col = i; }));
    this.build();
    this.layout();
  }
  build() {
    this.list.textContent = '';
    for (const n of this.nodes) {
      const li = el('li', `node ${n.type} ${n.material ?? ''}`);
      const name = el('p', 'name', n.label);
      li.append(name);
      if (n.line) { const b = el('button', 'where', `${n.path.split('/').pop()}:${n.line}`); b.title = `Open ${n.path}, line ${n.line}`; b.addEventListener('click', () => this.onOpen(n)); li.append(b); }
      if (n.removable) { const b = el('button', 'cut', 'Remove'); b.setAttribute('aria-pressed', 'false'); b.setAttribute('aria-label', `Remove: ${n.label}`); b.addEventListener('click', () => this.onRemove(n)); li.append(b); n.button = b; }
      n.li = li;
      this.list.append(li);
    }
  }
  layout() {
    if (!this.columns) return;
    const W = this.film.clientWidth, tall = W < 860, pad = tall ? 0 : Math.max(16, W * 0.018), C = this.columns.length;
    this.film.classList.toggle('tall', tall);
    const most = Math.max(...this.columns.map((c) => c.length));
    const rowH = tall ? 200 : 232;
    const H = tall ? C * rowH + 30 : Math.max(1, most) * rowH + 24;
    this.film.style.height = `${H}px`;
    const step = tall ? rowH : (W - pad * 2) / C;
    this.size = tall ? 34 : Math.min(46, step * 0.31);
    this.columns.forEach((c, i) => {
      if (i) c.sort((a, b) => this.pull(a) - this.pull(b));
      c.forEach((n, k) => {
        if (tall) { n.x = (W / c.length) * (k + 0.5); n.y = i * rowH + 62; n.w = Math.min(230, W / c.length - 12); } 
        else { n.x = pad + step * (i + 0.5); n.y = H / 2 + (k - (c.length - 1) / 2) * rowH - 38; n.w = step - 14; }
        n.li.style.left = `${n.x - n.w / 2}px`; n.li.style.top = `${n.y + (n.object ? this.size * 1.35 : 26)}px`; n.li.style.width = `${n.w}px`;
      });
    });
    // Everything from here on is outside the machine.
    const lastX = tall ? null : pad + step * (C - 1), lastY = tall ? (C - 1) * rowH + 6 : null;
    this.border = { tall, x: lastX, y: lastY, W, H };
    this.draw();
  }
  pull(n) { const from = this.edges.filter((e) => e.b === n).map((e) => (this.border?.tall ? e.a.x : e.a.y)); return from.length ? from.reduce((a, b) => a + b, 0) / from.length : 0; }
  /** alive: node ids and edge ids still on a live route; null means everything is. */
  state(alive, removed) {
    this.alive = alive; this.removed = removed;
    for (const n of this.nodes) {
      const off = alive && !alive.has(n.id);
      n.li.classList.toggle('off', !!off); n.li.classList.toggle('gone', removed.has(n.id));
      if (n.button) { n.button.setAttribute('aria-pressed', removed.has(n.id)); n.button.textContent = removed.has(n.id) ? 'Put back' : 'Remove'; }
    }
    this.draw();
  }
  draw() {
    const { W, H, x, y, tall } = this.border;
    this.svg.textContent = '';
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const add = (tag, at) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, v); this.svg.append(e); return e; };
    add('line', tall ? { x1: 0, x2: W, y1: y, y2: y, class: 'border' } : { x1: x, x2: x, y1: 0, y2: H, class: 'border' });
    const t = add('text', tall ? { x: W - 4, y: y + 18, 'text-anchor': 'end', class: 'out-label' } : { x: x + 12, y: 22, class: 'out-label' });
    t.textContent = 'Outside your machine';
    for (const e of this.edges) {
      const dead = this.alive && !(this.alive.has(e.a.id) && this.alive.has(e.b.id));
      const [x1, y1, x2, y2] = [e.a.x, e.a.y, e.b.x, e.b.y];
      const d = tall ? `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}` : `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;
      add('path', { d, class: `strap ${e.kind}${dead ? ' dead' : ''}` });
    }
    const a = this.nodes.find((n) => n.type === 'agent');
    if (a) add('rect', { x: a.x - 23, y: a.y - 23, width: 46, height: 46, class: `agent${this.alive && !this.alive.has('agent') ? ' dead' : ''}` });
    this.paint(this.canvas, this.nodes.filter((n) => n.object && !this.removed?.has(n.id)).map((n) => ({
      object: n.object, material: n.material, x: n.x, y: n.y, size: this.size * (n.object === 'scroll' ? 0.86 : 1), rx: 0.42, ry: 0.5, rz: n.object === 'key' ? -0.35 : 0.05,
      strength: this.alive && !this.alive.has(n.id) ? 0.16 : 1,
    })), W, H);
  }
}
