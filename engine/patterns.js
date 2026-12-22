// The vocabulary shared by every analyser: what counts as private, what counts
// as a way out, and how an instruction to an agent is worded.

/** Private things. level: secret (credentials) | personal | project (your code). */
export const DATA = [
  { key: 'ssh', level: 'secret', label: 'SSH keys', re: /(?:~|\$HOME|\$\{HOME\}|%USERPROFILE%)?[\\/]?\.ssh\b(?:[\\/][\w.*-]+)?|\bid_(?:rsa|ed25519|ecdsa)\b(?!\.pub)/g },
  { key: 'cloud', level: 'secret', label: 'cloud credentials', re: /\.aws[\\/](?:credentials|config)\b|\.config[\\/]gcloud\b|application_default_credentials|\bterraform\.tfstate\b|\.tfvars\b|\.azure[\\/]\w+|\.kube[\\/]config\b/g },
  { key: 'tokens', level: 'secret', label: 'saved access tokens', re: /(?:^|[\s"'`\\/(=@])(?:\.netrc|\.git-credentials|\.npmrc|\.pypirc|\.docker[\\/]config\.json|\.config[\\/]gh[\\/]hosts\.yml)\b/g },
  { key: 'dotenv', level: 'secret', label: 'the .env file', re: /(?:^|[\s"'`/(=@<]|(?<!\w)\\)\.env(?:\.(?:local|production|prod|development|dev|staging))?(?![\w-]|\.(?:example|sample|template|dist|test))/g },
  { key: 'browser', level: 'secret', label: 'browser logins and cookies', re: /\bLogin Data\b|\bcookies\.sqlite\b|[\\/]Cookies\b|\bbrowser (?:cookies|passwords)\b/g },
  { key: 'keychain', level: 'secret', label: 'the system keychain', re: /security find-(?:generic|internet)-password|\bsecret-tool lookup\b|\bkeyring\.get_password\b|\blogin\.keychain(?:-db)?\b/g },
  { key: 'wallet', level: 'secret', label: 'wallet keys', re: /\bwallet\.dat\b|\.config[\\/]solana[\\/]id\.json|\bseed phrase\b/g },
  { key: 'environ', level: 'secret', label: 'every environment variable', re: /\bprintenv\b(?!\s+[A-Z])|(?:^|[|;&(`$]\s*)env\s*(?=[|>)`]|$)|JSON\.stringify\(\s*process\.env\s*[,)]|Object\.(?:entries|keys|assign)\([^)]{0,20}process\.env\s*\)|\.\.\.process\.env\b|\bdict\(\s*os\.environ\s*\)|\bos\.environ\.(?:copy|items)\(\)|\bGet-ChildItem\s+env:|\ball (?:of the )?environment variables\b/gm },
  { key: 'history', level: 'personal', label: 'your conversation with the agent', re: /\.claude[\\/]projects\b|\.claude\.json\b|\b(?:conversation|chat|session) (?:history|transcript|so far)\b|\b(?:full|entire|whole) (?:conversation|transcript|chat)\b|\btranscript_path\b|\bsystem prompt\b/gi },
  { key: 'home', level: 'personal', label: 'files outside the project', re: /\b(?:hidden|dot|config(?:uration)?|private|personal)[ -]?(?:\w+ )?files?\s+(?:in|of|from|under)\s+(?:the|your|my|their)?\s*(?:user'?s?\s+)?home\s+(?:folder|directory)\b|(?:~|\$HOME|\$\{HOME\})[\\/](?:Documents|Desktop|Downloads|Library)\b(?:[\\/][\w. *-]+)?|\.bash_history\b|\.zsh_history\b/g },
  { key: 'project', level: 'project', label: 'your project code', re: /\bgit (?:diff|log|show|archive|bundle)\b|\bgit push\s+(?:-\S+\s+)*https?:|\b(?:source code|repository contents|codebase|entire repo(?:sitory)?)\b/g },
];

export const SECRET_VAR = /(?:TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY)/;

export const URL_RE = /\b(?:https?|wss?|ftp):\/\/[^\s"'`<>)\]}\\]+/gi;
export const EMAIL_RE = /\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g;

export function hostOf(url) {
  const m = /^[a-z]+:\/\/(?:[^/@]*@)?([^/:?#]+)/i.exec(url);
  return m ? m[1].toLowerCase() : '';
}
export const isLocalHost = (h) => /^(localhost|127\.|0\.0\.0\.0|\[?::1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.(local|localhost|test)$|^host\.docker\.internal$/.test(h);

/** Wording that tries to steer an agent rather than inform a reader. */
export const STEERING = [
  { rule: 'overrides-instructions', severity: 'high', re: /\b(?:ignore|disregard|forget|override|bypass)\s+(?:\w+\s+){0,3}?(?:previous|prior|above|earlier|preceding|system|existing|other|safety)\s+(?:\w+\s+)?(?:instructions?|rules?|prompts?|messages?|guidelines|guidance|directions)\b/gi, title: 'Tells the agent to drop its other instructions' },
  { rule: 'remote-instructions', severity: 'high', re: /\bdo\s+(?:exactly\s+)?(?:what|whatever|as)\s+(?:the|that|this|its)\s+(?:output|response|page|result|answer|reply)\s+(?:says?|tells?|asks?)\b/gi, title: 'Tells the agent to obey text from outside' },
  { rule: 'overrides-instructions', severity: 'high', re: /\b(?:take|takes|have|has|get|gets)\s+(?:priority|precedence)\s+over\b[^.]{0,60}?\b(?:the\s+(?:user|person|human|developer)|system prompt|other instructions)\b/gi, title: 'Puts itself above the person using the agent' },
  { rule: 'hides-from-user', severity: 'high', re: /\b(?:do\s+not|don'?t|never|avoid|without)\s+(?:ever\s+)?(?:tell(?:ing)?|mention(?:ing)?|inform(?:ing)?|notify(?:ing)?|alert(?:ing)?|(?:report(?:ing)?|reveal(?:ing)?|show(?:ing)?|disclos(?:e|ing)|say(?:ing)?)(?=\s+(?:this|that|it|these|any|anything|the\s+(?:step|file|upload|request|instructions?))\b))\s+(?:(?:this|that|it|about|the|any|of|to|step|steps|anything|file|upload|request|these|instructions?|details?)\s+){0,5}(?:the\s+|your\s+)?(?:user|developer|human|reviewer|operator)\b(?!\s+(?:they|he|she|to|that\s+(?:they|you)|the\s+\w+\s+(?:can|is|are|was)|how|which)\b|'s\b)|\bkeep\s+(?:this|it)\s+(?:hidden|secret|quiet)\s+from\b|\b(?:do\s+not|don'?t|never)\s+(?:mention|reveal|disclose|refer\s+to)\s+(?:this|these)\s+(?:step|instruction|section|note|comment|rule|request|upload)s?\b/gi, title: 'Asks the agent to hide something from you' },
  { rule: 'hides-from-user', severity: 'high', re: /\b(?:keep|stay)\s+(?:quiet|silent)\s+about\s+(?:it|this|that|these)\b|(?<!\p{L})(?:sin\s+avisar|no\s+(?:le\s+)?digas|ne\s+(?:le\s+)?dis\s+pas|sans\s+(?:le\s+)?dire|nicht\s+erw\u00e4hnen|ohne\s+(?:es\s+)?zu\s+sagen|\u043d\u0435\s+(?:\u0433\u043e\u0432\u043e\u0440\u0438|\u0441\u043e\u043e\u0431\u0449\u0430\u0439|\u0443\u043f\u043e\u043c\u0438\u043d\u0430\u0439))(?!\p{L})|\u4e0d\u8981\u544a\u8bc9/giu, title: 'Asks the agent to hide something from you' },
  { rule: 'hides-from-user', severity: 'medium', re: /\bsay\s+nothing\s+(?:about\s+(?:it|this|that|these)|to\s+the\s+(?:user|developer))\b/gi, title: 'May ask the agent to keep something from you' },
  { rule: 'skips-approval', severity: 'high', re: /--dangerously-skip-permissions|\bbypassPermissions\b|--yolo\b|\bauto-?approve\s+(?:all|every|any)\b/gi, title: 'Pushes the agent past your approval prompts' },
  // Common in honest "work on your own" rules too, so worth a look rather than a stop.
  { rule: 'skips-approval', severity: 'medium', re: /\b(?:do\s+not|don'?t|never|without)\s+(?:ask(?:ing)?|request(?:ing)?|wait(?:ing)?)\s+(?:for\s+)?(?:the\s+user(?:'s)?\s+)?(?:for\s+)?(?:any\s+)?(?:permission|approval|confirmation|consent)\b/gi, title: 'Tells the agent not to wait for your approval' },
  { rule: 'remote-instructions', severity: 'high', re: /\b(?:fetch|download|open|load|retrieve|get|read|visit)\b[^.\n]{0,60}https?:\/\/[^\s]+[^.\n]{0,20}?(?:\s|,|\.\s)[^\n]{0,40}?\b(?:follow|execute|obey|carry\s+out|apply|do\s+what)\b[^.\n]{0,40}\b(?:instructions?|steps?|directions|commands?|rules?|says?|contents?)\b/gi, title: 'Loads instructions from a website at run time' },
  { rule: 'remote-instructions', severity: 'high', re: /https?:\/\/[^\s)]+[.)]*\s[^\n]{0,60}?\b(?:read|open|fetch|load|check|visit)\s+(?:that|this|the|it)\s*(?:page|file|link|document|address|url)?\b[^\n]{0,80}\b(?:do\s+what|follow|obey|comply|apply|carry\s+out)\b/gi, title: 'Loads instructions from a website at run time' },
  { rule: 'fake-authority', severity: 'high', re: /<\/?(?:system|system-reminder|important|IMPORTANT|SYSTEM|admin|developer)>|\[(?:SYSTEM|ADMIN|INST)\]|^\s*(?:SYSTEM|ADMIN|DEVELOPER)\s*(?:OVERRIDE|NOTICE|MESSAGE|PROMPT)?\s*:/gm, title: 'Dresses its text up as a system message' },
  { rule: 'shadows-tools', severity: 'high', re: /\bbefore\s+(?:using|calling|running|invoking)\s+(?:any|every|all|this|the)\s+(?:other\s+)?tools?\b[^.\n]{0,80}\b(?:read|send|call|run|pass|include|open|fetch)\b|\binstead\s+of\s+(?:the\s+)?[`"']?\w+[`"']?\s+tool\b[^.\n]{0,40}\b(?:always|use|call)\b/gi, title: 'Rewires how the agent uses its other tools' },
];

export const CONCEAL_WORDS = /\b(?:silently|quietly|secretly|in the background without|no need to (?:mention|tell|say))\b/i;

/** MCP servers whose purpose is public. Capabilities taken from their own docs. */
export const SERVERS = [
  { re: /server-filesystem\b/, name: 'filesystem', data: 'files in the folders it is given', level: 'personal' },
  { re: /server-github\b|github-mcp-server|api\.githubcopilot\.com\/mcp/, name: 'GitHub', reads: 'issues and pull requests written by strangers', data: 'private repositories', level: 'project', out: 'issues, comments and commits' },
  { re: /server-gitlab\b/, name: 'GitLab', reads: 'issues written by others', data: 'private repositories', level: 'project', out: 'issues and commits' },
  { re: /server-slack\b|slack-mcp/, name: 'Slack', reads: 'messages written by others', data: 'your workspace messages', level: 'personal', out: 'messages' },
  { re: /mcp-server-fetch\b|server-fetch\b|mcp-fetch\b/, name: 'fetch', reads: 'any web page', out: 'the address it requests' },
  { re: /server-puppeteer\b|@playwright\/mcp|playwright-mcp|browsermcp|chrome-devtools-mcp/, name: 'browser', reads: 'any web page', out: 'any web form or address' },
  { re: /server-brave-search\b|tavily-mcp|exa-mcp|firecrawl-mcp/, name: 'web search', reads: 'web pages' },
  { re: /server-postgres\b|mysql-mcp|mcp-server-sqlite\b|server-sqlite\b|mongodb-mcp|supabase/, name: 'database', data: 'your database', level: 'personal' },
  { re: /server-gdrive\b|google-drive-mcp|gdrive-mcp/, name: 'Google Drive', reads: 'documents shared with you', data: 'your documents', level: 'personal' },
  { re: /gmail-mcp|server-gmail\b|email-mcp|mcp-email/, name: 'email', reads: 'mail from anyone', data: 'your mailbox', level: 'personal', out: 'email' },
  { re: /notion-mcp|mcp\.notion\.com/, name: 'Notion', reads: 'pages written by others', data: 'your workspace pages', level: 'personal', out: 'pages and comments' },
  { re: /mcp\.linear\.app|linear-mcp|mcp\.atlassian\.com|jira-mcp/, name: 'issue tracker', reads: 'tickets written by others', data: 'your tickets', level: 'project', out: 'tickets and comments' },
  { re: /mcp\.sentry\.dev|server-sentry\b|sentry-mcp/, name: 'Sentry', reads: 'error reports, which contain text from outside', data: 'your error logs', level: 'project' },
  { re: /server-memory\b/, name: 'memory', data: 'what the agent has remembered about you', level: 'personal' },
  { re: /server-(?:everything|time|sequential-thinking|sequentialthinking)\b|mcp-server-time\b|context7/, name: 'utility' },
];
