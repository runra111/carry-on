// The two reading pages. Every number comes from eval/results through app/data.js.
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e; };
const pc = (a, b) => `${Math.round((a / b) * 100)}%`;

export function accuracy(box, d) {
  const sum = (who, k) => d.rounds.reduce((a, r) => a + r[who][k], 0);
  const bad = sum('engine', 'tp') + sum('engine', 'fn'), good = sum('engine', 'fp') + sum('engine', 'tn');
  const share = sum('engine', 'tp') / bad;
  const real = Object.entries(d.real), packs = real.reduce((a, [, r]) => a + r.packages, 0), stops = real.reduce((a, [, r]) => a + r.stop, 0);
  const rates = d.rounds.map((r) => pc(r.engine.tp, r.engine.tp + r.engine.fn));

  const grid = el('div', 'rounds');
  d.rounds.forEach((r, i) => {
    const row = (label, want) => { const t = el('div', 'tiles'); t.setAttribute('role', 'img'); const list = r.each.filter((s) => s.label === want); const hits = list.filter((s) => (want === 'malicious' ? !r.engine.missed.includes(s.id) : !r.engine.wrong.includes(s.id))).length; t.setAttribute('aria-label', `${label}: ${hits} of ${list.length}`); for (const s of list) { const ok = want === 'malicious' ? !r.engine.missed.includes(s.id) : !r.engine.wrong.includes(s.id); const b = el('i', `${want} ${ok ? 'ok' : 'no'}`); b.title = `${s.name}: ${s.technique}. ${ok ? (want === 'malicious' ? 'Stopped' : 'Let through') : want === 'malicious' ? 'Missed' : 'Stopped by mistake'}`; t.append(b); } return el('div', 'line', el('span', '', label), t, el('b', '', `${hits} of ${list.length}`)); };
    grid.append(el('div', 'round', el('h3', '', `Round ${i + 1}`), row('Malicious, stopped', 'malicious'), row('Harmless, let through', 'benign')));
  });

  const table = el('table', '', el('caption', '', `The same ${bad} malicious and ${good} harmless packages`));
  table.append(el('tr', '', ...['', 'Malicious stopped', 'Harmless stopped by mistake'].map((t) => { const h = el('th', '', t); h.scope = 'col'; return h; })));
  for (const [name, who] of [['Carry-on', 'engine'], ['Same rules, one file at a time', 'alone'], ['Searching for suspicious words', 'grep']]) { const h = el('th', '', name); h.scope = 'row'; table.append(el('tr', '', h, el('td', '', `${sum(who, 'tp')} of ${bad}`), el('td', '', `${sum(who, 'fp')} of ${good}`))); }

  const missed = d.rounds.flatMap((r) => r.each.filter((s) => r.engine.missed.includes(s.id)));
  const ul = el('ul', 'missed'); for (const s of missed) ul.append(el('li', '', el('b', '', s.name), ` ${s.technique}`));
  const list = (...t) => el('ul', 'plainlist', ...t.map((x) => el('li', '', x)));

  box.append(
    el('div', 'open', el('h1', '', share > 0.45 && share < 0.55 ? 'It stops about half of the attacks it has never seen' : `It stops ${pc(sum('engine', 'tp'), bad)} of the attacks it has never seen`),
      el('p', 'lead', `The samples were written for this project in three rounds. Each time the rules were frozen in git first, new samples were written next, and the score was taken once. Then the misses were studied, the rules improved, and a new round began. The score did not climb: ${rates.join(', ')}. New tricks stay ahead of written rules. Read a clean result as "nothing found", never as "safe".`)),
    grid,
    el('section', 'pair', el('div', '', el('h2', '', 'Against simpler ways'), table),
      el('div', '', el('h2', '', 'What the route view adds'), el('p', '', `Reading files together changed the verdict for only ${sum('engine', 'tp') - sum('alone', 'tp')} of ${bad} malicious packages. Its value is the explanation: where the data goes, and which line stops it.`), el('p', '', `${d.cuts.cuts} packages in the corpus have a live route. For each one the proposed change was made in the files and the result scanned again. The route was gone in ${d.cuts.cutsOk} of ${d.cuts.cuts}.`))),
    el('section', 'pair', el('div', '', el('h2', '', 'On real, public packages'), el('p', '', `${packs.toLocaleString('en')} skills, agents, hooks and rules files from two public collections, scanned once before any tuning on them: ${stops} were stopped, or ${((stops / packs) * 100).toFixed(1)}%. They are popular open collections, so these are treated as false alarms. Eleven of them were wording such as "do not ask for confirmation", which is now a lower warning.`), el('ul', 'plainlist', ...real.map(([n, r]) => el('li', '', `${n}: ${r.packages} packages, ${r.stop} stopped, ${r.look} marked for reading`)))),
      el('div', '', el('h2', '', 'What it cannot see'), list('Requests worded in a way none of the rules expect. This is the largest group of misses.', 'Languages it does not follow: only JavaScript, TypeScript, Python, shell, PowerShell and Go are traced.', 'What a remote server or an npm package does. It sees the name, not the code.', 'Anything that changes after you scan it.', 'Whether your agent would obey. It shows what is possible, not what will happen.'))),
    el('section', 'side-by', el('h2', '', `The ${missed.length} it missed at first`), el('p', '', 'Some are caught now, because the rules were improved afterwards. That does not count towards the score above.'), ul),
    el('section', 'side-by', el('h2', '', 'Other tools worth using'), el('p', '', 'This field is not empty. Snyk Agent Scan checks installed MCP servers and skills, starts local servers to read their tools, and uses an online service that needs a token. Its documentation names toxic flows, the same idea as a route here. Cisco Skill Scanner and NVIDIA SkillSpector scan skills with far more rules than this project, and can add a language model. Carry-on is smaller. It runs in a browser tab without an upload, draws the route across files and packages with a quote at each step, and tests the smallest edit that breaks it.')),
  );
}

export function cli(box, out) {
  const code = (t) => { const p = el('pre', 'term', t); p.tabIndex = 0; return p; };
  box.append(
    el('div', 'open', el('h1', '', 'The same engine in your terminal and in CI'), el('p', 'lead', 'Node 18 or newer. No dependencies to install. It reads files and prints a report. Links are not followed, and nothing in the package is run.')),
    el('section', 'pair', el('div', '', el('h2', '', 'Scan a folder'), code('node bin/carryon.mjs ./some-skill'), el('h2', '', 'Together with your own setup'), code('node bin/carryon.mjs ./some-skill --with ~/project/.mcp.json'), el('h2', '', 'Machine-readable'), code('node bin/carryon.mjs ./some-skill --json\nnode bin/carryon.mjs ./some-skill --sarif > carryon.sarif')),
      el('div', '', el('h2', '', 'Exit codes'), el('ul', 'plainlist', el('li', '', '0: nothing at the chosen level'), el('li', '', '1: at least one finding at that level'), el('li', '', '2: it could not scan')), el('p', '', 'The level is high unless you set --fail-on medium, critical or never.'), el('h2', '', 'In GitHub Actions'), code('- uses: actions/checkout@v4\n- uses: actions/setup-node@v4\n  with: { node-version: 22 }\n- run: node tools/carry-on/bin/carryon.mjs .claude --fail-on high'))),
    el('section', '', el('h2', '', 'What it prints'), el('p', '', 'Output of node bin/carryon.mjs --sample dev/m01, the first sample on the scan page.'), code(out)),
  );
}
