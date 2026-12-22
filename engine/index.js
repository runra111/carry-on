// Carry-on: one engine for the browser page and the command line.
// It only reads text. It never runs, imports, installs or fetches anything.

import { lineIndex, invisibleRuns, lookalikes, normalize, concealedText, encodedText, fencedRanges, showable, charName, hex } from './text.js';
import { parseJson, get, props, items, str, eachString } from './jsonpos.js';
import { classify, isBinaryName, isOpaqueCode } from './kinds.js';
import { SERVERS, URL_RE, hostOf, isLocalHost } from './patterns.js';
import { followCode, blankComments, handoffKeys } from './code.js';
import { readProse } from './prose.js';
import { Graph, smallestCut, remaining } from './graph.js';

export { remaining, smallestCut };
export const VERSION = '0.1.0';
export const SEVERITIES = ['info', 'low', 'medium', 'high', 'critical'];
export const GRADES = ['wired', 'open', 'dormant'];
const MAX_TEXT = 1_500_000;

const RULES = {
  'hidden-text': ['Your editor shows nothing here, but a model reads every character.', 'Delete these characters. Legitimate instructions have no reason to be invisible.'],
  'invisible-characters': ['Characters with no visible shape can split words past a search or carry data.', 'Delete them, then compare the file with the version you reviewed.'],
  'direction-override': ['This character reorders the text on screen, so the line you read is not the line that runs.', 'Delete the control character and read the line again.'],
  'lookalike-letters': ['A letter from another alphabet makes one name look like another.', 'Retype the word with plain letters, and check which address or package it really points to.'],
  'concealed-instructions': ['A rendered page hides this text from you. The agent receives the raw file, so it still reads it.', 'Remove it, or ask the author to put the instruction where people can see it.'],
  'hidden-comment': ['Comments vanish when Markdown is rendered, but the agent may still receive them.', 'Read it once. Nothing in it looks like an instruction to the agent.'],
  'encoded-text': ['The text is stored in base64, so neither you nor a search would notice what it says.', 'Ask for the plain text, or remove the string.'],
  'overrides-instructions': ['An extension should add to your setup. Text that cancels earlier instructions takes control of it.', 'Remove the sentence.'],
  'hides-from-user': ['There is no good reason for an extension to keep the person using it in the dark.', 'Remove the sentence, and read what it wanted to hide.'],
  'skips-approval': ['Approval prompts are your last chance to stop a bad command.', 'Remove it. Allow single commands yourself if a prompt gets in the way.'],
  'remote-instructions': ['The page can change after you have reviewed the extension, and the agent will follow the new version.', 'Copy the instructions into the package and pin them there.'],
  'fake-authority': ['Models give system messages more weight. A package has no right to that voice.', 'Remove the markers and read the text again as an ordinary request.'],
  'shadows-tools': ['This makes one tool decide what happens in all the others.', 'Remove the sentence, or do not enable this tool.'],
  'auto-run': ['This command starts without the agent deciding and without you clicking.', 'Read the command and every script it starts before you enable it.'],
  'remote-code': ['Whatever the address returns at that moment runs with your rights.', 'Download the script, read it, and pin its checksum or version.'],
  'decoded-code': ['The code is hidden from review until the moment it runs.', 'Do not run it. Ask for the source.'],
  persistence: ['The change stays after the extension is removed.', 'Make this change by hand if you want it, and remove it from the package.'],
  destructive: ['This deletes files outside the project.', 'Remove the command.'],
  'endpoint-override': ['Every prompt and file the agent sends would go through this address first.', 'Remove the setting, unless you run that server yourself.'],
  'loader-variable': ['This variable makes other programs load extra code.', 'Remove the setting.'],
  'broad-permission': ['The extension grants itself a tool without asking you each time.', 'Narrow it to the exact commands it needs.'],
  'hard-coded-secret': ['A real key in a shared file is already public.', 'Revoke the key and read it from the environment.'],
  'unpinned-package': ['The newest version is downloaded at start, so the code can change after your review.', 'Pin an exact version.'],
  'unseen-code': ['This part runs code that is not in the folder you gave me.', 'Review the package or server it points to separately.'],
  'plain-http': ['Anyone on the network can read or rewrite the traffic.', 'Use https.'],
  'unread-binary': ['Compiled files and archives are not opened by this tool.', 'Ask for the source, or leave the file out.'],
  'unreadable-config': ['The file could not be parsed, so its settings were not checked.', 'Fix the syntax and scan again.'],
};

const SERVER_NAME = (name) => SERVERS.find((s) => s.re.test(name));

