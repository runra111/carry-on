// Getting files into the page: folder picker, drag and drop, zip archives.
import { isBinaryName } from '../engine/kinds.js';

const MAX = 1_500_000, MAX_FILES = 3000;
const SKIP = /(^|\/)(node_modules|\.git|\.venv|__pycache__)(\/|$)/;

export async function fromList(list) {
  const out = [];
  for (const f of list) {
    const path = f.webkitRelativePath || f.name;
    if (/\.zip$/i.test(f.name)) { out.push(...await fromZip(f)); continue; }
    if (SKIP.test(path)) continue;
    out.push(await one(f, path));
    if (out.length > MAX_FILES) throw new Error(`That is more than ${MAX_FILES} files. Choose the folder of one extension.`);
  }
  return tidy(out);
}
const one = async (f, path) => ({ path, size: f.size, text: isBinaryName(path) || f.size > MAX ? null : await f.text() });

export async function fromDrop(dt) {
  const entries = [...dt.items].map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return fromList([...dt.files]);
  const out = [];
  const walk = async (e, base) => {
    const path = base + e.name;
    if (SKIP.test(path)) return;
    if (e.isFile) {
      const f = await new Promise((ok, no) => e.file(ok, no));
      if (/\.zip$/i.test(f.name)) out.push(...await fromZip(f)); else out.push(await one(f, path));
    } else {
      const r = e.createReader();
      for (;;) { const part = await new Promise((ok, no) => r.readEntries(ok, no)); if (!part.length) break; for (const x of part) await walk(x, path + '/'); }
    }
    if (out.length > MAX_FILES) throw new Error(`That is more than ${MAX_FILES} files. Drop the folder of one extension.`);
  };
  for (const e of entries) await walk(e, '');
  return tidy(out);
}

/** Drop shared top folders and use the first one's name for the package. */
function tidy(files) {
  let name = files.length === 1 ? files[0].path.split('/').pop() : 'your files', first = true;
  for (;;) {
    const top = files[0]?.path.split('/')[0];
    // A lone .claude or .cursor folder carries meaning, so it stays in the path.
    if (!files.length || top.startsWith('.') || !files.every((f) => f.path.startsWith(top + '/'))) break;
    if (first) name = top;
    first = false;
    files = files.map((f) => ({ ...f, path: f.path.slice(top.length + 1) }));
  }
  return { name, files };
}

/** A minimal zip reader: central directory, stored and deflated entries. */
async function fromZip(file) {
  if (file.size > 60_000_000) throw new Error('That archive is larger than 60 MB. Unpack it and choose the folder.');
  const buf = await file.arrayBuffer(), v = new DataView(buf), dec = new TextDecoder();
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error(`${file.name} is not a zip archive this page can read.`);
  const n = v.getUint16(e + 10, true);
  let p = v.getUint32(e + 16, true);
  const out = [];
  for (let i = 0; i < n && out.length <= MAX_FILES; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), packed = v.getUint32(p + 20, true), size = v.getUint32(p + 24, true);
    const nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), at = v.getUint32(p + 42, true);
    const path = dec.decode(new Uint8Array(buf, p + 46, nl)).replace(/\\/g, '/');
    p += 46 + nl + xl + cl;
    if (path.endsWith('/') || SKIP.test(path)) continue;
    let text = null;
    if (!isBinaryName(path) && size <= MAX && (method === 0 || method === 8)) {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true);
      const raw = new Blob([new Uint8Array(buf, start, packed)]);
      text = method === 0 ? await raw.text() : await capped(raw.stream().pipeThrough(new DecompressionStream('deflate-raw')));
    }
    out.push({ path, size, text });
  }
  return out;
}
/** Unpack with a ceiling, so a tiny archive cannot fill the memory. */
async function capped(stream) {
  const r = stream.getReader(), parts = [];
  let n = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > MAX) { r.cancel(); return null; } parts.push(value); }
  return new Blob(parts).text();
}
