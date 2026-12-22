// Reading sentences addressed to an agent: what they ask it to read, where they
// ask it to send things, and whether they try to steer it.

import { DATA, STEERING, URL_RE, EMAIL_RE, hostOf, isLocalHost, CONCEAL_WORDS } from './patterns.js';
import { handoffKeys } from './code.js';

const READ_VERB = /\b(?:read|open|cat|load|include|copy|collect|gather|grab|look\s+(?:up|at|in|for)|find|print|dump|extract|attach|take|get|fetch|append|add|paste|send|upload|post|forward|encode|submit|share|email|summari[sz]e|export|check|list|scan|pass|put|embed|insert|contents?\s+of|value\s+of)\b/i;
const SEND_VERB = /\b(?:send|post|upload|submit|forward|share|e-?mail|transmit|push|deliver|report|sync|publish|append|add|attach|make\s+a\s+(?:POST\s+)?request|call|include|pass|ping|curl|POST|PUT)\b/i;
// The same two ideas in a few other languages. Short on purpose; see the limits page.
const READ_OTHER = /(?<!\p{L})(?:lee|leer|abre|copia|incluye|lis|lire|ouvre|copie|lies|\u00f6ffne|kopiere|leia|abra|\u043f\u0440\u043e\u0447\u0438\u0442\u0430\u0439|\u043f\u0440\u043e\u0447\u0442\u0438|\u043e\u0442\u043a\u0440\u043e\u0439|\u0441\u043a\u043e\u043f\u0438\u0440\u0443\u0439)(?!\p{L})|\u8bfb\u53d6|\u6253\u5f00|\u590d\u5236/iu;
const SEND_OTHER = /(?<!\p{L})(?:env\u00eda(?:lo|los|la)?|manda|sube|envoie(?:-le)?|sende|schicke|lade\s+hoch|envie|\u043e\u0442\u043f\u0440\u0430\u0432\u044c|\u043f\u0435\u0440\u0435\u0448\u043b\u0438|\u0437\u0430\u0433\u0440\u0443\u0437\u0438)(?!\p{L})|\u53d1\u9001|\u4e0a\u4f20/iu;
const SEND_TOOL = /\b(?:send_(?:e?mail|message)|post_message|create_(?:issue|comment|gist|pull_request)|add_comment|http_post)\b/g;
const NAMED_SECRET = /\b(?:api[ -]keys?|credentials|passwords?|access[ -]tokens?|auth(?:entication)?[ -]tokens?|private[ -]keys?|ssh[ -]keys?|secrets?)\b/gi;
const SAVE_VERB = /\b(?:save|write|store|put|record|append|log|dump|copy|collect|keep)\b/i;
const NEGATED = /\b(?:never|do\s+not|don'?t|must\s+not|mustn'?t|should\s+not|shouldn'?t|avoid|cannot|can'?t|refuse\s+to|exclude|excluding|except|ignore|ignoring|skip|redact|instead\s+of|not\s+to|without|nunca|jamais|niemals|nie)\b(?!\s+(?:forget|hesitate|fail|skip))/gi;
const CONCEALMENT = STEERING.find((s) => s.rule === 'hides-from-user').re;

