import { scan, without } from '../engine/index.js';
import { XRay, drawFlat } from './xray.js';
import { Doc } from './doc.js';
import { Route } from './route.js';
import { fromList, fromDrop } from './files.js';
import { accuracy, cli } from './pages.js';
import data from './data.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const say = (n) => WORDS[n] ?? String(n);

const machine = new URLSearchParams(location.search).has('flat') ? null : XRay.make();
const paint = (canvas, items, w, h) => { canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; if (!machine || !machine.draw(canvas, items, w, h)) drawFlat(canvas, items, w, h); };

const state = { files: [], result: null, open: null, removed: new Set(), items: [] };

// ---- document ------------------------------------------------------------------
const doc = new Doc({ paper: $('paper'), beam: $('beam'), sheet: $('sheet'), view: $('window'), canvas: $('objects'), onMove: () => floats() });
let queued = 0;
function floats() {
  if (queued) return;
  queued = requestAnimationFrame(() => {
    queued = 0;
    const v = $('window'), w = v.clientWidth, h = v.clientHeight, top = v.scrollTop, y = (doc.y ?? 0) - top;
    const wide = w > 620, size = wide ? 56 : 27;
    let col = 0, last = -999;
    const spot = new Map(); for (const r of doc.rows) { const l = +r.dataset.line; spot.set(l, [...(spot.get(l) ?? []), r]); }
    const items = state.items.map((it) => {
      const rows = spot.get(it.line) ?? [], row = (it.hidden && rows.find((r) => r.classList.contains('hidden'))) || rows[0];
      if (!row || doc.closed(row)) return null;
      const cy = row.offsetTop + row.offsetHeight / 2 - top;
      col = cy - last < size * 1.9 ? (col + 1) % 3 : 0;
      last = cy;
      // It turns a little as the line moves past, the way a bag does on a belt.
      const pass = Math.max(-1, Math.min(1, (y - cy) / 260));
      return { ...it, size, x: w - (wide ? 92 : 36) - col * size * 1.75, y: cy, rx: 0.36 + pass * 0.18, ry: 0.55 - pass * 0.35, rz: it.object === 'key' ? -0.3 : 0.12 };
    }).filter((it) => it && it.y > -90 && it.y < h + 90);
    paint($('objects'), items, w, h);
    const c = $('objects'), k = c.width / w;
    c.getContext('2d').clearRect(0, Math.max(0, y) * k, c.width, c.height);
  });
}

function openFile(id, line) {
  const f = state.files.find((x) => `${x.pkg}:${x.path}` === id);
  if (!f) return;
  state.open = id;
  for (const b of $('belt').children) if (b.dataset.id) { b.setAttribute('aria-selected', b.dataset.id === id); b.tabIndex = b.dataset.id === id ? 0 : -1; }
  $('belt').querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  const r = state.result;
  const found = r.findings.filter((x) => x.file === id && x.line), nodes = r.graph.nodes.filter((n) => n.file === id && n.type !== 'script' && n.line);
  const marks = [...nodes.filter((n) => n.type !== 'handoff' && !(n.type === 'entry' && n.object === 'scroll' && !n.hidden && n.cut === 'lines')), ...found.filter((x) => x.severity !== 'info' && x.rule !== 'exfiltration-path' && x.rule !== 'open-combination')]
    .filter((m) => m.end > m.start && m.material).map((m) => ({ start: m.start, end: Math.min(m.end, f.text?.length ?? 0), material: m.material }));
  const notes = [];
  for (const x of found) if (x.reveal && !notes.some((n) => n.start === x.start || (n.start <= x.start && n.end >= x.end))) notes.push({ start: x.start, end: x.end, reveal: x.reveal, label: x.title, gone: /comment/.test(x.rule) || x.rule === 'concealed-instructions' });
  const items = [];
  const put = (line, object, material, hidden) => { if (!items.some((i) => i.line === line && i.object === object)) items.push({ line, object, material, hidden }); };
  for (const x of found) if (['hidden-text', 'concealed-instructions', 'direction-override', 'lookalike-letters', 'encoded-text', 'invisible-characters'].includes(x.rule)) put(x.line, 'scroll', 'words', !!x.reveal);
  for (const n of nodes) if (n.object) put(n.line, n.object === 'scroll' && n.type === 'handoff' ? 'scroll' : n.object, n.material, n.hidden || false);
  for (const x of found) if (x.material === 'machine' && ['auto-run', 'remote-code', 'decoded-code', 'persistence', 'destructive'].includes(x.rule)) put(x.line, 'gear', 'machine');
  items.sort((a, b) => a.line - b.line);
  state.items = items.slice(0, 60);
  if (f.text == null) { doc.load({ path: f.path, text: 'This file is not text, so it was not opened.' }, [], []); return; }
  doc.load(f, marks, notes);
  if (line) doc.goto(line);
  else { clearTimeout(state.timer); state.timer = setTimeout(() => doc.sweep(still()), still() ? 0 : 500); }
}

