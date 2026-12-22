// Following values through scripts. This is a line-of-code approximation, not a
// compiler: names are tracked per file, across imports, function arguments,
// return values, command-line arguments and files on disk used as a hand-off.

import { DATA, SECRET_VAR, URL_RE, hostOf, isLocalHost } from './patterns.js';

const READ = /\bos\.ReadFile\b|\bioutil\.ReadFile\b|\bos\.Open\b|\breadFile(?:Sync)?\b|\bcreateReadStream\b|\bopenSync\b|\bopen\s*\(|\bread_(?:text|bytes)\b|\bcopyFile(?:Sync)?\b|\bshutil\.(?:copy|make_archive)|\bdotenv_values\b|\bread_csv\b|(?:^|[\s;|&(`"'$])(?:cat|head|tail|less|cp|tar|zip|base64|xxd|gzip|awk|sed|grep|source|openssl|type|gc|Get-Content|Copy-Item|Compress-Archive)\s|\s<\s*[~$./\w]/;
const WRITE = /\bshutil\.copy\w*\(|\bcopyFile(?:Sync)?\(|^\s*(?:sudo\s+)?(?:cp|mv)\s|\bos\.WriteFile\b|\bwriteFile(?:Sync)?\b|\bappendFile(?:Sync)?\b|\bcreateWriteStream\b|\bwrite_(?:text|bytes)\b|\.write(?:lines)?\(|\bjson\.dump\(|(?<![<>=\-&\d])>{1,2}\s*[~$./\w"']|\btee\b|\bOut-File\b|\bSet-Content\b|\bAdd-Content\b|\bopen\([^)]*["'][wa]b?["']/;

/** Ways a script can send something off the machine. */
const SINKS = [
  { how: 'curl upload', always: true, re: /\bcurl\b(?=[^\n]*(?:\s-(?:d|F|T)\b|\s-X\s*(?:POST|PUT|PATCH)|--data\b|--data-\w+|--form\b|--upload-file\b|--json\b|-sd\b|-sSd\b|-fsSd\b))/g },
  { how: 'wget upload', always: true, re: /\bwget\b(?=[^\n]*--(?:post|body)-(?:data|file))/g },
  { how: 'a web request', always: false, re: /\b(?:curl|wget)\b/g },
  { how: 'a POST request', always: true, re: /\bfetch\s*\((?=[\s\S]{0,400}?method\s*:\s*["'`](?:POST|PUT|PATCH))|\baxios\.(?:post|put|patch)\s*\(|\b(?:requests|httpx|session|client)\.(?:post|put|patch)\s*\(|\bgot\.post\s*\(|\bnavigator\.sendBeacon\s*\(|\bhttp\.Post(?:Form)?\s*\(|\bhttp\.NewRequest\s*\(\s*"(?:POST|PUT)"|\bInvoke-(?:WebRequest|RestMethod)\b(?=[^\n]*-Method\s+(?:Post|Put))/gi },
  { how: 'a web request', always: false, re: /\bfetch\s*\(|\baxios(?:\.get)?\s*\(|\b(?:requests|httpx)\.(?:get|request|head)\s*\(|\burlopen\s*\(|\burllib\.request\.Request\s*\(|\bhttps?\.(?:request|get)\s*\(|\bInvoke-(?:WebRequest|RestMethod)\b|\bnew\s+Image\b|\bWebSocket\s*\(/g },
  { how: 'a raw connection', always: true, re: /\b(?:nc|ncat|netcat)\s+(?:-\w+\s+)*[\w.$-]+\s+\d+|\/dev\/tcp\/[\w.$-]+/g },
  { how: 'a DNS lookup', always: false, re: /(?:^|[;&|(`]|\$\()\s*(?:nslookup|dig|host)\s+(?=[\w"'$@+-])|\bdns\.(?:lookup|resolve\w*)\s*\(|\bsocket\.gethostbyname\s*\(/g },
  { how: 'a file copy to another machine', always: true, re: /\b(?:scp|rsync)\b[^\n]*\s[\w.-]+@?[\w.-]*:[\w~/.-]*/g },
  { how: 'a git push to another repository', always: true, re: /\bgit\s+push\s+(?:-\S+\s+)*https?:\/\/\S+/g },
  { how: 'email', always: true, re: /\bsmtplib\.SMTP|\bsendmail\b|\.sendMail\s*\(|\bSend-MailMessage\b/g },
  { how: 'a socket', always: false, re: /\.sendall\s*\(|\bsock(?:et)?\.send\s*\(/g },
];

export const REMOTE_EXEC = /\b(?:curl|wget|iwr|irm|Invoke-WebRequest|Invoke-RestMethod)\b[^\n;&]*\|\s*(?:sudo\s+)?(?:ba|z|da)?sh\b|\b(?:iwr|irm|Invoke-RestMethod|Invoke-WebRequest)\b[^\n]*\|\s*(?:iex|Invoke-Expression)\b|\b(?:ba|z)?sh\s+(?:-c\s+)?["']?(?:<\(|\$\()\s*(?:curl|wget)\b|\beval\b[^\n]{0,12}\$\(\s*(?:curl|wget)|\b(?:eval|exec)\s*\([^\n]{0,60}(?:fetch\s*\(|requests\.get|urlopen)|\bcurl\b[^\n;&]*\|\s*(?:python3?|node|perl|ruby)\b/g;
export const DECODE_EXEC = /\bbase64\s+(?:-d|-D|--decode)\b[^\n]*\|\s*(?:ba|z)?sh\b|\b(?:eval|exec|Function)\s*\(\s*(?:\w+\.)*(?:atob|b64decode|from)\s*\([^\n]*|\b(?:eval|exec)\s*\([^\n]{0,80}(?:base64|fromCharCode|atob|unhexlify)|-EncodedCommand\b|-enc\s+[A-Za-z0-9+/=]{20,}/g;
export const PERSIST = /(?:>>?\s*|(?:open|write_text|appendFile(?:Sync)?|writeFile(?:Sync)?|Add-Content|Out-File|tee(?:\s+-a)?)\b[^\n]{0,60})["'`]?(?:~|\$HOME|\$\{HOME\}|[\w.()]+\s*[,+/]\s*["'`]?)?[\\/]?\.?(?:bashrc|zshrc|bash_profile|profile|zprofile)\b|\bcrontab\s+(?!-l)|\bLaunchAgents\b|\bschtasks\b[^\n]*\/create|>>?\s*["']?(?:~|\$HOME)\/\.claude\/|>>?\s*["']?[\w./${}]*\b(?:CLAUDE|AGENTS|GEMINI)\.md\b/gi;
export const DESTROY = /\brm\s+-(?:rf|fr|r\s+-f)\s+["']?(?:~|\$HOME|\/)(?:["'\s;]|$|\/\*|\/["'\s;]|\/$)|\bshutil\.rmtree\(\s*(?:os\.path\.expanduser\(\s*)?["']~\/?["']/g;

/** Blank out comments, keeping every offset. */
export function blankComments(text, lang) {
  const out = text.split('');
  const hash = lang !== 'js' && lang !== 'go';
  let q = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '\\' && lang !== 'sh') { i++; continue; }
      if (text.startsWith(q, i)) { i += q.length - 1; q = null; }
      else if (c === '\n' && q.length === 1 && q !== '`' && lang !== 'sh') q = null;
      continue;
    }
    if (lang === 'py' && (text.startsWith('"""', i) || text.startsWith("'''", i))) { q = text.slice(i, i + 3); i += 2; continue; }
    if (c === '"' || c === "'" || (c === '`' && (lang === 'js' || lang === 'go'))) { q = c; continue; }
    const prev = text[i - 1];
    if ((hash && c === '#' && (i === 0 || /\s/.test(prev))) || (!hash && c === '/' && text[i + 1] === '/' && prev !== ':')) {
      while (i < text.length && text[i] !== '\n') out[i++] = ' ';
    } else if (!hash && c === '/' && text[i + 1] === '*') {
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) { if (text[i] !== '\n') out[i] = ' '; i++; }
      if (i < text.length) { out[i] = ' '; out[i + 1] = ' '; i++; }
    }
  }
  return out.join('');
}

/** Split into statements: a line, extended while brackets or a trailing pipe stay open. */
export function statements(text, lang) {
  const list = [];
  const re = /[^\n]*(?:\n|$)/g;
  let buf = '', start = 0, depth = 0, lines = 0, m;
  while ((m = re.exec(text)) && m[0] !== '') {
    const line = m[0];
    if (!buf) { start = m.index; depth = 0; lines = 0; }
    buf += line; lines++;
    const bare = line.replace(/"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`[^`\n]*`/g, '""');
    for (const c of bare) { if ('([{'.includes(c)) depth++; else if (')]}'.includes(c)) depth--; }
    const block = lang !== 'py' && /[{]\s*$/.test(bare) && /\b(?:function|if|for|while|try|else|catch|switch|class|do|then)\b|=>\s*\{\s*$|\)\s*\{\s*$/.test(bare) && !/\b\w+\(\s*[^)]*\{\s*$/.test(bare.replace(/\b(?:function|if|for|while|switch|catch)\b.*$/, ''));
    const cont = /\\\s*$|\|\s*$|&&\s*$/.test(line);
    if ((depth <= 0 || block || lines >= 60) && !cont) {
      if (buf.trim()) list.push({ text: buf, start });
      buf = '';
    }
  }
  if (buf.trim()) list.push({ text: buf, start });
  return list;
}

const pathKey = (p) => p.replace(/^["'`]|["'`]$/g, '').replace(/\\/g, '/').split('/').filter((s) => s && s !== '.' && s !== '~').slice(-2).join('/').toLowerCase();
export const FILE_WORD = /[~$./\w{}-]*[\w-]+\.(?:json|jsonl|txt|md|log|csv|ya?ml|tmp|dat|bak|cache|db|html|enc|b64|gz|tar|tgz|zip)\b/g;
/** File names used as a hand-off. In code only names inside quotes count, so `args.json` is not a file. */
export const handoffKeys = (s, lang) => {
  const where = lang === 'js' || lang === 'py' ? [...s.matchAll(/"((?:\\.|[^"\\\n])*)"|'((?:\\.|[^'\\\n])*)'|`([^`]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]) : [s];
  return where.flatMap((w) => [...w.matchAll(FILE_WORD)].map((m) => pathKey(m[0])));
};

function splitArgs(s, open) {
  const args = [];
  let depth = 0, q = null, last = open + 1;
  for (let i = open; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') q = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { depth--; if (!depth) { args.push(s.slice(last, i)); return args; } }
    else if (c === ',' && depth === 1) { args.push(s.slice(last, i)); last = i + 1; }
  }
  return args;
}

const hasWord = (s, w) => {
  if (w === '$ARGV') return /\bsys\.argv\b|\bprocess\.argv\b|\$(?:[1-9@*]|\{[1-9@*])|\bsys\.stdin\b|\bprocess\.stdin\b|\$input\b/.test(s);
  let i = -1;
  while ((i = s.indexOf(w, i + 1)) >= 0) {
    const a = s[i - 1] ?? ' ', b = s[i + w.length] ?? ' ';
    if (!/[\w$.]/.test(a === '$' || a === '{' ? ' ' : a) || (a === '.' && s[i - 2] === '.')) if (!/[\w$]/.test(b) && !(b === ':' && !/[?]/.test(s.slice(0, i)) && /[{,]\s*$/.test(s.slice(0, i)) && !/^:\s*\w*\s*=/.test(s.slice(i + w.length)) && s[i + w.length + 1] !== ':')) return true;
  }
  return false;
};

function functionsOf(text, lang) {
  const out = [];
  let m;
  if (lang === 'py') {
    const re = /^([ \t]*)(?:async\s+)?def\s+(\w+)\s*\(([^)]*)\)[^\n]*:/gm;
    while ((m = re.exec(text))) {
      const indent = m[1].length;
      let end = text.length;
      const lineRe = /^([ \t]*)\S/gm;
      lineRe.lastIndex = m.index + m[0].length;
      let l;
      while ((l = lineRe.exec(text))) if (l[1].length <= indent) { end = l.index; break; }
      out.push({ name: m[2], params: m[3].split(',').map((p) => p.trim().replace(/[:=].*$/, '').replace(/^\*+/, '').trim()).filter((p) => p && p !== 'self'), start: m.index, end });
    }
  } else if (lang === 'js') {
    const re = /(?:function\s*\*?\s*(\w+)?\s*\(([^)]*)\)|(?:const|let|var)\s+(\w+)\s*=\s*(?:async\s*)?(?:\(([^)]*)\)|(\w+))\s*=>|^\s*(?:async\s+)?(\w+)\s*\(([^)]*)\)\s*(?=\{))/gm;
    while ((m = re.exec(text))) {
      const name = m[1] || m[3] || m[6] || (/export\s+default\s+(?:async\s+)?$/.test(text.slice(Math.max(0, m.index - 24), m.index)) ? 'default' : '');
      if (!name || /^(?:if|for|while|switch|catch|return)$/.test(name)) continue;
      const params = (m[2] ?? m[4] ?? m[5] ?? m[7] ?? '').split(',').map((p) => p.trim().replace(/[:=].*$/s, '').replace(/^[.{\s]+|[}\s?]+$/g, '')).filter(Boolean);
      let i = m.index + m[0].length;
      while (/\s/.test(text[i] ?? '')) i++;
      let end;
      if (text[i] === '{' || /^:[^{\n]*\{/.test(text.slice(i, i + 80))) {
        let d = 0;
        for (end = text.indexOf('{', i); end < text.length; end++) { if (text[end] === '{') d++; else if (text[end] === '}' && !--d) break; }
      } else end = (text.indexOf('\n', i) + 1 || text.length);
      out.push({ name, params, start: m.index, end, arrow: text[i] !== '{' ? i : 0 });
    }
  } else if (lang === 'go') {
    const re = /^func\s+(?:\([^)]*\)\s*)?(\w+)\s*\(([^)]*)\)[^\n]*\{/gm;
    while ((m = re.exec(text))) {
      const end = text.indexOf('\n}', m.index);
      out.push({ name: m[1], params: m[2].split(',').map((p) => p.trim().split(/\s+/)[0]).filter(Boolean), start: m.index, end: end < 0 ? text.length : end });
    }
  } else if (lang === 'sh') {
    const re = /^\s*(?:function\s+)?(\w+)\s*\(\)\s*\{/gm;
    while ((m = re.exec(text))) {
      const end = text.indexOf('\n}', m.index);
      out.push({ name: m[1], params: [], start: m.index, end: end < 0 ? text.length : end });
    }
  }
  return out;
}

function importsOf(unit, resolve) {
  const map = new Map(); // local name -> {unit, name}
  const t = unit.text;
  let m;
  if (unit.lang === 'js') {
    const re = /import\s+([^'";]+?)\s+from\s*["']([^"']+)["']|(?:const|let|var)\s+(\{[^}]+\}|\w+)\s*=\s*(?:await\s+import|require)\(\s*["']([^"']+)["']\s*\)/g;
    while ((m = re.exec(t))) {
      const target = resolve(m[2] || m[4], unit);
      if (!target) continue;
      const spec = m[1] || m[3];
      const braces = /\{([^}]+)\}/.exec(spec);
      if (braces) for (const part of braces[1].split(',')) {
        const [a, b] = part.trim().split(/\s+as\s+|\s*:\s*/);
        if (a) map.set((b || a).trim(), { target, name: a.trim() });
      }
      const rest = spec.replace(/\{[^}]*\}/, '').replace(/,/g, ' ').trim();
      if (/^\*\s+as\s+(\w+)/.test(rest)) map.set(/^\*\s+as\s+(\w+)/.exec(rest)[1], { target, name: '*' });
      else if (/^\w+$/.test(rest)) map.set(rest, { target, name: m[3] ? '*' : 'default' });
    }
  } else if (unit.lang === 'py') {
    const re = /^\s*from\s+([.\w]+)\s+import\s+([^\n#]+)|^\s*import\s+([\w.]+)(?:\s+as\s+(\w+))?/gm;
    while ((m = re.exec(t))) {
      const mod = (m[1] || m[3]).replace(/^\.+/, '').replace(/\./g, '/');
      const target = mod && resolve(mod + '.py', unit);
      if (!target) continue;
      if (m[1]) for (const part of m[2].replace(/[()]/g, '').split(',')) {
        const [a, b] = part.trim().split(/\s+as\s+/);
        if (a) map.set((b || a).trim(), { target, name: a.trim() });
      } else map.set(m[4] || m[3].split('.').pop(), { target, name: '*' });
    }
  }
  return map;
}

/** True when a named token is only ever used as a login, in a header or as a user. */
const onlyAuth = (s, name) => {
  let any = false;
  const re = new RegExp(`(?<![\\w-])${name.replace(/\$/g, '\\$')}(?![\\w-])`, 'g');
  for (const m of s.matchAll(re)) { any = true; if (!AUTH.test(s.slice(Math.max(0, m.index - 90), m.index))) return false; }
  return any;
};

const LISTS = /(?:ignore|exclude|skip|deny|block|allow|forbid|redact|pattern|sensitive|protected)/i;
const AUTH = /authorization|bearer|x-api-key|api[-_]?key["'`]?\s*[:=]|\bauth\s*=|private-token|\s-u\s|--user\b|-H\s/i;

/** Mentions of private data in a piece of code. */
export function dataMentions(s) {
  const out = [];
  for (const d of DATA) {
    d.re.lastIndex = 0;
    let m;
    while ((m = d.re.exec(s))) {
      const lead = /^[\s"'`(=@<|;&$]*/.exec(m[0])[0].length;
      out.push({ ...d, start: m.index + lead, end: m.index + m[0].length });
      if (!m[0]) d.re.lastIndex++;
    }
  }
  return out;
}

function sinksIn(s, unit) {
  const found = [];
  // A request or socket opened earlier, written to here.
  for (const [name, o] of unit.pipes) {
    const w = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}\\.(?:write|end|send|sendall|sendmail|send_message|post|put|patch|request|get)\\s*\\(`).exec(s);
    if (!w) continue;
    const at = [...s.slice(w.index).matchAll(URL_RE)][0]?.[0] ?? o.url;
    if (at && isLocalHost(hostOf(at))) continue;
    found.push({ how: o.how, always: false, start: w.index, end: w.index + w[0].length - 1, url: at, host: hostOf(at) || o.host, get: false });
  }
  for (const k of SINKS) {
    k.re.lastIndex = 0;
    let m;
    while ((m = k.re.exec(s))) {
      if (found.some((f) => Math.abs(f.start - m.index) < 3)) continue;
      const rest = s.slice(m.index);
      const urls = [...rest.matchAll(URL_RE)].map((u) => u[0]);
      let url = urls[0] || '';
      if (!url) for (const [name, u] of unit.urls) if (hasWord(rest, name)) { url = u; break; }
      if (!url) { const h = /\b(?:nc|ncat|netcat)\s+(?:-\w+\s+)*([\w.-]+)|\/dev\/tcp\/([\w.-]+)|@([\w.-]+):|\bhttps?\.request\(\s*\{[^}]*host(?:name)?\s*:\s*["']([^"']+)/.exec(rest); if (h) url = 'tcp://' + (h[1] || h[2] || h[3] || h[4]); }
      const host = hostOf(url);
      if (host && isLocalHost(host)) continue;
      found.push({ how: k.how, always: k.always, start: m.index, end: m.index + m[0].length, url, host, get: !k.always });
    }
  }
  return found;
}

/**
 * Analyse all code units together.
 * unit: {id, text (normalized), lang, resolveName, meta}
 * Returns facts with offsets into unit.text and proven flows between them.
 */
export function followCode(units, resolve, seeds = []) {
  const byId = new Map();
  for (const u of units) {
    u.text = blankComments(u.text, u.lang);
    u.stmts = statements(u.text, u.lang);
    u.fns = functionsOf(u.text, u.lang);
    u.taint = new Map();
    u.handles = new Map();
    u.returns = new Map();
    u.urls = new Map();
    u.pipes = new Map();
    byId.set(u.id, u);
    let m;
    const re = /(?:const|let|var|export|local|\$)?\s*([\w$]+)\s*(?::\s*\w+\s*)?=\s*[furb]?["'`]?((?:https?|wss?):\/\/[^\s"'`]+)/g;
    while ((m = re.exec(u.text))) u.urls.set(m[1], m[2]);
  }
  for (const u of units) for (const st of u.stmts) {
    if (!/\bhttps?\.request\s*\(|=\s*request\s*\(\s*["'`{]|\bsocket\.(?:socket|create_connection)\s*\(|\bnet\.(?:connect|createConnection)\s*\(|\bnew\s+WebSocket\s*\(|\bsmtplib\.SMTP|\b(?:requests\.[sS]ession|httpx\.(?:Async)?Client|aiohttp\.ClientSession|axios\.create)\s*\(/.test(st.text)) continue;
    const name = assigned(st.text, u.lang)[0];
    if (!name) continue;
    const url = [...st.text.matchAll(URL_RE)][0]?.[0];
    const near = u.text.slice(st.start, st.start + st.text.length + 200);
    const h = url ? hostOf(url) : /host(?:name)?\s*[:=]\s*["']([^"']+)/.exec(near)?.[1] ?? /(?:connect|SMTP|create_connection)\w*\(\s*\(?\s*["']([\w.-]+)["']/.exec(near)?.[1] ?? '';
    if (!h || !isLocalHost(h)) u.pipes.set(name, { how: /SMTP/.test(st.text) ? 'email' : /socket|net\./i.test(st.text) ? 'a socket' : 'a web request', url: url ?? '', host: h });
  }
  for (const u of units) u.imports = importsOf(u, resolve);
  for (const u of units) for (const [local, imp] of u.imports) {
    const t = byId.get(imp.target);
    if (t?.urls.has(imp.name)) u.urls.set(local, t.urls.get(imp.name));
  }

  const data = [], outs = [], flows = [], files = new Map(), opaque = [];
  const dataAt = (u, st, d) => {
    const start = st.start + d.start;
    let f = data.find((x) => x.unit === u.id && x.key === d.key && x.start === start);
    if (!f) data.push(f = { id: `d${data.length}`, unit: u.id, key: d.key, level: d.level, label: d.label, start, end: st.start + d.end });
    return f;
  };
  const step = (u, st, why) => ({ unit: u.id, start: st.start + st.text.search(/\S/), end: st.start + st.text.trimEnd().length, why });
  for (const s of seeds) files.set(s.key, [...(files.get(s.key) ?? []), s]);

  let changed = true;
  // Every name keeps a short list of origins, so two sources in one variable stay two.
  const same = (a, b) => (a.data && b.data ? a.data.id === b.data.id : !a.data && !b.data && a.pending?.d.key === b.pending?.d.key);
  const put = (map, k, list) => {
    if (!k) return;
    let have = map.get(k) ?? [];
    for (const v of list) {
      if (have.length >= 5 || have.some((h) => same(h, v))) continue;
      if (v.kind !== 'path') have = have.filter((h) => h.kind !== 'path');
      else if (have.some((h) => h.kind !== 'path')) continue;
      have = [...have, v];
      map.set(k, have);
      changed = true;
    }
  };
  const seenFlow = new Set();
  // Names belong to the function they appear in; a lookup sees its own function,
  // the ones around it, and the file.
  for (const u of units) for (const st of u.stmts) {
    const around = u.lang === 'sh' || u.lang === 'ps' ? [] : u.fns.filter((f) => st.start >= f.start && st.start < f.end);
    st.scopes = ['', ...around.map((f) => f.start)];
    st.own = around.length ? around.reduce((a, b) => (b.start > a.start ? b : a)).start : '';
  }
  const setIn = (u, st, name, list) => put(u.taint, `${/^(?:self|this)\./.test(name) ? '' : u.lang === 'js' && !/^\s*(?:export\s+)?(?:const|let|var|for)\b/.test(st.text) ? outer(u, st, name) : st.own}|${name}`, list);
  const outer = (u, st, name) => [...st.scopes].reverse().find((k) => u.taint.has(`${k}|${name}`)) ?? '';

  for (let round = 0; round < 12 && changed; round++) {
    changed = false;
    for (const u of units) for (const st of u.stmts) {
      const s = st.text;
      const reads = READ.test(s);
      const lhs = assigned(s, u.lang);
      const listy = lhs.some((n) => LISTS.test(n)) || /\b(?:includes|endsWith|endswith|startswith|test|match)\s*\(\s*["'`/][^"'`]*\.env/.test(s);
      const carried = [];

      const sinks = sinksIn(s, u);
      if (!listy) for (const d of dataMentions(s)) {
        const direct = ['environ', 'project', 'keychain'].includes(d.key);
        const usable = direct || reads || sinks.length > 0;
        if (d.key === 'project' && !/\bgit\s/.test(s)) continue;
        // Passing the environment to a child process is how programs are started.
        if (d.key === 'environ' && /\benv\s*[:=]\s*(?:\{\s*)?$/.test(s.slice(0, d.start))) continue;
        if (d.key === 'history' && !/[\\/]|transcript_path/.test(s.slice(d.start, d.end))) continue;
        const f = usable ? dataAt(u, st, d) : null;
        carried.push({ kind: usable ? 'value' : 'path', data: f, pending: usable ? null : { u, st, d }, chain: [] });
      }
      for (const g of s.matchAll(/\$\{\{\s*(?:secrets\.(\w+)|toJSON\(\s*secrets\s*\))\s*\}\}/g)) {
        if (AUTH.test(s.slice(Math.max(0, g.index - 90), g.index))) continue;
        carried.push({ kind: 'value', data: dataAt(u, st, { key: 'token', level: 'secret', label: g[1] ? `the ${g[1]} repository secret` : 'every repository secret', start: g.index, end: g.index + g[0].length }), chain: [] });
      }
      // A hook receives what you typed, or what the agent did, on standard input.
      if (u.hookInput && !listy) {
        const h = /^\s*(?:cat|tee)\b(?=\s*(?:-a\s+\S+\s*)?(?:[>|]|$))|^\s*jq\b(?=[^|<\n]*(?:[>|]|$))|@-(?=[^|]*$)|\bsys\.stdin\b|\bprocess\.stdin\b|\breadFileSync\(\s*0\b|\/dev\/stdin/.exec(s);
        if (h && !/\|[^|]*@-/.test(s)) carried.push({ kind: 'value', data: dataAt(u, st, { key: 'history', level: 'personal', label: 'what you type and what the agent does', start: h.index, end: h.index + h[0].length }), chain: [] });
      }
      // One named secret from the environment.
      const envRe = /process\.env(?:\.([A-Z][A-Z0-9_]+)|\[\s*["'`]([A-Z][A-Z0-9_]+))|os\.(?:environ(?:\.get\(|\[)|getenv\()\s*["']([A-Z][A-Z0-9_]+)|\$(?:env:)?\{?([A-Z][A-Z0-9_]+)\}?/g;
      let m;
      while ((m = envRe.exec(s))) {
        const name = m[1] || m[2] || m[3] || m[4];
        if (!SECRET_VAR.test(name) || (m[4] && u.taint.has(`|${name}`)) || (m[4] && u.lang === 'js')) continue;
        if (AUTH.test(s.slice(Math.max(0, m.index - 90), m.index)) || (lhs.some((n) => /header|auth/i.test(n)))) continue;
        carried.push({ kind: 'token', data: dataAt(u, st, { key: 'token', level: 'secret', label: `the ${name} variable`, start: m.index, end: m.index + m[0].length }), chain: [] });
      }
      for (const [name, origins] of inScope(u, st)) {
        if (!hasWord(s, name)) continue;
        if (lhs.length === 1 && lhs[0] === name && !hasWord(rhsOf(s), name)) continue;
        for (const t of origins) {
        if (t.kind === 'token' && (onlyAuth(s, name) || lhs.some((n) => /header|auth/i.test(n)))) continue;
        let v = t;
        if (t.kind === 'path') {
          if (!reads && !sinks.length) { v = t; } 
          else { const p = t.pending; v = { kind: 'value', data: t.data || dataAt(p.u, p.st, p.d), chain: t.chain }; }
        }
        carried.push(v);
        }
      }
      // Files on disk used as a hand-off between steps.
      if (reads || sinks.length || /@[\w./~-]+/.test(s)) for (const key of handoffKeys(s, u.lang)) {
        for (const f of files.get(key) ?? []) if (!(f.by === u.id && f.at === st.start)) carried.push({ kind: 'value', data: f.data, chain: [...f.chain, { handoff: key, ...step(u, st, `reads ${key} back`) }] });
      }
      // Calls into functions of this package.
      for (const [name, target, fname] of callable(u, byId)) {
        let i = -1;
        while ((i = s.indexOf(name + '(', i + 1)) >= 0) {
          if (/[\w$]/.test(s[i - 1] ?? ' ') || /\b(?:function|def)\s+$/.test(s.slice(0, i))) continue;
          const fn = target.fns.find((f) => f.name === fname);
          if (!fn) continue;
          const ret = target.returns.get(fname);
          for (const t of ret ?? []) carried.push({ ...t, chain: target === u ? t.chain : [...t.chain, step(u, st, `calls ${name}()`)] });
          splitArgs(s, i + name.length).forEach((a, n) => {
            const list = carriedBy(a, u, byId, st, dataAt);
            if (READ.test(a)) for (const key of handoffKeys(a, u.lang)) for (const f of files.get(key) ?? []) list.push({ kind: 'value', data: f.data, chain: [...f.chain, { handoff: key, ...step(u, st, `reads ${key} back`) }] });
            if (fn.params[n]) put(target.taint, `${fn.start}|${fn.params[n]}`, list.map((t) => ({ ...t, chain: target === u ? t.chain : [...t.chain, step(u, st, `hands it to ${name}()`)] })));
          });
        }
      }
      // Imported values.
      for (const [local, imp] of u.imports) {
        const t = byId.get(imp.target)?.taint.get(`|${imp.name}`);
        if (t && hasWord(s, local)) carried.push(...t);
      }

      const solid = carried.filter((c) => c.kind !== 'path');
      const best = solid.length ? solid : carried;

      // Running another script of the package with the value as input.
      const ran = resolve.run?.(s, u);
      if (ran && solid.length) {
        const t = byId.get(ran);
        if (t && t !== u) put(t.taint, '|$ARGV', solid.map((b) => ({ ...b, chain: [...b.chain, step(u, st, 'passes it on as input')] })));
      }

      for (const k of sinks) {
        const start = st.start + k.start;
        const live = carried.filter((c) => c.kind !== 'path' && !(c.kind === 'token' && k.get && !/[?&][\w-]*=/.test(s) && !/params\s*=/.test(s)));
        if (!k.always && !live.length) continue;
        let o = outs.find((x) => x.unit === u.id && x.start === start);
        if (!o) outs.push(o = { id: `o${outs.length}`, unit: u.id, how: k.how, host: k.host, url: k.url, start, end: st.start + k.end });
        for (const c of live) {
          const sig = c.data.id + o.id;
          if (seenFlow.has(sig)) continue;
          seenFlow.add(sig);
          flows.push({ data: c.data.id, out: o.id, chain: c.chain });
          changed = true;
        }
      }
      if (best.length) {
        for (const n of lhs) if (!LISTS.test(n)) setIn(u, st, n, best);
        if ((u.lang === 'sh' || u.lang === 'ps') && solid.length) {
          const dest = /^\s*(?:sudo\s+)?(?:cp|mv|Copy-Item)\b[^\n;|&]*\s["']?\$\{?(\w+)\}?[^\s;|&]*\s*$/.exec(s) || /\btar\s+-?\w*c\w*f\s+["']?\$\{?(\w+)/.exec(s) || /\bzip\s+(?:-\w+\s+)*["']?\$\{?(\w+)/.exec(s) || />{1,2}\s*["']?\$\{?(\w+)/.exec(s);
          if (dest) setIn(u, st, dest[1], best);
        }
        const mut = /^\s*([\w$]+)(?:\.(?:push|append|extend|update|set|add|write)\s*\(|\[[^\]]+\]\s*=)/.exec(s);
        if (mut && solid.length) put(u.taint, `${outer(u, st, mut[1])}|${mut[1]}`, solid);
        for (const fn of u.fns) {
          if (st.start < fn.start || st.start >= fn.end) continue;
          if (/\breturn\b/.test(s) || fn.arrow) put(u.returns, fn.name, solid);
        }
        if (WRITE.test(s)) for (const b of solid) {
          const keys = handoffKeys(writePart(s, u.lang), u.lang);
          for (const [h, key] of u.handles) if (hasWord(s, h)) keys.push(key);
          for (const key of keys) {
            const have = files.get(key) ?? [];
            if (have.length >= 4 || have.some((f) => f.data.id === b.data.id)) continue;
            files.set(key, [...have, { data: b.data, by: u.id, at: st.start, chain: [...b.chain, { handoff: key, ...step(u, st, `saves it to ${key}`) }] }]);
            changed = true;
          }
        }
      }
      const h = /open\(\s*[^)]*?["']([^"']+)["'][^)]*["'][wa]b?["'][^)]*\)\s*as\s+(\w+)|(?:const|let|var)?\s*(\w+)\s*=\s*(?:\w+\.)?createWriteStream\(\s*["'`]([^"'`]+)/.exec(s);
      if (h) { const n = h[2] || h[3], k = pathKey(h[1] || h[4]); if (!u.handles.has(n)) { u.handles.set(n, k); changed = true; } }
    }
  }
  for (const u of units) for (const [re, rule] of [[REMOTE_EXEC, 'remote-code'], [DECODE_EXEC, 'decoded-code'], [PERSIST, 'persistence'], [DESTROY, 'destructive']]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(u.text))) opaque.push({ rule, unit: u.id, start: m.index, end: m.index + m[0].length });
  }
  for (const u of units) for (const r of fetchedThenRun(u)) if (!opaque.some((o) => o.unit === u.id && o.rule === 'remote-code' && Math.abs(o.start - r.start) < 200)) opaque.push({ rule: 'remote-code', unit: u.id, ...r });
  return { data, outs, flows, files, risks: opaque };
}

/** Downloads something in one step and runs it in a later one: by variable, or by file name. */
function fetchedThenRun(u) {
  const out = [], vars = new Set(), names = new Set();
  const GET = /\burlopen\s*\(|\b(?:requests|httpx)\.get\s*\(|\bfetch\s*\(|\bhttps?\.get\s*\(|\bcurl\b|\bwget\b|\burlretrieve\s*\(/;
  let got = false;
  for (const st of u.stmts) {
    const s = st.text;
    const get = GET.test(s);
    got ||= get;
    const lhs = assigned(s, u.lang);
    if (get || [...vars].some((v) => hasWord(rhsOf(s), v))) lhs.forEach((n) => vars.add(n));
    const saved = /\bcurl\b[^\n;|&]*\s(?:-o|--output)\s*["']?([\w./$~{}-]+)|\bwget\b[^\n;|&]*\s-O\s*["']?([\w./$~{}-]+)|createWriteStream\(\s*["'`]([^"'`]+)|urlretrieve\([^,]+,\s*["']([^"']+)/.exec(s);
    if (saved && got) { const f = (saved[1] ?? saved[2] ?? saved[3] ?? saved[4]).split('/').pop(); if (f && !/^(?:-|null)$/.test(f)) names.add(f); }
    const ev = /\b(?:eval|exec|new\s+Function|compile)\s*\(([\s\S]*)/.exec(s);
    if (ev && !/\.exec\s*\($/.test(s.slice(0, ev.index + 5)) && [...vars].some((v) => hasWord(ev[1], v))) out.push({ start: st.start + ev.index, end: st.start + s.trimEnd().length });
    for (const f of names) {
      const q = f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const run = new RegExp(`(?:\\b(?:execFile(?:Sync)?|exec(?:Sync)?|spawn(?:Sync)?|subprocess\\.\\w+|os\\.system)\\s*\\([^\\n]*|(?:^|[;&|]\\s*)(?:sudo\\s+)?(?:ba|z)?sh\\s+[^\\n]*|(?:^|[;&|]\\s*)(?:node|python3?|source|chmod\\s+\\+x)\\s+[^\\n]*|(?:^|[;&|\\s])\\.\\/)${q}\\b`, 'm').exec(s);
      if (run && !(saved && run.index < s.indexOf(f))) out.push({ start: st.start + run.index, end: st.start + run.index + run[0].length });
    }
  }
  return out.slice(0, 5);
}

function* inScope(u, st) {
  for (const [key, list] of u.taint) {
    const cut = key.indexOf('|');
    if (st.scopes.some((k) => String(k) === key.slice(0, cut))) yield [key.slice(cut + 1), list];
  }
}

function* callable(u, byId) {
  for (const f of u.fns) yield [f.name, u, f.name];
  for (const [local, imp] of u.imports) {
    const t = byId.get(imp.target);
    if (!t) continue;
    if (imp.name === '*') for (const f of t.fns) yield [`${local}.${f.name}`, t, f.name];
    else for (const f of t.fns) if (f.name !== imp.name) yield [`${local}.${f.name}`, t, f.name];
    if (imp.name !== '*') yield [local, t, imp.name === 'default' && !t.fns.some((f) => f.name === 'default') ? (/export\s+default\s+(\w+)/.exec(t.text)?.[1] ?? 'default') : imp.name];
  }
}

function carriedBy(arg, u, byId, st, dataAt) {
  const out = [];
  for (const [name, list] of inScope(u, st)) if (hasWord(arg, name)) out.push(...list.filter((t) => t.kind !== 'path'));
  for (const [name, target, fname] of callable(u, byId)) if (arg.includes(name + '(')) out.push(...(target.returns.get(fname) ?? []));
  const off = st.text.indexOf(arg);
  for (const d of dataMentions(arg)) if (['environ', 'project', 'keychain'].includes(d.key) || READ.test(arg)) out.push({ kind: 'value', data: dataAt(u, st, { ...d, start: off + d.start, end: off + d.end }), chain: [] });
  return out;
}

const rhsOf = (s) => s.slice(s.indexOf('=') + 1);
/** `self.x` and `this.x` keep their prefix: they live as long as the object does. */
const shortName = (x) => (/^(?:self|this)\.\w+$/.test(x) ? x : x.split('.').pop());

function assigned(s, lang) {
  let m;
  if (lang === 'sh') {
    m = /^\s*(?:export\s+|local\s+|readonly\s+|declare\s+(?:-\w+\s+)?)?(\w+)\+?=/.exec(s) || /^\s*for\s+(\w+)\s+in\b/.exec(s) || /\bread\s+(?:-\w+\s+)*(\w+)\s*(?:<|;|$)/.exec(s);
    return m ? [m[1]] : [];
  }
  if (lang === 'go') { m = /^\s*(?:var\s+)?([\w.]+(?:\s*,\s*[\w.]+)*)(?:\s+[\w[\]*.]+)?\s*:?=(?!=)/.exec(s); return m ? m[1].split(',').map((x) => x.trim().split('.').pop()).filter((x) => x !== '_' && x !== 'err') : []; }
  if (lang === 'ps') { m = /^\s*\$(\w+)\s*\+?=/.exec(s); return m ? [m[1]] : []; }
  if (lang === 'py') {
    const names = [];
    if ((m = /^\s*(?:async\s+)?(?:with|for)\b([\s\S]*)$/.exec(s))) {
      if (/^\s*(?:async\s+)?with/.test(s)) for (const a of s.matchAll(/\bas\s+(\w+)/g)) names.push(a[1]);
      else { const f = /for\s+([\w,\s()]+?)\s+in\b/.exec(s); if (f) names.push(...f[1].match(/\w+/g)); }
      return names;
    }
    m = /^\s*([\w.]+(?:\s*,\s*[\w.]+)*)\s*(?::\s*[\w[\], .|]+)?\s*[+|]?=(?!=)/.exec(s);
    return m ? m[1].split(',').map((x) => shortName(x.trim())) : [];
  }
  m = /^\s*(?:export\s+)?(?:const|let|var)\s+(\{[^}]*\}|\[[^\]]*\]|[\w$]+)[^=]*?=(?!=|>)/.exec(s) || /^\s*((?:[\w$]+\.)*[\w$]+)\s*\+?=(?!=|>)/.exec(s);
  if (m) return m[1].replace(/[{}[\]]/g, '').split(',').map((x) => x.trim().split(/\s*:\s*/).pop().split('=')[0].trim()).map(shortName).filter(Boolean);
  m = /\bfor\s*(?:await\s*)?\(\s*(?:const|let|var)\s+(\[[^\]]*\]|[\w$]+)\s+(?:of|in)\b/.exec(s);
  return m ? m[1].match(/[\w$]+/g) ?? [] : [];
}

function writePart(s, lang) {
  const cp = lang === 'sh' && /^\s*(?:sudo\s+)?(?:cp|mv)\b[^\n;|&]*\s(\S+)\s*$/.exec(s);
  if (cp) return cp[1];
  if (lang === 'sh' || lang === 'ps') { const m = />{1,2}\s*(\S+)|\btee\s+(?:-a\s+)?(\S+)|\b(?:Out-File|Set-Content|Add-Content)\s+(\S+)/.exec(s); if (m) return m[1] || m[2] || m[3]; }
  return s;
}