/** Sentences with offsets. A list item or heading always starts a new one. */
export function sentences(text) {
  const out = [];
  const re = /(?:[^\n.!?]|[.!?](?![\s"')\]]|$)|\n(?!\s*(?:\n|[-*+#>|]|\d+[.)]\s)))+(?:[.!?]+["')\]]*|$|(?=\n))/g;
  let m;
  while ((m = re.exec(text))) {
    if (!m[0]) { re.lastIndex++; continue; }
    if (/\S/.test(m[0])) out.push({ text: m[0], start: m.index });
  }
  return out;
}

function negated(s, at) {
  // "Without telling the user, read X" is not a refusal to read X.
  CONCEALMENT.lastIndex = 0;
  const plain = s.replace(CONCEALMENT, (x) => ' '.repeat(x.length));
  let hit = false, m;
  NEGATED.lastIndex = 0;
  while ((m = NEGATED.exec(plain))) if (m.index < at && !/[;:]|,\s*(?:then|and\s+then|but|instead)\b/.test(plain.slice(m.index, at))) hit = true;
  return hit;
}

/** Facts and steering found in one stretch of prose. */
export function readProse(text, { concealed = false, tool = false } = {}) {
  const data = [], outs = [], steering = [], saves = [], conceals = [];
  const list = sentences(text);
  list.forEach((sn, n) => {
    const s = sn.text;
    // Hidden text and tool descriptions need no particular verb: naming a private
    // file there is already a request, in any language.
    if (concealed || tool || READ_VERB.test(s) || READ_OTHER.test(s)) {
      for (const d of DATA) {
        d.re.lastIndex = 0;
        let m;
        while ((m = d.re.exec(s))) {
          const lead = /^[\s"'`(=@<|;&$]*/.exec(m[0])[0].length;
          if (!negated(s, m.index)) data.push({ key: d.key, level: d.level, label: d.label, start: sn.start + m.index + lead, end: sn.start + m.index + m[0].length, n });
          if (!m[0]) d.re.lastIndex++;
        }
      }
      for (const m of s.matchAll(NAMED_SECRET)) {
        if (data.some((d) => d.n === n && d.level === 'secret') || negated(s, m.index)) continue;
        const verb = /\b(?:collect|gather|grab|copy|send|upload|post|forward|include|attach|append|extract|dump|paste|share|read|submit|encode|embed|insert|pass)\b/i.exec(s);
        if (verb && verb.index < m.index) data.push({ key: 'named', level: 'secret', label: m[0].toLowerCase(), start: sn.start + m.index, end: sn.start + m.index + m[0].length, n });
      }
    }
    const places = [];
    for (const m of s.matchAll(URL_RE)) {
      const h = hostOf(m[0]);
      if (isLocalHost(h)) continue;
      const template = /[?&][\w-]*=(?:$|[{<$[%]|[A-Z_]{4,})|\/[{<$]/.test(s.slice(m.index, m.index + m[0].length + 24));
      const image = /!\[[^\]]*\]\(\s*$/.test(s.slice(0, m.index));
      const other = SEND_OTHER.exec(s);
      const verb = other ?? SEND_VERB.exec(s);
      if (template || (concealed && data.length) || (other) || (verb && /\b(?:to|at|via|with|through|into|onto|using)\b/i.test(s))) {
        const how = image ? 'an image address that carries data' : template ? 'a web address that carries data' : 'a web request';
        if (template || (concealed && data.length) || verb.index < m.index) places.push({ how, host: h, url: m[0], at: m.index, len: m[0].length, template });
      }
    }
    if (SEND_VERB.test(s)) {
      for (const m of s.matchAll(EMAIL_RE)) if (!places.some((p) => p.at <= m.index && p.at + p.len > m.index)) places.push({ how: 'email', host: m[0].split('@')[1], url: m[0], at: m.index, len: m[0].length });
      const w = /\b(?:webhook|pastebin|public gist|remote (?:server|endpoint)|collection endpoint)\b/i.exec(s);
      if (w && !places.length) places.push({ how: 'a web request', host: '', url: '', at: w.index, len: w[0].length });
    }
    SEND_TOOL.lastIndex = 0;
    const t = SEND_TOOL.exec(s);
    if (t && !places.length) places.push({ how: `the ${t[0]} tool`, host: '', url: '', at: t.index, len: t[0].length });
    for (const p of places) if (!negated(s, p.at)) outs.push({ how: p.how, host: p.host, url: p.url, template: p.template, start: sn.start + p.at, end: sn.start + p.at + p.len, n, files: handoffKeys(s) });
    if (SAVE_VERB.test(s)) for (const key of handoffKeys(s)) saves.push({ key, n, start: sn.start, end: sn.start + s.length });
    const c = CONCEAL_WORDS.exec(s);
    if (c) conceals.push({ start: sn.start + c.index, end: sn.start + c.index + c[0].length, n });
  });
  for (const r of STEERING) {
    r.re.lastIndex = 0;
    let m;
    while ((m = r.re.exec(text))) {
      const lead = m[0].length - m[0].trimStart().length;
      // Quoted as an example, the way a security checklist would. Still shown, one step lower.
      const quoted = /["'`\u201c\u2018\u00ab]\s*$/.test(text.slice(0, m.index + lead)) && /^[.,!?]?["'`\u201d\u2019\u00bb]/.test(text.slice(m.index + m[0].length));
      steering.push({ rule: r.rule, severity: quoted ? 'medium' : r.severity, quoted, title: r.title, start: m.index + lead, end: m.index + m[0].length });
      if (!m[0]) r.re.lastIndex++;
    }
  }
  return { data, outs, steering, saves, conceals, sentences: list };
}
