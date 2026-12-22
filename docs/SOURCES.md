# Sources

Nothing below is shipped in the app except the two fonts. The repositories were downloaded from GitHub, read as text, and not stored here. Accessed on 22 December 2026.

## Public packages used to count false alarms

| Repository | Commit | Licence | Use |
| --- | --- | --- | --- |
| github.com/github/awesome-copilot | `162f673bfd07588d9b5ae48517b5327cbe93dc54` | MIT | 908 packages, first run unchanged rules |
| github.com/PatrickJS/awesome-cursorrules | `b044f956f021b6e8877f16781bcfc466a6a120e9` | CC0-1.0 | 257 packages, first run unchanged rules |
| github.com/anthropics/skills | `c82f95bc9d46711013adb11f692bcd915f559ce0` | per skill, see repository | tuning only, no score reported |
| github.com/obra/superpowers | `522986dabe61efd8bee711a6ffe30df679cf6195` | MIT | tuning only, no score reported |

A stop in `eval/results/realworld.json` is not an accusation. It means a rule matched.

## Fonts

| Font | Source | Licence |
| --- | --- | --- |
| Barlow 300, 400, 500, 600 | npm `@fontsource/barlow` | SIL OFL 1.1 |
| Overpass Mono 400, 700 | npm `@fontsource/overpass-mono` | SIL OFL 1.1 |

## Background reading

- Unicode Technical Standard 39, Unicode Security Mechanisms: look-alike letters. https://www.unicode.org/reports/tr39/
- Boucher and Anderson, "Trojan Source: Invisible Vulnerabilities", 2021: direction controls in source code. https://trojansource.codes/
- Pillar Security, "Rules File Backdoor", March 2025: hidden text in agent rules files.
- Simon Willison, "The lethal trifecta for AI agents", June 2025: private data, untrusted content and a way out in one agent. https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/
- Documentation of Snyk Agent Scan, Cisco Skill Scanner and NVIDIA SkillSpector, read for the comparison in the README.
