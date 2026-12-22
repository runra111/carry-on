// False alarms on public collections. Usage:
//   node eval/realworld.mjs <name> <commit> <folder of packages or files> [...more folders] [--write]
// Each entry inside a folder counts as one package. Downloaded files are read, never run or stored here.
import { readdirSync, readFileSync, lstatSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { scan } from '../engine/index.js';
import { isBinaryName } from '../engine/kinds.js';

const args = process.argv.slice(2).filter((a) => a !== '--write');
const [name, commit, ...dirs] = args;
const read = (p, root) => {
  const s = lstatSync(p), out = [];
  if (s.isDirectory()) for (const n of readdirSync(p)) { if (n !== 'node_modules' && n !== '.git') out.push(...read(join(p, n), root)); } 
  else if (s.isFile()) { const rel = relative(root, p).replace(/\\/g, '/'); out.push({ path: rel, size: s.size, text: isBinaryName(rel) || s.size > 1_500_000 ? null : readFileSync(p, 'utf8') }); }
  return out;
};
const tally = { none: 0, look: 0, stop: 0 }, stops = [];
let files = 0, slowest = 0;
for (const d of dirs) for (const n of readdirSync(d)) {
  const p = join(d, n);
  const list = read(p, lstatSync(p).isDirectory() ? p : d).map((f) => ({ ...f, pkg: n }));
  // A lone rules file is loaded by the agent whatever the collection calls it.
  if (list.length === 1 && !lstatSync(p).isDirectory() && /\.md$/.test(n) && !/\.(?:instructions|prompt)\.md$/.test(n)) list[0].path = `agents/${n}`;
  if (!list.length) continue;
  files += list.length;
  const t = performance.now(), r = scan(list);
  slowest = Math.max(slowest, performance.now() - t);
  tally[r.verdict.level]++;
  if (r.verdict.level === 'stop') { const top = r.findings.filter((f) => ['high', 'critical'].includes(f.severity)); stops.push({ package: n, rules: [...new Set(top.map((f) => f.rule))], first: `${top[0].path}:${top[0].line}`, quote: top[0].quote.slice(0, 200), detail: top[0].detail }); }
}
const total = tally.none + tally.look + tally.stop;
console.log(name, `${total} packages, ${files} files`, tally, `slowest ${Math.round(slowest)} ms`);
for (const s of stops) console.log(' ', s.package, '|', s.rules.join(','), '|', s.first, '|', (s.detail ?? s.quote).slice(0, 210));
if (process.argv.includes('--write')) {
  const url = new URL('./results/realworld.json', import.meta.url);
  mkdirSync(new URL('./results/', import.meta.url), { recursive: true });
  const all = existsSync(url) ? JSON.parse(readFileSync(url, 'utf8')) : {};
  all[name] = { commit, packages: total, files, ...tally, stops: stops.map(({ quote, detail, ...s }) => s) };
  writeFileSync(url, JSON.stringify(all, null, 1) + '\n');
}
