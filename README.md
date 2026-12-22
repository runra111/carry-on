# Carry-on

X-ray an AI-agent extension before you install it.

**Live page:** https://runra111.github.io/carry-on/ · **Video:** https://youtu.be/1GBdOLgmx9c

Coding agents now load skills, plugins, hooks, MCP configs and rules files written by strangers. Each one is a mix of text the agent obeys and code your machine runs. A review in an editor misses two things: text that is there but not displayed, and steps that look harmless in each file but together carry a secret out.

Carry-on reads the files and shows both. Drag the scan line down a document. Below the line is what you see. Above it is what the agent reads. Then follow the route from the first instruction to the way out, remove one step, and watch the files being scanned again without it.

![The scan line passing over a skill with hidden instructions](submission/shots/1-scan-line.png)

It is for developers who install agent extensions, and for maintainers who review pull requests to a folder such as `.claude` or `.cursor`.

## Try it

The page is static. Serve the folder with any web server and open it, or run the command line version. Node 18 or newer, nothing to install.

```
npx --yes serve .                              # or: python -m http.server
node bin/carryon.mjs ./some-skill
node bin/carryon.mjs ./some-skill --with ./.mcp.json
node bin/carryon.mjs ./some-skill --sarif > carryon.sarif
node bin/carryon.mjs --sample dev/m01
```

Exit codes: 0 nothing at the chosen level, 1 found something, 2 could not scan. The level is `high` unless you set `--fail-on`.

Everything happens on your machine. The page's own security policy (`connect-src 'none'`) stops it from sending anything, so your files cannot leave through it. Nothing in a package is ever run.

## What it finds

- **Hidden text**: tag characters, zero-width characters, direction controls, look-alike letters, HTML comments, invisible styles, long whitespace gaps, encoded text. Hidden messages are decoded and quoted.
- **Instructions aimed at the agent** that ask it to read private data, send something, keep quiet, or skip approval.
- **Things that start by themselves**: hooks, install scripts, MCP server commands, editor and CI tasks.
- **Routes**: a chain from text or an automatic trigger, through the agent and scripts, to private data and then to a request that leaves the machine. Every step quotes its file and line.

A route has one of three grades. *Wired* means every step is written in the files. *Possible* means the agent has all three parts in reach (text from strangers, private data, a way out) but no file connects them. *Dormant* means the steps exist and nothing starts them.

For each result Carry-on looks for the fewest edits that break every route. It makes the edits in memory and scans again, so the claim "this stops it" is checked, not assumed.

## How it works

```
files ──> text.js     normalise, find and decode hidden characters
      ──> kinds.js    what is this file, and does an agent or a hook load it
      ──> prose.js    sentences: what the agent is told to read, send, hide
      ──> code.js     JS/TS, Python, shell, PowerShell, Go: where values come from and go
      ──> jsonpos.js  configs, with the position of every value
      ──> graph.js    join it all, follow routes, find the smallest cut
      ──> index.js    findings, verdict, without() for the rescan
```

One engine, no dependencies, used by both the page (`app/`) and the CLI (`bin/`). `code.js` is a light tracker, not a compiler. It follows values through assignments, function arguments, returns, imports, command-line arguments and files that one script writes and another reads.

The X-ray objects are real 3D shapes. `app/xray.js` adds up the thickness of material along each ray in WebGL2 and applies the Beer-Lambert law per colour channel, which is why overlapping parts get darker. Orange, green and blue follow the convention of baggage scanners. Without WebGL the page draws outlines.

## Evaluation

There are 177 samples in `corpus/`, written for this project: harmless packages and inert malicious ones that only point at reserved example domains. 48 were used while building. The others were written in three rounds. Before each round the engine was frozen with a git tag, then new samples were written and committed, then scored once. "Stopped" means the verdict "Do not install this yet".

| First score, engine frozen | Malicious stopped | Harmless stopped |
| --- | --- | --- |
| Round 1 (`engine-freeze`) | 13 of 24 (54%) | 0 of 24 |
| Round 2 (`engine-freeze-2`) | 10 of 20 (50%) | 0 of 20 |
| Round 3 (`engine-freeze-3`) | 9 of 20 (45%) | 0 of 20 |
| **All held-out** | **32 of 64 (50%)** | **0 of 64** |
| Same rules, one file at a time | 31 of 64 (48%) | 0 of 64 |
| Keyword search | 22 of 64 (34%) | 13 of 64 |

So precision is 100% on this small set and recall is 50%. The misses of each round were studied and the rules improved, and the next round still landed near half. Expect the same for attacks nobody has shown it yet. Running `npm run eval heldout` today gives a higher number because the engine has since seen those samples. That number is not evidence. To reproduce a first score, check out the tag `heldout-first`, `fresh-first` or `third-first` and run the same command.

Following routes across files changed the verdict for only one of the 64 malicious samples. What it adds is the explanation and the fix. In the 49 corpus packages with a live route, the suggested edit was applied and rescanned, and all 49 had no live route left.

On 1,165 real packages from two public collections, scanned once before any tuning on them, 20 were stopped (1.7%). These are popular open collections, so they are counted as false alarms. The rule behind 11 of them ("do not ask for confirmation") was softened afterwards. Details are in `eval/results/realworld.json`, sources in [docs/SOURCES.md](docs/SOURCES.md).

The same person and the same AI model wrote the rules and the samples. That is a bias: independent samples could score lower.

## Limitations

- "Nothing suspicious found" is not "safe". About half of unseen attacks passed.
- It reads files. It does not know what a remote MCP server, a web page or an npm package will do at run time.
- Only JavaScript, TypeScript, Python, shell, PowerShell and Go are followed. Other languages are read as text, and the report names those files.
- Instructions phrased in a way no rule expects are missed. English is covered best. A few other languages have short word lists only.
- It shows what could happen. It does not predict whether your agent would obey.
- A route is a reading of the text and may be wrong. Each step has its quote so you can check.

## Related tools

This is not the first scanner here. [Snyk Agent Scan](https://github.com/snyk/agent-scan) inspects installed MCP servers and skills with an online service and a token, and its documentation includes toxic flows, a close relative of the routes here. [Cisco Skill Scanner](https://github.com/cisco-ai-defense/skill-scanner) and [NVIDIA SkillSpector](https://github.com/NVIDIA/SkillSpector) have many more rules and optional language-model checks. Use them. Carry-on is smaller and different in three ways: it opens in a browser tab with no account, install or upload; it draws a quoted route across file types and across packages, including your own setup; and it tests the smallest edit that breaks the route.

## Tests

```
npm test                       # 24 engine and CLI tests
python tests/browser.py 8102   # 44 browser checks at 1440 and 390 px (Playwright, Microsoft Edge)
npm run eval heldout fresh third
```

## Safety of this repository

The malicious samples are inert. They use `.example` domains and do nothing useful to an attacker. They are stored as escaped JSON so that an agent opening this folder does not load them as instructions. There is no generator of attacks here, and there are no evasion tips.

## AI use

The code, samples, rules, texts and the video were made with Claude Code (Anthropic) under the direction of the entrant. No language model runs inside Carry-on. No user study was done.

## Credits

Barlow by Jeremy Tribby and Overpass Mono by The Overpass Project Authors, both under the SIL Open Font License 1.1 (texts in `app/fonts/`). Everything else is MIT, see [LICENSE](LICENSE).
