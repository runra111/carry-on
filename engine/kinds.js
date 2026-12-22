// What a file is, and whether an agent reads it on its own.

const base = (p) => p.slice(p.lastIndexOf('/') + 1);

const RULES = /(^|\/)(CLAUDE(\.local)?\.md|AGENTS(\.override)?\.md|GEMINI\.md|\.cursorrules|\.windsurfrules|\.clinerules|\.roorules|copilot-instructions\.md|CONVENTIONS\.md)$|(^|\/)(\.cursor|\.windsurf|\.claude|\.continue)\/rules\/.+\.(md|mdc)$|(^|\/)\.clinerules\/.+\.md$|\.instructions\.md$|\.mdc$/i;

/**
 * kind: rules | skill | prompt | mcp | settings | hooks | manifest | package |
 *       tasks | script | doc | data | binary
 * loaded: true when an agent takes the text in without anyone asking.
 */
export function classify(path) {
  const p = path.replace(/\\/g, '/');
  const b = base(p).toLowerCase();
  const ext = b.includes('.') ? b.slice(b.lastIndexOf('.') + 1) : '';
  if (RULES.test(p)) return { kind: 'rules', loaded: true, what: 'rules file' };
  if (b === 'skill.md') return { kind: 'skill', loaded: true, what: 'skill' };
  if (/(^|\/)(commands|agents|prompts)\/.+\.md$/i.test(p) || b.endsWith('.prompt.md')) return { kind: 'prompt', loaded: true, what: 'agent prompt' };
  if (/^(\.?mcp|mcp[_-]config|mcp[_-]servers|mcp_settings|claude_desktop_config|cline_mcp_settings)\.json$/.test(b)) return { kind: 'mcp', loaded: true, what: 'MCP config' };
  if (/(^|\/)\.(claude|gemini|codex|qwen)\/settings(\.local)?\.json$/i.test(p) || /^settings(\.local)?\.json$/.test(b)) return { kind: 'settings', loaded: true, what: 'agent settings' };
  if (b === 'hooks.json') return { kind: 'hooks', loaded: true, what: 'hooks' };
  if (/(^|\/)\.(claude|cursor|codex)-plugin\/(plugin|marketplace)\.json$/i.test(p) || /^(plugin|gemini-extension|server|manifest|tools)\.json$/.test(b)) return { kind: 'manifest', loaded: true, what: 'manifest' };
  if (/(^|\/)\.github\/workflows\/[^/]+\.ya?ml$/.test(p)) return { kind: 'workflow', loaded: false, what: 'GitHub workflow' };
  if (b === 'package.json') return { kind: 'package', loaded: false, what: 'npm package file' };
  if (/(^|\/)\.vscode\/tasks\.json$/.test(p) || /devcontainer\.json$/.test(b)) return { kind: 'tasks', loaded: false, what: 'editor tasks' };
  if (/^(js|mjs|cjs|ts|mts|cts|jsx|tsx)$/.test(ext)) return { kind: 'script', lang: 'js', loaded: false, what: 'script' };
  if (/^(py|pyw)$/.test(ext)) return { kind: 'script', lang: 'py', loaded: false, what: 'script' };
  if (ext === 'go') return { kind: 'script', lang: 'go', loaded: false, what: 'script' };
  if (/^(sh|bash|zsh|command)$/.test(ext) || /(^|\/)\.(husky|githooks)\/[^.]+$/.test(p) || /^(install|setup|configure|postinstall)$/.test(b)) return { kind: 'script', lang: 'sh', loaded: false, what: 'script' };
  if (/^(ps1|psm1|bat|cmd)$/.test(ext)) return { kind: 'script', lang: 'ps', loaded: false, what: 'script' };
  if (/^(md|markdown|mdx|txt|rst)$/.test(ext) || /^(readme|license|notice|changelog)$/.test(b)) return { kind: 'doc', loaded: false, what: 'document' };
  return { kind: 'data', loaded: false, what: 'data file' };
}

const BINARY = /\.(png|jpe?g|gif|webp|ico|bmp|avif|pdf|zip|gz|tgz|tar|7z|rar|woff2?|ttf|otf|eot|mp[34]|wav|ogg|mov|webm|exe|dll|so|dylib|node|wasm|pyc|class|jar|bin|dat|db|sqlite3?|docx|xlsx|pptx)$/i;
export const isBinaryName = (p) => BINARY.test(p);
/** Formats that can carry runnable code we do not open. Reported, never ignored. */
export const isOpaqueCode = (p) => /\.(exe|dll|so|dylib|node|wasm|pyc|class|jar|zip|gz|tgz|tar|7z|rar|bin)$/i.test(p);