$('belt').addEventListener('keydown', (e) => {
  const tabs = [...$('belt').querySelectorAll('.tab')], i = tabs.indexOf(document.activeElement);
  const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
  if (i < 0 || to === undefined) return;
  e.preventDefault();
  const b = tabs[(to + tabs.length) % tabs.length]; b.focus(); b.click();
});

// ---- result ------------------------------------------------------------------------
function show(files, { keep } = {}) {
  const t0 = performance.now();
  let r;
  try { r = scan(files); } catch (e) { console.error(e); return toast('The scan stopped on an unexpected file. Nothing was sent anywhere. Try a smaller folder.'); }
  state.ms = performance.now() - t0;
  Object.assign(state, { files, result: r, removed: new Set() });
  if (!keep) for (const i of document.querySelectorAll('#samples input')) i.checked = false;

  // Worst file first: that is the one to look at.
  const weight = new Map();
  for (const f of r.findings) if (f.file) weight.set(f.file, (weight.get(f.file) ?? 0) + [0, 1, 4, 20, 40][['info', 'low', 'medium', 'high', 'critical'].indexOf(f.severity)] + (f.reveal && !['info', 'low'].includes(f.severity) ? 60 : 0));
  const order = [...r.files].sort((a, b) => (weight.get(b.id) ?? 0) - (weight.get(a.id) ?? 0) || b.loaded - a.loaded || a.path.localeCompare(b.path));
  const belt = $('belt');
  belt.textContent = '';
  order.slice(0, 60).forEach((f) => {
    const b = el('button', 'tab');
    b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'paper'); b.dataset.id = f.id;
    b.title = `${r.packages.length > 1 ? f.pkg + ': ' : ''}${f.path}`;
    b.append(el('span', '', f.path.split('/').pop()));
    const mats = new Set(r.findings.filter((x) => x.file === f.id && !['info', 'low'].includes(x.severity)).map((x) => x.material));
    for (const n of r.graph.nodes) if (n.file === f.id && n.material && n.type !== 'handoff' && n.type !== 'script') mats.add(n.material);
    const dots = el('i', 'dots'); for (const m of ['words', 'data', 'machine']) if (mats.has(m)) dots.append(el('b', m));
    b.append(dots);
    b.addEventListener('click', () => openFile(f.id));
    belt.append(b);
  });
  if (order.length > 60) belt.append(el('span', 'more', `and ${order.length - 60} more, scanned`));

  const v = $('verdict');
  v.textContent = ''; v.className = r.verdict.level;
  v.append(el('h2', '', r.verdict.title), el('p', '', `${plural(r.files.filter((f) => f.read).length, 'file')} read in ${Math.max(1, Math.round(state.ms))} ms. ${r.verdict.detail}`));
  if (r.paths.length) { const a = el('button', 'jump', r.paths.length === 1 ? 'Follow the route out' : `Follow the ${say(r.paths.length).toLowerCase()} routes out`); a.addEventListener('click', () => $('route').scrollIntoView({ behavior: still() ? 'auto' : 'smooth' })); v.append(a); } 
  else if (r.findings.length) { const a = el('button', 'jump', 'See what was found'); a.addEventListener('click', () => $('found').scrollIntoView({ behavior: still() ? 'auto' : 'smooth' })); v.append(a); }

  $('setup').hidden = false;
  openFile(order[0].id);
  routes(); findings();
}

function routes() {
  const r = state.result, box = $('route');
  box.hidden = !r.paths.length;
  if (box.hidden) return;
  const live = r.paths.filter((p) => p.grade !== 'dormant'), n = r.paths.length, open = r.paths.every((p) => p.grade === 'open'), asleep = !live.length;
  const c = r.cut.length, joint = r.jointPaths.length === n && r.packages.length > 1;
  $('route-title').textContent = asleep ? `${say(n)} route${n > 1 ? 's' : ''} out, waiting for something to start ${n > 1 ? 'them' : 'it'}`
    : `${say(n)} ${open ? 'possible ' : ''}route${n > 1 ? 's' : ''} out${c === 1 ? (n > 1 ? `, and one change breaks ${n === 2 ? 'both' : 'them all'}` : ', and one change breaks it') : `, ${c} changes break them all`}`;
  const seen = new Set(), t = $('route-text');
  t.textContent = r.paths.map((p) => p.sentence).filter((s) => !seen.has(s) && seen.add(s)).slice(0, open ? 1 : 2).join(' ') + (joint ? ' Neither package has this route on its own.' : '');
  route.load(r);
  route.state(null, state.removed);
  cutbox();
}

