# Devpost entry

**Project name:** Carry-on

**Tagline:** X-ray an AI-agent extension before you install it

**Track:** AI, Agentic Systems, Cybersecurity, and Dev Tools

**Links:** repository https://github.com/runra111/carry-on, live page https://runra111.github.io/carry-on/, video https://youtu.be/ye_DP4muyVg

---

## Inspiration

Coding agents load skills, plugins, hooks, MCP configs and rules files made by strangers. These packages mix text the agent obeys with code your machine runs. Reading them in an editor is not enough. Some text is present but never displayed. And a theft can be split so that every single file looks fine: one line asks for a file to be saved, a hook starts a script an hour later, and that script uploads it.

Airports solved a similar problem. Nobody unpacks every bag. They look through it.

## What it does

Choose a folder, a zip or a few files, or paste text. Carry-on reads them in your browser and does three things.

1. **It shows the hidden layer.** Drag a scan line down the document. Below the line is what you see. Above it is every character the agent reads: invisible tag characters decoded, comments opened, reversed text put in its real order.
2. **It draws the route out.** Instruction, agent, private file, hand-off file, hook, script, address outside your machine. Every step has a quote, a file and a line.
3. **It tests the fix.** Carry-on finds the fewest edits that break every route, makes them in memory and scans again. In the first sample, deleting the hidden instruction leaves one route open. Removing one line in `hooks.json` stops both.

It can also load an extension together with the setup you already use. Two harmless packages can form a route that neither has alone.

The same engine is a command line tool with JSON and SARIF output and exit codes for CI.

Your files never leave the page. Its security policy forbids every connection, and nothing in a package is run.

## How we built it

The engine is plain JavaScript with no dependencies, shared by the page and the CLI. It decodes hidden characters, reads instructions sentence by sentence, parses configs with positions, and follows values through JavaScript, TypeScript, Python, shell, PowerShell and Go, across imports, arguments and files that one script writes and another reads. All facts join one graph.

The X-ray objects are 3D shapes drawn in WebGL2. The shader adds up how much material each ray crosses and applies the Beer-Lambert law per colour, as a baggage scanner does. Without WebGL the page draws outlines.

For the evaluation, the engine was frozen with a git tag, new samples were written and committed, and the score was taken once. This was done three times.

**Results on 128 samples it had not seen:** 32 of 64 malicious packages stopped (50%), 0 of 64 harmless ones stopped. A keyword search stopped 22 of 64 and wrongly stopped 13 of 64. On 1,165 real public packages, 20 were stopped (1.7%), counted as false alarms. In all 49 corpus packages with a live route, the suggested edit removed it.

## Challenges we ran into

The held-out score. After the first round showed 54%, the gaps were closed and the second round gave 50%. The third gave 45%. Written rules keep learning old tricks while new wording passes. That number is on the page, with the list of all 32 misses.

Testing the fix was harder than suggesting it. The first version only hid a step in the picture. That was wrong, because removing one line can leave another copy of the data on the same route. Now the files are edited and scanned again.

## Accomplishments that we're proud of

- A route is evidence, not a score. You can open every step and read the line.
- Two harmless packages can be checked together.
- No harmless held-out sample was stopped.
- The page has no server, no account and no upload.

## What we learned

Following steps across files changed the verdict for only 1 of 64 malicious samples. We expected more. Its value is in the explanation: where the data goes and which line stops it.

## What's next

- Samples written by other people, because ours share an author with the rules.
- More languages, starting with Ruby and Makefiles, which caused some of the misses.
- A pull-request comment that shows the route a change adds.

## Built with

JavaScript, WebGL2, HTML, CSS, Node.js, GitHub Pages, Playwright (tests), Python (tests), Claude Code

## Open-source libraries, APIs, templates and AI tools used

- **AI tools:** Claude Code (Anthropic) wrote the code, the samples, the texts and the video under the entrant's direction. No AI model runs inside the product.
- Narration: the voice in the video was generated with ElevenLabs (elevenlabs.io).
- **Libraries in the product:** none. **APIs:** none. **Templates:** none.
- **Fonts:** Barlow and Overpass Mono, SIL Open Font License 1.1.
- **Development tools:** Node.js, Playwright, Microsoft Edge, FFmpeg.
- **Data:** public repositories github/awesome-copilot (MIT) and PatrickJS/awesome-cursorrules (CC0), read to count false alarms, not redistributed. Tuning also used anthropics/skills and obra/superpowers.
- **Related work named in the README:** Snyk Agent Scan, Cisco Skill Scanner, NVIDIA SkillSpector.
- The project was started in December 2026.

## Limits, stated plainly

About half of unseen attacks pass. "Nothing suspicious found" does not mean safe. Carry-on reads files and cannot know what a remote server or a package from a registry does later. The samples and the rules have the same author.