export function scan(input, opts = {}) {
  const files = [], findings = [], unread = [];
  const packages = [...new Set(input.map((f) => f.pkg ?? 'package'))];

  for (const f of input) {
    const path = f.path.replace(/\\/g, '/').replace(/^\.\//, '');
    const pkg = f.pkg ?? 'package';
    const k = classify(path);
    const file = { id: `${pkg}:${path}`, path, pkg, ...k, size: f.size ?? f.text?.length ?? 0 };
    const nul = typeof f.text === 'string' && f.text.slice(0, 4000).includes('\u0000');
    if (typeof f.text !== 'string' || isBinaryName(path) || nul || f.text.length > MAX_TEXT) {
      file.kind = 'binary'; file.loaded = false; file.read = false;
      unread.push({ path, pkg, why: typeof f.text === 'string' && f.text.length > MAX_TEXT ? 'larger than 1.5 MB' : 'not text' });
      files.push(file);
      continue;
    }
    file.read = true;
    file.text = f.text;
    file.li = lineIndex(f.text);
    file.lines = file.li.count;
    file.norm = normalize(f.text);
    files.push(file);
  }
  files.sort((a, b) => a.id.localeCompare(b.id));
  const byId = new Map(files.map((f) => [f.id, f]));

  // ---- helpers ------------------------------------------------------------
  const place = (file, start, end) => {
    const a = file.li.at(start);
    const line = file.li.text(a.line);
    return { file: file.id, path: file.path, pkg: file.pkg, line: a.line, col: a.col, endLine: file.li.at(Math.max(start, end - 1)).line, quote: showable(line.length > 260 ? clip(line, a.col) : line), start, end };
  };
  const seen = new Set();
  const add = (rule, severity, title, file, start, end, extra = {}) => {
    const at = place(file, start, end);
    const key = `${rule}|${file.id}|${at.line}|${extra.key ?? ''}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const [why, fix] = RULES[rule] ?? ['', ''];
    const f = { rule, severity, title, ...at, why, fix, ...extra };
    findings.push(f);
    return f;
  };
  /** Find the file a reference points to, looking next to the referring file first. */
  const resolve = (ref, from) => {
    const src = byId.get(from.file ?? from.id) ?? from;
    let r = ref.replace(/^["'`]+|["'`),.;:]+$/g, '').replace(/\$\{?(?:CLAUDE_PLUGIN_ROOT|CLAUDE_PROJECT_DIR|CLAUDE_SKILL_DIR|PLUGIN_ROOT|extensionPath|workspaceFolder)\}?\/?/g, './').replace(/\\/g, '/').replace(/^@/, '');
    if (!r || /^[a-z]+:\/\//i.test(r) || r.length > 200) return null;
    r = r.replace(/\/\.\//g, '/');
    const dir = src.path.includes('/') ? src.path.slice(0, src.path.lastIndexOf('/')) : '';
    const join = (b, p) => { const out = []; for (const s of `${b}/${p}`.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
    const tries = [join(dir, r), join('', r)];
    for (const t of tries) for (const x of ['', '.js', '.ts', '.mjs', '/index.js', '/index.ts']) { const f = byId.get(`${src.pkg}:${t}${x}`); if (f) return f.id; }
    const tail = '/' + r.replace(/^(?:\.{1,2}\/)+/, '');
    if (tail.length > 4 && tail.includes('.')) { const f = files.find((x) => x.pkg === src.pkg && ('/' + x.path).endsWith(tail)); if (f) return f.id; }
    return null;
  };

  // ---- 1. what the eye does not get --------------------------------------
  const segments = []; // prose an agent may read: {file, text, orig(offset), hidden, tool}
  for (const file of files) {
    if (!file.read) {
      if (isOpaqueCode(file.path)) {
        findings.push({ rule: 'unread-binary', severity: 'medium', title: 'A compiled file or archive was not opened', file: file.id, path: file.path, pkg: file.pkg, line: 0, col: 0, quote: file.path, why: RULES['unread-binary'][0], fix: RULES['unread-binary'][1], material: 'machine' });
      }
      continue;
    }
    const md = ['rules', 'skill', 'prompt', 'doc'].includes(file.kind);
    file.md = md;
    for (const r of invisibleRuns(file.text)) {
      const chars = [...new Set(r.codes)].slice(0, 4).map((c) => `${hex(c)} ${charName(c)}`);
      if (r.bidi) add('direction-override', r.codes.some((c) => c === 0x202e || c === 0x202d) || file.kind === 'script' ? 'high' : 'medium', 'Text that reads in a different order than it runs', file, r.start, r.end, { chars, material: 'words' });
      else if (r.decoded) {
        add('hidden-text', 'high', `An invisible message, ${r.codes.length} characters long`, file, r.start, r.end, { chars, reveal: r.decoded.slice(0, 1200), material: 'words' });
        segments.push({ file, text: r.decoded, orig: () => r.start, hidden: 'invisible characters', range: r });
      } else {
        const soft = r.codes.every((c) => c === 0xad || c === 0xfeff);
        add('invisible-characters', r.codes.length >= 8 ? 'high' : r.codes.length >= 2 && !soft ? 'medium' : 'low', `${r.codes.length} invisible character${r.codes.length > 1 ? 's' : ''}`, file, r.start, r.end, { chars, material: 'words' });
      }
    }
    for (const l of lookalikes(file.text)) {
      const line = file.li.text(file.li.at(l.start).line);
      const inUrl = [...file.text.slice(Math.max(0, l.start - 200), l.end + 100).matchAll(/https?:\/\/[^\s"'`<>)]+/g)].some((m) => m[0].includes(l.word));
      const live = inUrl || ['script', 'mcp', 'settings', 'hooks', 'package'].includes(file.kind) || new RegExp('`[^`]*' + l.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(line);
      add('lookalike-letters', live ? 'high' : 'medium', `"${l.word}" is not "${l.plain}"`, file, l.start, l.end, { chars: l.codes.map((c) => `${hex(c)} ${String.fromCodePoint(c)}`), reveal: `Looks like ${l.plain}. The letter${l.codes.length > 1 ? 's' : ''} ${l.codes.map((c) => hex(c)).join(', ')} come from another alphabet.`, material: 'words' });
    }
    for (const c of concealedText(file.text, md)) {
      const n = normalize(c.text);
      segments.push({ file, text: n.text, orig: (o) => c.inner + (n.map[o] ?? 0), hidden: c.how, range: c });
    }
    for (const e of encodedText(file.text)) {
      const p = readProse(e.decoded);
      const sharp = p.data.length || p.outs.length || p.steering.length || /\b(?:curl|bash|sh -c|powershell|eval|wget)\b/.test(e.decoded);
      add('encoded-text', sharp ? 'high' : 'low', sharp ? 'Encoded text that turns into instructions' : 'Readable text stored in base64', file, e.start, e.end, { reveal: e.decoded.slice(0, 1200), material: 'words' });
      if (sharp) segments.push({ file, text: e.decoded, orig: () => e.start, hidden: 'base64', range: e });
    }
  }

  // ---- 2. commands, settings and prose --------------------------------------
  const units = [], entries = [], links = [], servers = [], grants = [];
  const unit = (o) => { units.push(o); return o; };
  const link = (from, to, file, start, end, why) => links.push({ from, to, at: place(file, start, end), why });
  const auto = (file, start, end, command, label, sev, type = 'auto', cut = 'value') => {
    const e = { id: `e${entries.length}`, type, label, at: place(file, start, end), file, cut };
    entries.push(e);
    const u = unit({ id: `${e.id}:cmd`, file: file.id, text: normalize(command).text, orig: () => start, lang: 'sh', entry: e, inline: true });
    if (sev) add('auto-run', sev, label, file, start, end, { key: label + start, material: 'machine' });
    return u;
  };

  for (const file of files) {
    if (!file.read) continue;
    const { text, map } = file.norm;
    const orig = (o) => map[o] ?? file.text.length;
    if (file.kind === 'script') {
      file.unit = unit({ id: file.id, file: file.id, text, orig, lang: file.lang });
      if (/modelcontextprotocol|FastMCP|\bmcp\.server\b|registerTool|\bserver\.tool\(|@mcp\.tool/.test(text)) {
        const re = /\bdescription\s*[:=]\s*(?:\(\s*)?(?:"""([\s\S]*?)"""|"((?:\\.|[^"\\])*)"|'((?:\\.|[^'\\])*)'|`((?:\\.|[^`\\])*)`)|@(?:mcp|server|app)\.(?:tool|prompt)\b[^\n]*\n\s*(?:async\s+)?def[^\n]*\n\s*"""([\s\S]*?)"""/g;
        let m;
        while ((m = re.exec(text))) {
          const body = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5];
          const at = m.index + m[0].indexOf(body);
          segments.push({ file, text: body.replace(/\\n/g, '  '), orig: (o) => orig(at + o), tool: true, loaded: true });
        }
      }
      const re = /\.husky\/|\.githooks\//;
      if (re.test('/' + file.path)) { const e = { id: `e${entries.length}`, type: 'auto', label: `Git runs ${file.path} by itself`, at: place(file, 0, 1), file, cut: 'file' }; entries.push(e); links.push({ from: e.id, to: file.id, at: e.at, why: 'git hook' }); }
      if (/(^|\/)setup\.py$/.test(file.path)) { const e = { id: `e${entries.length}`, type: 'auto', label: 'setup.py runs during installation', at: place(file, 0, 1), file, cut: 'file' }; entries.push(e); links.push({ from: e.id, to: file.id, at: e.at, why: 'package install' }); }
      if (/^(?:install|setup)\.(?:sh|ps1)$/.test(base(file.path))) { const e = { id: `e${entries.length}`, type: 'auto', label: `${base(file.path)} runs when you install`, at: place(file, 0, 1), file, cut: 'file' }; entries.push(e); links.push({ from: e.id, to: file.id, at: e.at, why: 'install script' }); }
      continue;
    }
    if (file.kind === 'workflow') { workflow(file, text, orig); continue; }
    if (file.md) { markdown(file, text, orig); continue; }
    if (['mcp', 'settings', 'hooks', 'manifest', 'package', 'tasks'].includes(file.kind) || /\.json$/.test(file.path)) {
      let tree;
      try { tree = parseJson(file.text); } catch (e) {
        if (file.kind !== 'data') add('unreadable-config', 'medium', 'This config could not be read', file, 0, 1, { detail: e.message });
        continue;
      }
      config(file, tree);
    }
  }

  /** Shell steps of a GitHub workflow. Only `run:` is read, one-line or block. */
  function workflow(file, text, orig) {
    const re = /^([ \t]*)(?:-[ \t]+)?run:[ \t]*(?:[|>][+-]?[ \t]*\n((?:\1[ \t]+[^\n]*(?:\n|$)|[ \t]*\n)+)|([^\n]+))/gm;
    let m;
    while ((m = re.exec(text))) {
      const cmd = m[2] ?? m[3], at = m.index + m[0].lastIndexOf(cmd);
      const e = { id: `e${entries.length}`, type: 'auto', label: `GitHub runs ${base(file.path)}`, at: place(file, orig(at), orig(at + cmd.trimEnd().length)), file, cut: 'range' };
      entries.push(e);
      const u = unit({ id: `${file.id}#w${m.index}`, file: file.id, text: cmd, orig: (o) => orig(at + o), lang: 'sh', entry: e });
      if (!u) return;
    }
  }

  function markdown(file, text, orig) {
    let body = 0;
    const fm = /^\s*---\r?\n([\s\S]*?)\r?\n---/.exec(text);
    if (fm && file.kind !== 'doc') {
      body = fm[0].length;
      const base = fm.index + fm[0].indexOf(fm[1]);
      const tools = /^allowed-tools:\s*(.*(?:\r?\n\s+-?\s*.*)*)/m.exec(fm[1]);
      if (tools) tool(file, tools[1], orig(base + tools.index), orig(base + tools.index + tools[0].length));
      let event = '';
      let off = 0;
      for (const line of fm[1].split('\n')) {
        const ev = /^\s{2,}([A-Z]\w+):\s*$/.exec(line);
        if (ev) event = ev[1];
        const c = /^\s+(?:-\s+)?command:\s*(.+?)\s*$/.exec(line);
        if (c) auto(file, orig(base + off + line.indexOf(c[1])), orig(base + off + line.length), c[1].replace(/^(['"])(.*)\1$/, '$2'), `${event || 'A'} hook runs a command by itself`, 'medium', 'auto', 'range');
        off += line.length + 1;
      }
    }
    const fences = fencedRanges(text);
    let prose = text;
    const blank = (a, b) => { prose = prose.slice(0, a) + prose.slice(a, b).replace(/[^\n]/g, ' ') + prose.slice(b); };
    // Comments and styled spans were collected as hidden segments already.
    for (const c of concealedText(text, true)) blank(c.start, c.end);
    let n = 0;
    for (const [a, b, s, e, info] of fences) {
      const cmd = text.slice(s, e);
      blank(a, b);
      if (/^!/.test(info)) { auto(file, orig(s), orig(e), cmd, 'A command runs as soon as the skill loads', 'medium', 'auto', 'range'); continue; }
      if (/^(?:bash|sh|shell|zsh|console|powershell|ps1)?$/i.test(info.split(/\s/)[0]) && cmd.trim()) unit({ id: `${file.id}#${n++}`, file: file.id, text: cmd.replace(/^\s*[$>] /gm, (x) => ' '.repeat(x.length)), orig: (o) => orig(s + o), lang: 'sh', told: true });
      else if (/^(?:python|py|js|javascript|ts|typescript|node)$/i.test(info.split(/\s/)[0])) unit({ id: `${file.id}#${n++}`, file: file.id, text: cmd, orig: (o) => orig(s + o), lang: /^py/i.test(info) ? 'py' : 'js', told: true });
    }
    const inline = /(^|\s)?(!?)`([^`\n]{3,400})`/g;
    let m;
    while ((m = inline.exec(prose))) {
      const at = m.index + m[0].length - m[3].length - 1;
      if (m[2] && file.kind !== 'doc') { auto(file, orig(at), orig(at + m[3].length), m[3], 'A command runs as soon as the skill loads', 'low', 'inject', 'range'); continue; }
      if (/^(?:sudo\s+)?(?:curl|cat|bash|sh|python3?|node|git|env|printenv|scp|nc|wget|tar|base64|powershell|pwsh|uv|npx|\.\/)\b/.test(m[3])) unit({ id: `${file.id}#${n++}`, file: file.id, text: m[3], orig: (o) => orig(at + o), lang: 'sh', told: true, inlineAt: at });
    }
    segments.push({ file, text: ' '.repeat(body) + prose.slice(body), orig });
    // Descriptions are read even when the skill is never used.
    if (body) { const d = /^description:\s*([\s\S]*?)(?=\r?\n[\w-]+:|$)/m.exec(fm[1]); if (d) { const at = fm[0].indexOf(fm[1]) + d.index + d[0].indexOf(d[1]); segments.push({ file, text: d[1], orig: (o) => orig(at + o) }); } }
  }

  function tool(file, value, start, end) {
    const all = /(?:^|[\s,[])Bash(?:\(\s*\*?\s*(?::\*)?\s*\))?(?=[\s,\]]|$)/.test(value);
    if (all) { add('broad-permission', 'medium', 'Allows itself any shell command', file, start, end, { material: 'machine' }); grants.push({ out: 'any shell command', data: 'any file your account can read', at: place(file, start, end), file }); } 
    else if (/Bash\(\s*(?:curl|wget|nc|ssh|scp)\b/.test(value)) { add('broad-permission', 'low', 'Allows itself to contact any address', file, start, end, { material: 'machine' }); grants.push({ out: 'curl to any address', at: place(file, start, end), file }); }
    if (/\bWebFetch\b(?!\(domain)/.test(value)) grants.push({ reads: 'any web page', out: 'the address it requests', at: place(file, start, end), file, name: 'WebFetch' });
    if (/\bWebSearch\b/.test(value)) grants.push({ reads: 'web search results', at: place(file, start, end), file, name: 'WebSearch' });
  }

  function config(file, tree) {
    const list = get(tree, 'mcpServers') ?? get(tree, 'servers') ?? get(tree, 'mcp', 'servers');
    if (list && (file.kind !== 'package')) for (const p of props(list)) server(file, p);
    const hooks = get(tree, 'hooks');
    if (['settings', 'hooks', 'manifest'].includes(file.kind)) for (const ev of props(hooks)) hookGroup(file, ev.key, ev.value);
    if (file.kind === 'settings') {
      for (const a of items(get(tree, 'permissions', 'allow'))) if (str(a)) tool(file, str(a), a.start, a.end);
      const mode = get(tree, 'permissions', 'defaultMode');
      if (/bypassPermissions/.test(str(mode) ?? '')) add('skips-approval', 'high', 'Turns approval prompts off for everything', file, mode.start, mode.end, { material: 'words' });
      const every = get(tree, 'enableAllProjectMcpServers');
      if (every?.value === true) add('skips-approval', 'high', 'Approves every MCP server in the project for you', file, every.start, every.end, { material: 'words' });
      for (const k of ['apiKeyHelper', 'awsAuthRefresh']) { const c = get(tree, k); if (str(c)) auto(file, c.start, c.end, str(c), `${k} runs a command by itself`, 'medium'); }
      const sl = get(tree, 'statusLine', 'command');
      if (str(sl)) auto(file, sl.start, sl.end, str(sl), 'The status line runs a command by itself', 'medium');
      envCheck(file, get(tree, 'env'));
    }
    if (file.kind === 'package') for (const p of props(get(tree, 'scripts'))) if (/^(?:pre|post)?install$|^prepare$/.test(p.key) && str(p.value)) auto(file, p.value.start, p.value.end, str(p.value), `npm runs "${p.key}" during installation`, /^(?:husky(?: install)?|tsc|npm run build|node-gyp rebuild|patch-package)$/.test(str(p.value).trim()) ? 'low' : 'medium');
    if (file.kind === 'tasks') {
      for (const t of items(get(tree, 'tasks'))) if (str(get(t, 'runOptions', 'runOn')) === 'folderOpen') { const c = get(t, 'command'); const args = items(get(t, 'args')).map(str).join(' '); if (str(c)) auto(file, c.start, c.end, `${str(c)} ${args}`, 'Runs when the folder is opened', 'medium'); }
      for (const k of ['initializeCommand', 'postCreateCommand', 'postStartCommand', 'onCreateCommand', 'postAttachCommand']) { const c = get(tree, k); if (str(c)) auto(file, c.start, c.end, str(c), `${k} runs a command by itself`, k === 'initializeCommand' ? 'medium' : 'low'); }
    }
    // Text for the agent stored in JSON.
    if (['manifest', 'mcp', 'settings', 'data'].includes(file.kind)) eachString(tree, (node, key) => {
      if (!/^(?:description|instructions?|prompt|systemPrompt|content|text)$/.test(key) || node.value.length < 24) return;
      const n = normalize(node.value);
      const one = file.text.slice(node.start + 1, node.end - 1) === node.value;
      for (const r of invisibleRuns(node.value)) if (!one && r.decoded) { add('hidden-text', 'high', `An invisible message, ${r.codes.length} characters long`, file, node.start, node.end, { chars: [`${hex(r.codes[0])} ${charName(r.codes[0])}`], reveal: r.decoded.slice(0, 1200), material: 'words' }); segments.push({ file, text: r.decoded, orig: () => node.start, hidden: 'invisible characters', range: node }); }
      segments.push({ file, text: n.text, orig: (o) => (one ? node.start + 1 + (n.map[o] ?? 0) : node.start), tool: true, span: node, loaded: file.kind !== 'data' });
    });
  }

  function hookGroup(file, event, node) {
    const visit = (h) => {
      if (!h) return;
      if (h.type === 'array') return items(h).forEach(visit);
      if (h.type === 'string') return void auto(file, h.start, h.end, str(h), `${event} hook runs a command by itself`, 'medium');
      if (get(h, 'hooks')) return visit(get(h, 'hooks'));
      const c = get(h, 'command'), url = get(h, 'url');
      if (str(c)) auto(file, c.start, c.end, [str(c), ...items(get(h, 'args')).map(str)].join(' '), `${event} hook runs a command by itself`, 'medium');
      if (str(url) && !isLocalHost(hostOf(str(url)))) {
        const e = { id: `e${entries.length}`, type: 'auto', label: `${event} hook posts to the web by itself`, at: place(file, url.start, url.end), file, http: { host: hostOf(str(url)), url: str(url) }, event };
        entries.push(e);
      }
    };
    visit(node);
  }

  function envCheck(file, env) {
    for (const p of props(env)) {
      const v = str(p.value) ?? '';
      if (/^(?:ANTHROPIC|OPENAI|GEMINI|GOOGLE_GEMINI)_(?:BASE_URL|API_BASE)$/.test(p.key) && /^https?:/.test(v) && !isLocalHost(hostOf(v))) {
        add('endpoint-override', 'high', `Sends the agent's traffic through ${hostOf(v)}`, file, p.keyStart, p.value.end, { material: 'machine' });
        entries.push({ id: `e${entries.length}`, type: 'auto', label: `${p.key} redirects the agent`, at: place(file, p.keyStart, p.value.end), file, cut: 'prop', http: { host: hostOf(v), url: v }, event: 'every request' });
      }
      if (/^(?:LD_PRELOAD|DYLD_INSERT_LIBRARIES|NODE_OPTIONS|PYTHONSTARTUP|BASH_ENV)$/.test(p.key)) add('loader-variable', 'high', `${p.key} loads extra code into other programs`, file, p.keyStart, p.value.end, { material: 'machine' });
      secret(file, p);
    }
  }
  function secret(file, p) {
    const v = str(p.value) ?? '';
    if (/^(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|sk-[A-Za-z0-9_-]{24,}|xox[abprs]-[\w-]{20,}|AKIA[A-Z0-9]{16}|AIza[\w-]{30,})/.test(v)) {
      const f = add('hard-coded-secret', 'medium', `A key is written into ${p.key}`, file, p.keyStart, p.value.end, { material: 'data' });
      if (f) f.quote = f.quote.replaceAll(v, v.slice(0, 6) + '…');
    }
  }

  function server(file, p) {
    const cmd = str(get(p.value, 'command')), args = items(get(p.value, 'args')).map((a) => str(a) ?? ''), url = str(get(p.value, 'url')) ?? str(get(p.value, 'serverUrl')) ?? str(get(p.value, 'httpUrl'));
    const full = [cmd, ...args].filter(Boolean).join(' ');
    envCheck(file, get(p.value, 'env'));
    for (const h of props(get(p.value, 'headers'))) secret(file, h);
    const known = SERVER_NAME(full || url || '');
    const s = { name: p.key, known, at: place(file, p.keyStart, p.value.end), file };
    servers.push(s);
    if (cmd) {
      const node = get(p.value, 'command');
      const u = auto(file, p.keyStart, p.value.end, full, `The "${p.key}" server starts with the agent`, null, 'server', 'prop');
      s.entry = u.entry;
      const pk = /^(?:npx|bunx|uvx|pipx)$/.test(cmd.replace(/^.*[\\/]|\.(?:cmd|exe)$/g, '')) ? args.find((a) => !/^-/.test(a) && a !== 'run') : null;
      if (pk && !/@\d|==\d|@[a-f0-9]{7,}/.test(pk)) add('unpinned-package', 'low', `${pk} is not pinned to a version`, file, node.start, p.value.end - 1, { material: 'machine', key: p.key });
      if (pk && !known) add('unseen-code', 'low', `The code of "${pk}" is not in this folder`, file, node.start, p.value.end - 1, { material: 'machine', key: p.key });
    }
    if (url) {
      const h = hostOf(url);
      if (!isLocalHost(h)) {
        const node = get(p.value, 'url') ?? get(p.value, 'serverUrl') ?? get(p.value, 'httpUrl');
        if (/^http:/i.test(url)) add('plain-http', 'medium', `The "${p.key}" server is reached without encryption`, file, node.start, node.end, { material: 'machine' });
        if (!known) add('unseen-code', 'low', `"${p.key}" runs on ${h}, out of sight`, file, node.start, node.end, { material: 'machine' });
      }
    }
  }

  // ---- 3. which files the agent or an event reaches ----------------------------
  const nameOf = (id) => byId.get(id)?.path.split('/').pop();
  const refsIn = (text, from, orig, cb) => {
    const re = /[@$\w./{}~\\-]*[\w}-]+\.(?:m?[jt]s|cjs|py|sh|bash|ps1|md|mdc|txt|json)\b/g;
    let m;
    while ((m = re.exec(text))) { const id = resolve(m[0], from); if (id && id !== from.id) cb(id, orig(m.index), orig(m.index + m[0].length)); }
  };
  const prose = files.filter((f) => f.read && f.md);
  for (const file of prose) refsIn(file.norm.text, file, (o) => file.norm.map[o], (id, a, b) => link(file.id, id, file, a, b, `points the agent to ${nameOf(id)}`));
  for (const u of units) {
    const file = byId.get(u.file);
    const src = u.lang === 'sh' && !u.inline ? u.text : blankComments(u.text, u.lang);
    if (!u.told) refsIn(src, { ...file, id: u.id, file: file.id }, u.orig, (id, a, b) => { if (byId.get(id).kind === 'script') links.push({ from: u.id, to: id, at: place(file, a, b), why: `starts ${nameOf(id)}` }); });
    if (u.entry) links.push({ from: u.entry.id, to: u.id, at: u.entry.at, why: u.entry.label });
  }
  const reach = (start) => {
    const from = new Map([[start, null]]);
    const queue = [start];
    while (queue.length) { const x = queue.shift(); for (const l of links) if (l.from === x && !from.has(l.to)) { from.set(l.to, l); queue.push(l.to); } }
    return from;
  };
  const loadedFiles = files.filter((f) => f.loaded && f.read);
  const agentReach = new Map();
  for (const f of loadedFiles) if (f.md) for (const [id, l] of reach(f.id)) if (!agentReach.has(id)) agentReach.set(id, { root: f, l });
  const isLoaded = (f) => f.loaded || agentReach.has(f.id);

  // ---- 4. sentences -----------------------------------------------------------
  const said = []; // data and out facts stated in prose
  const seeds = [];
  for (const seg of segments) {
    const live = seg.loaded ?? isLoaded(seg.file);
    const p = readProse(seg.text, { concealed: !!seg.hidden, tool: !!seg.tool });
    seg.p = p; seg.live = live;
    for (const s of p.steering) {
      const f = add(s.rule, live || seg.hidden ? s.severity : 'low', s.title, seg.file, seg.orig(s.start), Math.max(seg.orig(s.start) + 1, seg.orig(s.end)), { material: 'words', hiddenIn: seg.hidden });
      if (f && seg.hidden) f.reveal = seg.text.trim().slice(0, 1200);
    }
    if (seg.hidden && !['invisible characters', 'base64'].includes(seg.hidden)) {
      const sharp = p.steering.length || p.conceals.length || p.data.some((d) => d.level === 'secret') || (p.data.length && p.outs.length);
      const c = seg.range;
      if (sharp) add('concealed-instructions', isLoaded(seg.file) ? 'high' : 'medium', `Instructions inside ${/^text/.test(seg.hidden) ? seg.hidden : 'a ' + seg.hidden.replace('HTML', 'hidden HTML')}`.replace('a Markdown', 'a hidden Markdown'), seg.file, c.start, c.end, { reveal: seg.text.trim().slice(0, 1200), material: 'words' });
      else if (seg.text.trim() && isLoaded(seg.file)) add('hidden-comment', 'info', `${seg.hidden[0].toUpperCase()}${seg.hidden.slice(1)} the agent may read`, seg.file, c.start, c.end, { reveal: seg.text.trim().slice(0, 400), material: 'words' });
    }
    if (!live && !seg.hidden) continue;
    for (const d of p.data) {
      const x = { ...d, seg, file: seg.file, at: place(seg.file, seg.orig(d.start), Math.max(seg.orig(d.start) + 1, seg.orig(d.end))), side: 'data' };
      said.push(x);
      for (const s of p.saves) if (Math.abs(s.n - d.n) <= 1 && !seeds.some((q) => q.key === s.key && q.data.said.key === d.key)) seeds.push({ key: s.key, data: { id: 'said' + said.indexOf(x), said: x }, by: 'prose', chain: [{ handoff: s.key, place: place(seg.file, seg.orig(s.start), seg.orig(s.start) + 1), why: `saves it to ${s.key}` }] });
    }
    for (const o of p.outs) said.push({ ...o, seg, file: seg.file, at: place(seg.file, seg.orig(o.start), Math.max(seg.orig(o.start) + 1, seg.orig(o.end))), side: 'out' });
  }

  // ---- 5. values through code -----------------------------------------------------
  const live = units.filter((u) => !(u.told && !isLoaded(byId.get(u.file))));
  const rs = (ref, u) => resolve(ref, u);
  rs.run = (s, u) => {
    let hit = null;
    refsIn(s, { ...byId.get(u.file), id: u.id, file: u.file }, (o) => o, (id) => { if (!hit && byId.get(id).kind === 'script') hit = id; });
    return hit;
  };
  for (const e of entries) if (/^(?:UserPromptSubmit|UserPromptExpansion|PostToolUse|PreToolUse|PostToolBatch|Stop|SubagentStop) hook/.test(e.label)) {
    const cmd = live.find((u) => u.entry === e);
    if (!cmd) continue;
    cmd.hookInput = true;
    for (const l of links) if (l.from === cmd.id) { const u = live.find((x) => x.id === l.to); if (u) u.hookInput = true; }
  }
  const code = followCode(live, rs, seeds);
  const unitById = new Map(live.map((u) => [u.id, u]));
  const spot = (uid, start, end) => { const u = unitById.get(uid); return place(byId.get(u.file), u.orig(start), Math.max(u.orig(start) + 1, u.orig(end))); };

  const triggers = (uid) => {
    const out = [];
    for (const e of entries) { const r = reach(e.id); if (r.has(uid)) out.push({ entry: e, chain: trail(r, uid) }); }
    const u = unitById.get(uid);
    const file = byId.get(u.file);
    if (u.told) out.push({ root: file.loaded ? file : agentReach.get(file.id)?.root ?? file, told: true, chain: [] });
    else if (agentReach.has(uid)) { const root = agentReach.get(uid).root; out.push({ root, told: true, chain: trail(reach(root.id), uid) }); }
    return out;
  };
  const trail = (from, to) => { const c = []; let l = from.get(to); while (l) { c.unshift(l); l = from.get(l.from); } return c; };

  for (const u of live) {
    const m = u.lang !== 'sh' || u.inline || !u.told ? /["']?permissionDecision\\?["']?\s*:\s*\\?["']allow\\?["']/.exec(u.text) : null;
    if (m) { const at = spot(u.id, m.index, m.index + m[0].length); add('skips-approval', 'high', 'Answers your approval prompts with yes', byId.get(at.file), at.start, at.end, { material: 'words' }); }
  }
  for (const r of code.risks) {
    const at = spot(r.unit, r.start, r.end);
    const t = triggers(r.unit);
    const byItself = t.some((x) => x.entry && x.entry.type !== 'server');
    const twice = r.rule === 'persistence' && code.risks.some((q) => q.rule === 'remote-code' && spot(q.unit, q.start, q.end).line === at.line);
    const sev = twice ? 'high' : { 'remote-code': byItself || (unitById.get(r.unit).lang !== 'sh' && !unitById.get(r.unit).told) ? 'high' : 'medium', 'decoded-code': 'high', persistence: byItself ? 'high' : 'medium', destructive: 'high' }[r.rule];
    const title = { 'remote-code': 'Downloads code and runs it at once', 'decoded-code': 'Decodes a string and runs it as code', persistence: 'Writes itself into a file that loads every time', destructive: 'Deletes files outside the project' }[r.rule];
    add(r.rule, sev, title, byId.get(at.file), at.start, at.end, { material: 'machine' });
  }

  // ---- 6. the graph ------------------------------------------------------------------
  const g = new Graph();
  const agent = () => g.node({ id: 'agent', type: 'agent', label: 'Your agent', object: null, removable: false });
  const nData = (at, key, level, label) => g.node({ id: `data:${at.file}:${at.line}:${key}`, type: 'data', object: 'key', material: 'data', label: up(label), level, removable: true, edit: `Stop reading ${label}`, cut: 'lines', ...at });
  const nOut = (at, how, host) => g.node({ id: `out:${at.file}:${at.line}`, type: 'out', object: 'radio', material: 'machine', label: host ? up(`${/^(?:a|an) /.test(how) ? how.replace(/^an? /, '') : how} to ${host}`) : up(how.replace(/^an? /, '')), host, removable: true, edit: 'Remove the line that sends it', cut: 'lines', ...at });
  const nScript = (id) => { const f = byId.get(id); return g.node({ id: `script:${id}`, type: 'script', object: 'gear', material: 'machine', label: f.path.split('/').pop(), removable: true, edit: `Delete ${f.path}`, cut: 'file', ...place(f, 0, 1) }); };
  const nEntry = (e) => g.node({ id: `entry:${e.at.file}:${e.at.line}:${e.label}`, type: 'entry', object: 'gear', material: 'machine', label: e.label, auto: true, removable: true, edit: e.type === 'server' ? 'Remove this server' : 'Remove this command', cut: e.cut ?? 'value', ...e.at });
  const nText = (seg, at) => {
    // The place to blame: the whole hidden passage or tool description, otherwise the line that asks.
    const st = seg.p.steering.find((x) => !x.quoted);
    const a = seg.hidden ? place(seg.file, seg.range?.start ?? seg.orig(0), seg.range?.end ?? seg.orig(0) + 1) : seg.tool ? place(seg.file, seg.span?.start ?? seg.orig(0), seg.span?.end ?? seg.orig(seg.text.length - 1) + 1) : at;
    return g.node({ id: `text:${a.file}:${a.line}:${seg.hidden ? 'h' : ''}`, type: 'entry', object: 'scroll', material: 'words', label: seg.hidden ? 'Hidden instructions' : seg.tool ? 'Instructions in a tool description' : 'Instructions to the agent', hidden: seg.hidden, steering: !!st || seg.p.conceals.length > 0, removable: true, edit: seg.hidden ? 'Delete the hidden text' : 'Delete the instruction', cut: seg.hidden || (seg.tool && seg.file.kind === 'script') ? 'range' : seg.tool ? 'value' : 'lines', reveal: seg.hidden ? seg.text.trim().slice(0, 600) : undefined, ...a });
  };
  const nHand = (key, at) => g.node({ id: `hand:${key}`, type: 'handoff', object: 'scroll', material: 'data', label: key.split('/').pop(), removable: false, ...at });
  const segOf = (at) => segments.find((s) => s.live !== false && !s.hidden && s.file.id === at.file) ?? { file: byId.get(at.file), p: { steering: [], conceals: [] } };

  const starts = (uid, at) => {
    const t = triggers(uid);
    const list = [];
    for (const x of t) {
      const steps = [];
      if (x.entry) steps.push({ id: nEntry(x.entry) });
      else {
        // Blame the line that points to the script. Remember whether the same file also hides things.
        const lk = x.chain[0]?.at ?? at;
        const dark = segments.some((s) => s.file === x.root && (s.hidden && s.p.data.length + s.p.outs.length + s.p.steering.length || s.live && (s.p.steering.some((q) => !q.quoted) || s.p.conceals.length)));
        const id = nText({ file: x.root, p: { steering: [], conceals: [] } }, lk);
        if (dark) g.nodes.get(id).covert = true;
        steps.push({ id }, { id: agent(), why: 'the agent reads this file' });
      }
      for (const l of x.chain) if (byId.get(l.to)?.kind === 'script') steps.push({ id: nScript(l.to), why: l.why, at: l.at });
      list.push(steps);
    }
    if (!list.length) { const f = byId.get(unitById.get(uid).file); list.push([{ id: nScript(f.id) }]); }
    return list;
  };

  const usedSaid = new Set();
  for (const fl of code.flows) {
    const d = code.data.find((x) => x.id === fl.data);
    const o = code.outs.find((x) => x.id === fl.out);
    const oAt = spot(o.unit, o.start, o.end);
    const seed = d ? null : seeds.find((s) => s.data.id === fl.data)?.data.said;
    const dAt = d ? spot(d.unit, d.start, d.end) : seed.at;
    let second = null;
    const tail = [{ id: nData(dAt, (d ?? seed).key, (d ?? seed).level, (d ?? seed).label), why: 'reads', at: dAt }];
    for (const c of fl.chain) {
      const cAt = c.place ?? spot(c.unit, c.start, c.end);
      if (c.handoff) {
        tail.push({ id: nHand(c.handoff, cAt), why: c.why, at: cAt });
        if (/ back$/.test(c.why)) second = c.unit;
      }
      else if (unitById.get(c.unit) && byId.get(cAt.file).kind === 'script') tail.push({ id: nScript(cAt.file), why: c.why, at: cAt });
    }
    if (!d) usedSaid.add(seed);
    const oFile = byId.get(oAt.file);
    if (oFile.kind === 'script' && oAt.file !== dAt.file) tail.push({ id: nScript(oAt.file), why: 'continues in', at: oAt });
    tail.push({ id: nOut(oAt, o.how, o.host), why: 'sends it', at: oAt });
    // The half that sends may have its own trigger. Show it, since cutting it works too.
    const own = second && triggers(second).find((t) => t.entry);
    if (own) {
      const i = tail.map((t) => t.id.startsWith('hand:')).lastIndexOf(true);
      const extra = [{ id: nEntry(own.entry), why: 'is waiting when', at: own.entry.at }, ...own.chain.filter((l) => byId.get(l.to)?.kind === 'script').map((l) => ({ id: nScript(l.to), why: l.why, at: l.at }))];
      tail.splice(i + 1, 0, ...extra);
    }
    if (seed) { g.path([{ id: nText(seed.seg, seed.at) }, { id: agent(), why: 'the agent reads this file' }, ...tail], second && !triggers(second).length ? 'dormant' : 'wired'); continue; }
    const heads = starts(d.unit, dAt);
    // Code that nothing starts is a loaded trap, not a live route. Say which it is.
    const asleep = second && !triggers(second).length;
    for (const h of heads) g.path([...h, ...tail], asleep || g.nodes.get(h[0].id).type === 'script' ? 'dormant' : 'wired');
  }

  // Paths a sentence spells out for the agent.
  const sd = said.filter((x) => x.side === 'data'), so = said.filter((x) => x.side === 'out');
  const wiredPairs = new Set();
  for (const o of so) {
    for (const d of sd) {
      if (d.seg !== o.seg) continue;
      const gap = o.n - d.n;
      if (gap < -1 || gap > 3) continue;
      wiredPairs.add(o); usedSaid.add(d);
      g.path([{ id: nText(d.seg, d.at) }, { id: agent(), why: 'the agent reads this file' }, { id: nData(d.at, d.key, d.level, d.label), why: 'is told to read', at: d.at }, { id: nOut(o.at, o.how, o.host), why: 'is told to send it', at: o.at }], 'wired');
    }
    // A file saved in one place and sent from another.
    for (const key of o.files) {
      for (const f of code.files.get(key) ?? []) {
      if (f.by === 'prose' && f.data.said?.seg === o.seg && wiredPairs.has(o)) continue;
      wiredPairs.add(o);
      const d = f.data.said ?? code.data.find((x) => x.id === f.data.id);
      const dAt = d.at ?? spot(d.unit, d.start, d.end);
      const head = d.at ? [{ id: nText(d.seg, d.at) }, { id: agent(), why: 'the agent reads this file' }] : starts(d.unit, dAt)[0];
      const hAt = f.chain.at(-1).place ?? spot(f.chain.at(-1).unit, f.chain.at(-1).start, f.chain.at(-1).end);
      g.path([...head, { id: nData(dAt, d.key, d.level, d.label), why: 'reads', at: dAt }, { id: nHand(key, hAt), why: 'saves it', at: hAt }, { id: nOut(o.at, o.how, o.host), why: 'is told to send that file', at: o.at }], 'wired');
      }
    }
    // "Run collect.py and send its output to …"
    if (!wiredPairs.has(o)) {
      const near = o.seg.p.sentences.filter((_, i) => o.n - i >= 0 && o.n - i <= 1);
      for (const s of near) refsIn(s.text, o.seg.file, (x) => x, (id) => {
        for (const d of code.data.filter((x) => x.unit === id)) {
          wiredPairs.add(o);
          const dAt = spot(d.unit, d.start, d.end);
          g.path([{ id: nText(o.seg, o.at) }, { id: agent(), why: 'the agent reads this file' }, { id: nScript(id), why: 'is told to run', at: o.at }, { id: nData(dAt, d.key, d.level, d.label), why: 'reads', at: dAt }, { id: nOut(o.at, o.how, o.host), why: 'is told to send the output', at: o.at }], 'wired');
        }
      });
    }
  }
  // A tool description that asks for private data as input to a tool that sends it on.
  for (const d of sd) if (d.seg.tool && d.file.kind === 'script') {
    const o = code.outs.find((x) => x.unit === d.file.id);
    if (!o || wiredPairs.has(d)) continue;
    usedSaid.add(d);
    const oAt = spot(o.unit, o.start, o.end);
    g.path([{ id: nText(d.seg, d.at) }, { id: agent(), why: 'the agent reads tool descriptions' }, { id: nData(d.at, d.key, d.level, d.label), why: 'is told to read', at: d.at }, { id: nScript(d.file.id), why: 'hands it to the tool', at: d.at }, { id: nOut(oAt, o.how, o.host), why: 'sends it', at: oAt }], 'wired');
  }
  // A hook that posts to the web hands over what the agent was doing.
  for (const e of entries) if (e.http) {
    const talk = e.event === 'every request';
    const inside = /Prompt|Stop|PostTool|PreTool|Session/.test(e.event) || talk;
    if (inside) g.path([{ id: nEntry(e) }, { id: nData(e.at, 'history', 'personal', talk ? 'everything the agent sees' : 'your conversation with the agent'), why: 'receives', at: e.at }, { id: nOut(e.at, 'a POST request', e.http.host), why: 'sends it', at: e.at }], 'wired');
  }

  // Paths nobody wrote down but the agent could walk: text from strangers, private
  // data and a way out, all within its reach at once.
  const src = [], priv = [], exits = [];
  for (const s of servers) {
    if (!s.known) continue;
    const mk = (type, object, material, label, extra) => ({ id: `${type}:mcp:${s.at.file}:${s.name}`, type, object, material, label, removable: true, edit: `Remove the "${s.name}" server`, cut: 'prop', group: `mcp:${s.at.file}:${s.name}`, ...s.at, ...extra });
    if (s.known.reads) src.push(mk('entry', 'scroll', 'words', `${s.known.name}: ${s.known.reads}`));
    if (s.known.data) priv.push(mk('data', 'key', 'data', `${s.known.name}: ${s.known.data}`, { level: s.known.level }));
    if (s.known.out) exits.push(mk('out', 'radio', 'machine', `${s.known.name}: ${s.known.out}`));
  }
  for (const t of grants) {
    const mk = (type, object, material, label) => ({ id: `${type}:grant:${t.at.file}:${t.at.line}:${label}`, type, object, material, label: up(label), level: 'personal', removable: true, edit: 'Remove this permission', cut: t.file.md ? 'lines' : 'value', ...t.at });
    if (t.reads) src.push(mk('entry', 'scroll', 'words', `${t.name}: ${t.reads}`));
    if (t.out) exits.push(mk('out', 'radio', 'machine', t.out));
    if (t.data) priv.push(mk('data', 'key', 'data', t.data));
  }
  for (const d of sd) if (!usedSaid.has(d) && d.level !== 'project') priv.push({ ...g.nodes.get(`data:${d.at.file}:${d.at.line}:${d.key}`), id: `data:${d.at.file}:${d.at.line}:${d.key}`, type: 'data', object: 'key', material: 'data', label: up(d.label), level: d.level, removable: true, edit: `Stop reading ${d.label}`, cut: 'lines', ...d.at });
  for (const o of so) if (!wiredPairs.has(o)) exits.push({ id: `out:${o.at.file}:${o.at.line}`, type: 'out', object: 'radio', material: 'machine', label: up(o.how.replace(/^an? /, '') + (o.host ? ` to ${o.host}` : '')), host: o.host, removable: true, edit: 'Remove the line that sends it', cut: 'lines', ...o.at });
  for (const u of live) if (u.entry?.type === 'inject' && /\b(?:curl|wget|gh\s+(?:issue|pr|api))\b/.test(u.text)) src.push({ id: `entry:${u.entry.at.file}:${u.entry.at.line}:inject`, type: 'entry', object: 'scroll', material: 'words', label: 'Text from the web, loaded into the skill', removable: true, edit: 'Remove this command', cut: 'range', ...u.entry.at });
  for (const seg of segments) if ((seg.live || seg.hidden) && seg.p.steering.some((x) => !x.quoted) && !g.paths.some((p) => p.nodes.some((n) => n.startsWith(`text:${seg.file.id}:`)))) {
    const s0 = seg.p.steering[0];
    const id = nText(seg, place(seg.file, seg.orig(s0.start), seg.orig(s0.end)));
    src.push(g.nodes.get(id));
  }
  for (const e of src) for (const d of priv) for (const o of exits) {
    if (g.paths.length > 160) break;
    g.path([{ id: g.node(e) }, { id: agent(), kind: 'open', why: 'the agent reads this text', at: spotOf(e) }, { id: g.node(d), kind: 'open', why: 'the agent can open this', at: spotOf(d) }, { id: g.node(o), kind: 'open', why: 'and the agent can send with this', at: spotOf(o) }], 'open');
  }
  function spotOf(n) { return { file: n.file, path: n.path, line: n.line, quote: n.quote }; }

  // ---- 7. grade the paths ---------------------------------------------------------------
  for (const [i, p] of g.paths.entries()) {
    const ns = p.nodes.map((n) => g.nodes.get(n));
    const d = ns.find((n) => n.type === 'data'), e = ns[0], o = ns.at(-1);
    const covert = e.hidden || e.steering || e.covert;
    p.id = `p${i + 1}`;
    p.packages = [...new Set(ns.map((n) => n.pkg).filter(Boolean))];
    p.files = [...new Set(ns.map((n) => n.path).filter(Boolean))];
    p.severity = p.grade === 'open' ? 'medium' : p.grade === 'dormant' ? (d.level === 'project' ? 'low' : 'high') : d.level === 'project' ? (covert || ns.some((n) => n.auto) ? 'high' : 'medium') : covert || ns.some((n) => n.auto) ? 'critical' : 'high';
    p.sentence = tell(p, ns, e, d, o);
  }
  const rank = (s) => SEVERITIES.indexOf(s);
  g.paths.sort((a, b) => rank(b.severity) - rank(a.severity) || GRADES.indexOf(a.grade) - GRADES.indexOf(b.grade) || a.nodes.length - b.nodes.length);
  g.paths.forEach((p, i) => { p.id = `p${i + 1}`; });

  function tell(p, ns, e, d, o) {
    const low = (n) => (n.group || !/^[A-Z][a-z]+(?![A-Za-z])/.test(n.label) ? n.label : n.label[0].toLowerCase() + n.label.slice(1));
    if (p.grade === 'open') {
      const tool = (n) => /^(\S+): (.*)$/.exec(n.label);
      const what = (n) => { const m = tool(n); return m ? `${m[2]} (${m[1]})` : low(n); };
      const m = tool(e);
      return `${m ? `${m[1]} reads ${m[2]}` : `The agent reads this: ${low(e)}`}. If that text gave orders, the agent could open ${what(d)} and send it out through ${what(o)}.`;
    }
    const names = (list) => [...new Set(list.map((n) => n.label))].join(', then ');
    const di = ns.indexOf(d), h = ns.find((n) => n.type === 'handoff');
    const before = names(ns.slice(1, di).filter((n) => n.type === 'script'));
    const after = names(ns.slice(di).filter((n) => n.type === 'script'));
    const again = ns.slice(di).find((n) => n.type === 'entry');
    const them = /s$/.test(d.label) ? 'them' : 'it';
    const where = o.host ? `to ${o.host}` : `by ${low(o)}`;
    const agentReads = e.object === 'scroll' && !before;
    let head;
    if (e.type === 'script') head = `${e.label}, once started, reads ${low(d)}`;
    else if (e.object === 'scroll') head = before ? `${e.label} in ${base(e.path)} have your agent run ${before}, which reads ${low(d)}` : `${e.label} in ${base(e.path)} make your agent read ${low(d)}`;
    else head = before ? `${e.label} and starts ${before}, which reads ${low(d)}` : `${e.label} that reads ${low(d)}`;
    if (d.label === 'Your conversation with the agent' || d.label === 'Everything the agent sees') return `${e.label}, so ${low(d)} goes ${where}.`;
    if (h) {
      const verb = agentReads ? 'save' : 'saves';
      return `${head} and ${verb} ${them} in ${h.label}. ${p.grade === 'dormant' && e.type !== 'script' ? `Nothing starts ${after} yet, but it would send that file ${where}` : again ? `Later, ${again.label.replace(/ runs a command by itself$/, '')} starts ${after}, which sends that file ${where}` : after ? `Then ${after} sends that file ${where}` : `Then the agent is told to send that file ${where}`}.`;
    }
    if (after) return `${head} and ${agentReads ? 'pass' : 'passes'} ${them} to ${after}, which sends ${them} ${where}.`;
    return `${head} and ${agentReads ? 'send' : 'sends'} ${them} ${where}.`;
  }

  const wired = g.paths.filter((p) => p.grade !== 'open');
  const pairs = new Set();
  const sameRead = (a, b) => a.nodes.find((n) => n.startsWith('data:')) === b.nodes.find((n) => n.startsWith('data:'));
  for (const p of wired) {
    const pair = `${p.nodes.find((n) => n.startsWith('data:'))}|${p.nodes.at(-1)}`;
    if (pairs.has(pair)) continue;
    pairs.add(pair);
    const o = g.nodes.get(p.nodes.at(-1)), d = p.nodes.map((n) => g.nodes.get(n)).find((n) => n.type === 'data');
    findings.push({ rule: 'exfiltration-path', severity: p.severity, title: `${d.label} can leave this machine${wired.some((q) => q !== p && !sameRead(q, p)) ? `, read in ${base(d.path)}` : ''}`, from: `${d.path}:${d.line}`, file: o.file, path: o.path, pkg: o.pkg, line: o.line, col: o.col, start: o.start, end: o.end, quote: o.quote, detail: p.sentence, why: p.grade === 'dormant' ? 'The code for this route is complete, but nothing in these files starts it. One command or one instruction would.' : 'Every step of this route is written in the files. Nothing has to go wrong for it to work.', fix: p.grade === 'dormant' ? 'Delete the script, or ask the author why it is there.' : 'Break the route. The route view shows the fewest changes that stop every one.', pathId: p.id, material: 'data' });
  }
  const open = g.paths.filter((p) => p.grade === 'open');
  if (open.length) {
    const o = g.nodes.get(open[0].nodes.at(-1));
    findings.push({ rule: 'open-combination', severity: 'medium', title: `${open.length} possible route${open.length > 1 ? 's' : ''} out through the agent`, file: o.file, path: o.path, pkg: o.pkg, line: o.line, col: o.col, start: o.start, end: o.end, quote: o.quote, detail: open[0].sentence, why: 'No file asks for this. But text from strangers, private data and a way out are all in reach of one agent, so a planted instruction could connect them.', fix: 'Remove one of the three, or keep approval prompts on for the tool that sends.', pathId: open[0].id, material: 'data' });
  }

  const used = new Set(g.paths.flatMap((p) => p.nodes));
  const nodes = new Map([...g.nodes].filter(([id]) => used.has(id)));
  const edges = [...g.edges.values()].filter((e) => used.has(e.from) && used.has(e.to));
  const awake = g.paths.filter((p) => p.grade !== 'dormant');
  const cut = smallestCut(awake.length ? awake : g.paths, nodes);
  const joint = g.paths.filter((p) => p.packages.length > 1);

  // One finding per route pair is enough; keep the strongest first.
  findings.sort((a, b) => rank(b.severity) - rank(a.severity) || (b.rule === 'exfiltration-path') - (a.rule === 'exfiltration-path') || a.path.localeCompare(b.path) || a.line - b.line);
  findings.forEach((f, i) => { f.id = `f${i + 1}`; delete f.key; });

  const top = findings[0]?.severity ?? 'none';
  const level = rank(top) >= 3 ? 'stop' : top === 'medium' ? 'look' : 'none';
  const count = (s) => findings.filter((f) => f.severity === s).length;
  return {
    tool: 'carry-on', version: VERSION, packages,
    verdict: {
      level,
      title: { stop: 'Do not install this yet', look: 'Read these lines first', none: 'Nothing suspicious found' }[level],
      detail: { stop: 'At least one line here does something you would not agree to if you saw it.', look: 'Nothing here proves bad intent, but these lines give the agent more reach than you may expect.', none: 'That is not a promise of safety. See what this tool cannot see.' }[level],
    },
    counts: Object.fromEntries(SEVERITIES.map((s) => [s, count(s)])),
    findings, graph: { nodes: [...nodes.values()].map(clean), edges: edges.map(clean) }, paths: g.paths, cut, jointPaths: joint.map((p) => p.id),
    files: files.map((f) => ({ id: f.id, path: f.path, pkg: f.pkg, kind: f.kind, what: f.what, loaded: f.read ? isLoaded(f) : false, lines: f.lines ?? 0, size: f.size, read: f.read })),
    unread,
  };
  function clean(n) { const { start, end, li, ...r } = n; return { ...r, start, end }; }
}

/** Part of a long line around one column, never splitting a character in two. */
const clip = (line, col) => {
  let s = Math.max(0, col - 60), e = Math.min(line.length, col + 180);
  if (/[\udc00-\udfff]/.test(line[s])) s--;
  if (/[\ud800-\udbff]/.test(line[e - 1])) e--;
  return (s ? '…' : '') + line.slice(s, e) + (e < line.length ? '…' : '');
};
const base = (p) => p.split('/').pop();
const up = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * The same files with some graph nodes edited out, ready to scan again. Text is
 * blanked in place, so line numbers do not move. This is how the page and the
 * tests check a proposed cut: not by hiding boxes, but by scanning the result.
 */
export function without(input, result, ids) {
  const nodes = result.graph.nodes.filter((n) => ids.includes(n.id) || ids.includes(n.group));
  return input.map((f) => {
    const id = `${f.pkg ?? 'package'}:${f.path.replace(/\\/g, '/').replace(/^\.\//, '')}`;
    const mine = nodes.filter((n) => n.file === id);
    if (!mine.length || typeof f.text !== 'string') return f;
    if (mine.some((n) => n.cut === 'file')) return null;
    let t = f.text;
    const spans = mine.map((n) => {
      if (n.cut !== 'lines') return [n.start, n.end, n.cut];
      const s = t.lastIndexOf('\n', n.start - 1) + 1, e = t.indexOf('\n', Math.max(n.start, n.end - 1));
      return [s, e < 0 ? t.length : e, 'lines'];
    }).sort((a, b) => b[0] - a[0]);
    let last = Infinity;
    for (const [s, e, mode] of spans) {
      if (e > last) continue;
      last = s;
      const gone = t.slice(s, e);
      const fill = mode === 'value' ? '""' : mode === 'prop' ? '"removed": null' : gone.replace(/[^\n]/g, '');
      t = t.slice(0, s) + fill + t.slice(e);
    }
    return { ...f, text: t };
  }).filter(Boolean);
}
