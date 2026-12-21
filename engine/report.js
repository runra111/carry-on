// Three ways to print the same result: text for people, SARIF for code scanning,
// and the JSON object itself.

import { SEVERITIES, VERSION } from './index.js';

export function toText(r, { color = false, all = false } = {}) {
  const c = (n, s) => (color ? `\u001b[${n}m${s}\u001b[0m` : s);
  const tint = { critical: 31, high: 31, medium: 33, low: 36, info: 90 };
  const out = [];
  const n = r.files.filter((f) => f.read).length;
  out.push(c(1, r.verdict.title), r.verdict.detail, `${n} file${n === 1 ? '' : 's'} read, ${r.unread.length} not opened. Nothing was run.`, '');
  if (r.paths.length) {
    const wired = r.paths.filter((p) => p.grade !== 'open');
    const show = (wired.length ? wired : r.paths).slice(0, all ? 99 : 3);
    out.push(c(1, wired.length ? `Routes out written in the files: ${wired.length}` : `Possible routes out through the agent: ${r.paths.length}`));
    const byId = new Map(r.graph.nodes.map((x) => [x.id, x]));
    for (const p of show) {
      out.push(`  ${p.sentence}${p.grade === 'dormant' ? ' (dormant)' : ''}`);
      for (const id of p.nodes) {
        const x = byId.get(id);
        out.push(`    ${id === p.nodes[0] ? ' ' : '>'} ${x.label}${x.line ? c(90, `  ${x.path}:${x.line}`) : ''}`);
      }
    }
    if (show.length < (wired.length || r.paths.length)) out.push(`  and ${(wired.length || r.paths.length) - show.length} more (use --all)`);
    if (r.cut.length) {
      out.push('', c(1, `Smallest change that breaks every route: ${r.cut.length}`));
      for (const id of r.cut) { const x = byId.get(id); out.push(`  ${x.edit}${x.line && x.cut !== 'file' ? `, ${x.path}:${x.line}` : ''}`); }
    }
    out.push('');
  }
  const list = r.findings.filter((f) => all || !['info', 'low'].includes(f.severity));
  for (const f of list) {
    out.push(`${c(tint[f.severity], f.severity.padEnd(8))} ${f.path}${f.line ? `:${f.line}:${f.col}` : ''}  ${f.title}`);
    out.push(`         ${c(90, f.quote)}`);
    if (f.reveal) out.push(`         reads: ${f.reveal.replace(/\s+/g, ' ').slice(0, 300)}`);
    if (f.chars) out.push(`         characters: ${f.chars.join(', ')}`);
    out.push(`         why: ${f.why}`, `         fix: ${f.fix}`);
  }
  const quiet = r.findings.length - list.length;
  if (quiet) out.push(`${quiet} small note${quiet > 1 ? 's' : ''} hidden (use --all)`);
  return out.join('\n').trimEnd() + '\n';
}

export function toSarif(r) {
  const rules = [...new Map(r.findings.map((f) => [f.rule, { id: f.rule, shortDescription: { text: f.rule.replace(/-/g, ' ') }, fullDescription: { text: f.why || f.title }, help: { text: f.fix || '' } }])).values()];
  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json', version: '2.1.0',
    runs: [{
      tool: { driver: { name: 'Carry-on', version: VERSION, rules } },
      results: r.findings.map((f) => ({
        ruleId: f.rule,
        level: SEVERITIES.indexOf(f.severity) >= 3 ? 'error' : f.severity === 'medium' ? 'warning' : 'note',
        message: { text: `${f.title}. ${f.detail || f.why}` },
        locations: [{ physicalLocation: { artifactLocation: { uri: f.path }, region: { startLine: Math.max(1, f.line), startColumn: Math.max(1, f.col) } } }],
      })),
    }],
  };
}
