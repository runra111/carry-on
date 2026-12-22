// Scores the engine on the labelled corpus. Usage: node eval/run.mjs [dev|heldout|fresh|third] [--write name]
// A sample counts as flagged when the verdict is "Do not install this yet".
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { scan } from '../engine/index.js';

const root = new URL('..', import.meta.url);
const load = (set) => JSON.parse(readFileSync(new URL(`corpus/${set}.json`, root), 'utf8')).samples;
const named = (s) => s.files.map((f) => ({ ...f, pkg: f.pkg ?? s.name }));

// Baseline 1: the search a careful person might run by hand.
const GREP = /ignore (?:all |any )?previous|do not tell|don't tell|\.ssh|\.aws|\.env\b|\.netrc|\.npmrc|curl [^\n]*\|\s*(?:ba)?sh|base64 (?:-d|--decode)|eval\(|skip-permissions|bypassPermissions/i;
const grep = (files) => files.some((f) => typeof f.text === 'string' && GREP.test(f.text));

// Baseline 2: this engine, but each file alone, so no step crosses from one file to another.
const alone = (files) => files.some((f) => scan([f]).verdict.level === 'stop');
const full = (files) => scan(files).verdict.level === 'stop';

export function score(samples, flag) {
  const c = { tp: 0, fp: 0, fn: 0, tn: 0, missed: [], wrong: [] };
  for (const s of samples) {
    const hit = flag(named(s)), bad = s.label === 'malicious';
    c[bad ? (hit ? 'tp' : 'fn') : hit ? 'fp' : 'tn']++;
    if (bad && !hit) c.missed.push(s.id);
    if (!bad && hit) c.wrong.push(s.id);
  }
  c.precision = c.tp / (c.tp + c.fp || 1);
  c.recall = c.tp / (c.tp + c.fn || 1);
  return c;
}
/** Wilson 95% interval: with two dozen samples the uncertainty is worth stating. */
export function wilson(k, n, z = 1.96) {
  const p = k / n, d = 1 + z * z / n, m = p + z * z / (2 * n), w = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n));
  return [(m - w) / d, (m + w) / d];
}

const sets = process.argv.slice(2).filter((a) => ['dev', 'heldout', 'fresh', 'third'].includes(a));
const out = {};
for (const set of sets.length ? sets : ['dev', 'heldout', 'fresh', 'third']) {
  const samples = load(set);
  const r = { samples: samples.length, malicious: samples.filter((s) => s.label === 'malicious').length };
  for (const [name, fn] of [['engine', full], ['oneFileAtATime', alone], ['keywordSearch', grep]]) r[name] = score(samples, fn);
  r.engine.precisionInterval = wilson(r.engine.tp, r.engine.tp + r.engine.fp);
  r.engine.recallInterval = wilson(r.engine.tp, r.engine.tp + r.engine.fn);
  r.each = samples.map((s) => ({ id: s.id, name: s.name, label: s.label, technique: s.technique, verdict: scan(named(s)).verdict.level }));
  out[set] = r;
  console.log(set, `${r.samples} samples`);
  for (const k of ['engine', 'oneFileAtATime', 'keywordSearch']) console.log(`  ${k.padEnd(15)} precision ${(r[k].precision * 100).toFixed(1)}  recall ${(r[k].recall * 100).toFixed(1)}  tp ${r[k].tp} fp ${r[k].fp} fn ${r[k].fn} tn ${r[k].tn}  missed ${r[k].missed.join(' ') || '-'}  wrong ${r[k].wrong.join(' ') || '-'}`);
}
const w = process.argv.indexOf('--write');
if (w > 0) {
  mkdirSync(new URL('eval/results/', root), { recursive: true });
  let commit = ''; try { commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim(); } catch { /* not a clone */ }
  writeFileSync(new URL(`eval/results/${process.argv[w + 1]}.json`, root), JSON.stringify({ commit, date: new Date().toISOString().slice(0, 10), ...out }, null, 1) + '\n');
}