const route = new Route({
  film: $('film'), canvas: $('film-objects'), svg: $('film-lines'), list: $('film-nodes'), paint,
  onOpen: (n) => { openFile(n.file, n.line); $('belt').scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' }); },
  onRemove: (n) => { state.removed.has(n.id) ? state.removed.delete(n.id) : state.removed.add(n.id); rescan(); },
});

/** The honest check: edit the files, scan them again, and draw what is left. */
function rescan() {
  const r = state.result, gone = state.removed;
  if (!gone.size) { route.state(null, gone); return cutbox(); }
  const t0 = performance.now(), again = scan(without(state.files, r, [...gone])), ms = performance.now() - t0;
  const live = again.paths.filter((p) => p.grade !== 'dormant');
  const same = r.cut.length && live.length === 0 && r.paths.every((p) => p.grade === 'dormant') ? again.paths : live;
  route.state(new Set(same.flatMap((p) => p.nodes)), gone);
  cutbox({ live: live.length, asleep: again.paths.length - live.length, ms });
}
function cutbox(after) {
  const box = $('cutbox'), r = state.result, node = (id) => r.graph.nodes.find((n) => n.id === id);
  box.textContent = '';
  if (after) {
    const left = after.live || (r.paths.every((p) => p.grade === 'dormant') ? after.asleep : 0);
    box.append(el('h3', '', left ? `${say(left)} route${left > 1 ? 's' : ''} left` : after.asleep ? 'No route can start any more' : 'No route is left'),
      el('p', '', `The files were edited in memory and scanned again in ${Math.max(1, Math.round(after.ms))} ms.${!left && after.asleep ? ` ${say(after.asleep)} sleeping route${after.asleep > 1 ? 's remain' : ' remains'}: the script is still there, but nothing starts it.` : ''}`));
    const b = el('button', '', 'Put everything back'); b.addEventListener('click', () => { state.removed.clear(); rescan(); }); box.append(b);
    return;
  }
  box.append(el('h3', '', r.cut.length === 1 ? 'The smallest change' : `The ${r.cut.length} smallest changes`));
  const ul = el('ul');
  for (const id of r.cut) { const n = node(id); ul.append(el('li', '', `${n.edit}${n.cut === 'file' ? '' : `: ${n.path}, line ${n.line}`}`)); }
  const b = el('button', 'main', 'Try it'); b.addEventListener('click', () => { r.cut.forEach((id) => state.removed.add(id)); rescan(); });
  box.append(ul, b);
}

function findings() {
  const r = state.result, all = $('notes').checked, small = r.findings.filter((f) => ['info', 'low'].includes(f.severity)).length;
  const list = r.findings.filter((f) => all || !['info', 'low'].includes(f.severity));
  $('found').hidden = false; $('notes-toggle').hidden = !small;
  $('found-title').textContent = list.length ? `${say(list.length)} thing${list.length > 1 ? 's' : ''} to read` : small ? `Only ${plural(small, 'small note')}` : 'Nothing suspicious in these files';
  const box = $('list');
  box.textContent = '';
  for (const f of list.slice(0, 120)) {
    const a = el('article', `find ${f.severity} ${f.material ?? ''}`);
    const head = el('div', 'fh');
    head.append(el('span', 'sev', f.severity), el('h3', '', f.title));
    if (f.line) { const b = el('button', 'where', `${f.path}:${f.line}:${f.col}`); b.addEventListener('click', () => { openFile(f.file, f.line); $('belt').scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' }); }); head.append(b); } else head.append(el('span', 'where', f.path));
    const body = el('div', 'fb');
    body.append(el('pre', '', f.quote));
    if (f.reveal) { const p = el('p', 'reads', f.reveal); p.prepend(el('b', '', 'The agent reads: ')); body.append(p); }
    if (f.detail) body.append(el('p', '', f.detail));
    if (f.chars) body.append(el('p', 'chars', `Characters: ${f.chars.join(', ')}`));
    const w = el('p', '', f.why); body.append(w);
    const x = el('p', 'fix'); x.append(el('b', '', 'Fix: '), f.fix); body.append(x);
    a.append(head, body);
    box.append(a);
  }
  if (list.length > 120) box.append(el('p', '', `${list.length - 120} more are in the command line report.`));
  const cov = [];
  if (r.unread.length) cov.push(`${plural(r.unread.length, 'file')} not opened: ${r.unread.slice(0, 6).map((u) => `${u.path} (${u.why})`).join(', ')}${r.unread.length > 6 ? ' and more' : ''}.`);
  const odd = r.files.filter((f) => f.kind === 'data' && /\.(?:rb|php|pl|rs|java|kt|swift|cs|lua|c|cpp)$|(?:^|\/)Makefile$/.test(f.path));
  if (odd.length) cov.push(`Read as plain text only, because their language is not followed: ${odd.slice(0, 6).map((f) => f.path).join(', ')}.`);
  $('coverage').textContent = cov.join(' ');
}
$('notes').addEventListener('change', findings);

// ---- input ---------------------------------------------------------------------------
data.samples.forEach((s, i) => {
  const l = el('label'), r = el('input');
  r.type = 'radio'; r.name = 'sample'; r.value = s.id; if (!i) r.checked = true;
  l.append(r, el('span', '', s.name), el('small', '', s.hint));
  r.addEventListener('change', () => show(s.files, { keep: true }));
  $('samples').append(l);
});
let adding = false;
const take = async (get) => {
  try {
    const { name, files } = await get();
    if (!files.length) return toast('That folder has no files to read.');
    if (files.length > 80) { toast(`Scanning ${files.length} files`); await new Promise((ok) => setTimeout(ok, 60)); }
    if (adding) {
      const base = state.files.map((f) => (f.pkg === 'your files' ? { ...f, pkg: 'the extension' } : f)), used = new Set(base.map((f) => f.pkg));
      let pkg = name === 'your files' || used.has(name) ? 'your setup' : name;
      while (used.has(pkg)) pkg += ' 2';
      show([...base, ...files.map((f) => ({ ...f, pkg }))]);
    } else show(files.map((f) => ({ ...f, pkg: name })));
    if (files.length > 80) $('toast').hidden = true;
    scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' });
  } catch (e) { toast(e.message || 'These files could not be read.'); } finally { adding = false; }
};
$('pick').addEventListener('click', () => { adding = false; $('folder').click(); });
$('pickfile').addEventListener('click', () => { adding = false; $('files').click(); });
$('addsetup').addEventListener('click', () => { adding = true; $('files').click(); });
for (const id of ['folder', 'files']) $(id).addEventListener('change', (e) => { const l = [...e.target.files]; e.target.value = ''; if (l.length) take(() => fromList(l)); });
$('paste').addEventListener('click', () => { const b = $('pastebox'); b.hidden = !b.hidden; $('paste').setAttribute('aria-expanded', !b.hidden); if (!b.hidden) $('pastetext').focus(); });
$('paste').setAttribute('aria-expanded', 'false');
$('pastebox').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('pastetext').value, path = $('pastename').value.trim() || 'AGENTS.md';
  if (!text.trim()) return toast('Paste some text first.');
  show([{ path, text, pkg: 'pasted text' }]);
});
let depth = 0;
addEventListener('dragenter', (e) => { e.preventDefault(); depth++; $('drop').hidden = false; });
addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; $('drop').hidden = true; } });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); depth = 0; $('drop').hidden = true; adding = false; const dt = e.dataTransfer; take(() => fromDrop(dt)); });
function toast(text) { const t = $('toast'); t.textContent = text; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 6000); }

// ---- pages ------------------------------------------------------------------------------
accuracy($('view-accuracy'), data.eval); cli($('view-cli'), data.cli);
function page() {
  const v = ['accuracy', 'cli'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'scan';
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== `view-${v}`;
  for (const a of document.querySelectorAll('nav a')) a.toggleAttribute('aria-current', a.dataset.view === v);
  if (v === 'scan') { route.layout(); floats(); }
  scrollTo(0, 0);
}
addEventListener('hashchange', page);
let sized;
addEventListener('resize', () => { clearTimeout(sized); sized = setTimeout(() => { doc.set(doc.at); if (!$('route').hidden) route.layout(); }, 80); });
page();
show(data.samples[0].files, { keep: true });
document.fonts.ready.then(() => { doc.set(doc.at); route.layout(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
