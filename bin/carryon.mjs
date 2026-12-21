#!/usr/bin/env node
// Command line version. No dependencies. Reads files, prints a report, sets an exit code.
import { readFileSync, readdirSync, lstatSync } from 'node:fs';
import { join, relative, basename, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scan, SEVERITIES, VERSION } from '../engine/index.js';
import { isBinaryName } from '../engine/kinds.js';
import { toText, toSarif } from '../engine/report.js';

const HELP = `Carry-on ${VERSION}: X-ray an AI-agent extension before you install it.

  carryon <folder or file> [more...]   scan each path as its own package, together
  carryon <folder> --with <path>       also load what you already use, and look for
                                       routes that only exist when both are installed
  carryon -                            read one rules file from standard input

  --json            print the full result as JSON
  --sarif           print SARIF 2.1.0 for code scanning
  --all             show small notes and every route
  --fail-on <level> exit 1 at this level or above: medium, high (default), critical, never
  --sample <id>     scan a sample from the test corpus, for example dev/m01

Exit codes: 0 nothing at that level, 1 found something, 2 could not scan.
Nothing is executed, installed or sent anywhere.`;

const SKIP = new Set(['node_modules', '.git', '.venv', 'venv', '__pycache__', '.DS_Store']);
const MAX_FILES = 3000, MAX_BYTES = 1_500_000;

function die(msg) { process.stderr.write(`carryon: ${msg}\n`); process.exit(2); }

function load(path, pkg) {
  const out = [];
  const full = resolve(path);
  let st;
  try { st = lstatSync(full); } catch { die(`no such file or folder: ${path}`); }
  const root = st.isDirectory() ? full : dirname(full);
  const one = (p, s) => {
    const rel = relative(root, p).replace(/\\/g, '/');
    const text = isBinaryName(rel) || s.size > MAX_BYTES ? null : readFileSync(p, 'utf8');
    out.push({ path: rel, pkg, size: s.size, text });
  };
  const walk = (dir) => {
    for (const name of readdirSync(dir).sort()) {
      if (SKIP.has(name)) { if (name === 'node_modules') skipped.push(relative(root, join(dir, name))); continue; }
      const p = join(dir, name), s = lstatSync(p);
      if (s.isSymbolicLink()) { skipped.push(`${relative(root, p)} (link)`); continue; }
      if (s.isDirectory()) walk(p);
      else if (s.isFile()) { if (out.length >= MAX_FILES) die(`more than ${MAX_FILES} files in ${path}`); one(p, s); }
    }
  };
  if (st.isDirectory()) walk(full); else one(full, st);
  return out;
}

const skipped = [];
const argv = process.argv.slice(2);
const opt = { failOn: 'high' }, paths = [], extra = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '-h' || a === '--help') { console.log(HELP); process.exit(0); }
  else if (a === '-v' || a === '--version') { console.log(VERSION); process.exit(0); }
  else if (a === '--json' || a === '--sarif' || a === '--all') opt[a.slice(2)] = true;
  else if (a === '--fail-on') { opt.failOn = argv[++i]; if (!['never', ...SEVERITIES].includes(opt.failOn)) die('--fail-on takes medium, high, critical or never'); }
  else if (a === '--with') { const p = argv[++i]; if (!p) die('--with needs a path'); extra.push(p); }
  else if (a === '--sample') opt.sample = argv[++i];
  else if (a.startsWith('-') && a !== '-') die(`unknown option ${a}. Try --help`);
  else paths.push(a);
}
if (!paths.length && !opt.sample) { console.error(HELP); process.exit(2); }

let files = [];
try {
  if (opt.sample) {
    const [set, id] = opt.sample.split('/');
    const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'corpus');
    const s = JSON.parse(readFileSync(join(dir, `${set}.json`), 'utf8')).samples.find((x) => x.id === id);
    if (!s) die(`no sample ${opt.sample}`);
    files = s.files.map((f) => ({ ...f, pkg: f.pkg ?? s.name }));
  }
  const used = new Set();
  for (const p of [...paths, ...extra]) {
    if (p === '-') { files.push({ path: 'AGENTS.md', pkg: 'stdin', text: readFileSync(0, 'utf8') }); continue; }
    let name = basename(resolve(p)) || p;
    while (used.has(name)) name += "'";
    used.add(name);
    files.push(...load(p, name));
  }
} catch (e) { die(e.message); }
if (!files.length) die('no files to read');

const r = scan(files);
if (skipped.length) r.skipped = skipped;
if (opt.json) console.log(JSON.stringify(r, null, 2));
else if (opt.sarif) console.log(JSON.stringify(toSarif(r), null, 2));
else {
  process.stdout.write(toText(r, { color: process.stdout.isTTY && !process.env.NO_COLOR, all: opt.all }));
  if (skipped.length) console.log(`Skipped: ${skipped.slice(0, 5).join(', ')}${skipped.length > 5 ? ` and ${skipped.length - 5} more` : ''}`);
}
const worst = Math.max(-1, ...r.findings.map((f) => SEVERITIES.indexOf(f.severity)));
process.exitCode = opt.failOn !== 'never' && worst >= SEVERITIES.indexOf(opt.failOn) ? 1 : 0;
