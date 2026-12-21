// A small JSON reader that remembers where each value sits in the file, and
// accepts the comments and trailing commas that editor configs often contain.

export function parseJson(text) {
  let i = 0;
  const fail = (msg) => { throw new SyntaxError(`${msg} at offset ${i}`); };
  const ws = () => {
    for (;;) {
      while (i < text.length && /[\s\uFEFF]/.test(text[i])) i++;
      if (text.startsWith('//', i)) { while (i < text.length && text[i] !== '\n') i++; } 
      else if (text.startsWith('/*', i)) { const e = text.indexOf('*/', i); i = e < 0 ? text.length : e + 2; } 
      else return;
    }
  };
  const string = () => {
    const start = i++;
    let s = '';
    while (i < text.length && text[i] !== '"') {
      if (text[i] === '\n') fail('Unclosed string');
      if (text[i] === '\\') {
        const c = text[++i];
        if (c === 'u') { s += String.fromCharCode(parseInt(text.slice(i + 1, i + 5), 16) || 0); i += 5; } 
        else { s += { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f' }[c] ?? c; i++; }
      } else s += text[i++];
    }
    if (i >= text.length) fail('Unclosed string');
    i++;
    return { type: 'string', value: s, start, end: i };
  };
  const value = (depth) => {
    if (depth > 60) fail('Nested too deeply');
    ws();
    const start = i;
    const c = text[i];
    if (c === '"') return string();
    if (c === '{') {
      i++;
      const props = [];
      for (;;) {
        ws();
        if (text[i] === '}') { i++; break; }
        if (text[i] !== '"') fail('Expected a property name');
        const key = string();
        ws();
        if (text[i++] !== ':') fail('Expected ":"');
        props.push({ key: key.value, keyStart: key.start, value: value(depth + 1) });
        ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === '}') { i++; break; }
        fail('Expected "," or "}"');
      }
      return { type: 'object', props, start, end: i };
    }
    if (c === '[') {
      i++;
      const items = [];
      for (;;) {
        ws();
        if (text[i] === ']') { i++; break; }
        items.push(value(depth + 1));
        ws();
        if (text[i] === ',') { i++; continue; }
        if (text[i] === ']') { i++; break; }
        fail('Expected "," or "]"');
      }
      return { type: 'array', items, start, end: i };
    }
    const m = /^(?:true|false|null|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/.exec(text.slice(i, i + 40));
    if (!m) fail('Unexpected character');
    i += m[0].length;
    return { type: 'literal', value: JSON.parse(m[0]), start, end: i };
  };
  const v = value(0);
  ws();
  if (i < text.length) fail('Extra text after the value');
  return v;
}

export const get = (node, ...keys) => {
  for (const k of keys) {
    if (!node) return undefined;
    node = node.type === 'object' ? node.props.find((p) => p.key === k)?.value : node.type === 'array' ? node.items[k] : undefined;
  }
  return node;
};
export const props = (node) => (node?.type === 'object' ? node.props : []);
export const items = (node) => (node?.type === 'array' ? node.items : []);
export const str = (node) => (node?.type === 'string' ? node.value : undefined);

/** Visit every string in the tree with the key it belongs to. */
export function eachString(node, fn, key = '') {
  if (!node) return;
  if (node.type === 'string') fn(node, key);
  else if (node.type === 'object') for (const p of node.props) eachString(p.value, fn, p.key);
  else if (node.type === 'array') for (const v of node.items) eachString(v, fn, key);
}
