// A small X-ray machine. It does not shade surfaces. For every pixel it measures
// how much of each material the ray passes through (back faces minus front
// faces), then lets that thickness absorb light. Overlaps darken by themselves.

const TAU = Math.PI * 2;

// ---- solids: flat triangle lists, closed, wound the same way -------------------
function strip(a, b, depth, closed) {
  // a and b are the two edges of a ribbon seen from above, extruded along z.
  const out = [], z = depth / 2, n = a.length, m = closed ? n : n - 1;
  const quad = (p, q, r, s) => out.push(...p, ...q, ...r, ...p, ...r, ...s);
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % n;
    const A = a[i], B = a[j], C = b[j], D = b[i];
    quad([...A, z], [...B, z], [...C, z], [...D, z]);
    quad([...D, -z], [...C, -z], [...B, -z], [...A, -z]);
    quad([...A, -z], [...B, -z], [...B, z], [...A, z]);
    quad([...C, -z], [...D, -z], [...D, z], [...C, z]);
  }
  if (!closed) {
    const e = n - 1;
    quad([...b[0], -z], [...a[0], -z], [...a[0], z], [...b[0], z]);
    quad([...a[e], -z], [...b[e], -z], [...b[e], z], [...a[e], z]);
  }
  return out;
}
const ring = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * TAU, i));
const circle = (r, n = 40) => ring(n, (t) => [Math.cos(t) * r, Math.sin(t) * r]);
const tube = (r1, r0, depth, n = 40) => strip(circle(r1, n), circle(r0, n), depth, true);
const disc = (r, depth, n = 32) => tube(r, 0.0001, depth, n);
const box = (w, h, d) => strip([[w / 2, -h / 2], [w / 2, h / 2]], [[-w / 2, -h / 2], [-w / 2, h / 2]], d, false);
const flip = (t) => { const o = []; for (let i = 0; i < t.length; i += 9) o.push(...t.slice(i, i + 3), ...t.slice(i + 6, i + 9), ...t.slice(i + 3, i + 6)); return o; };
function put(t, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0 }) {
  const m = turn(rx, ry, rz), o = new Array(t.length);
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i], t[i + 1], t[i + 2]];
    o[i] = m[0] * a + m[3] * b + m[6] * c + x; o[i + 1] = m[1] * a + m[4] * b + m[7] * c + y; o[i + 2] = m[2] * a + m[5] * b + m[8] * c + z;
  }
  return o;
}
function turn(rx, ry, rz) {
  const [a, b, c, d, e, f] = [Math.cos(rx), Math.sin(rx), Math.cos(ry), Math.sin(ry), Math.cos(rz), Math.sin(rz)];
  return [c * e, c * f, -d, b * d * e - a * f, b * d * f + a * e, b * c, a * d * e + b * f, a * d * f - b * e, a * c];
}
function torus(R, r, n = 48, k = 14) {
  const o = [], P = (i, j) => { const u = (i / n) * TAU, v = (j / k) * TAU; return [(R + r * Math.cos(v)) * Math.cos(u), (R + r * Math.cos(v)) * Math.sin(u), r * Math.sin(v)]; };
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const [a, b, c, d] = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]; o.push(...a, ...b, ...c, ...a, ...c, ...d); }
  return o;
}
function cog(teeth, r, depth) {
  const per = 8, n = teeth * per;
  const outer = ring(n, (t, i) => { const q = i % per; const h = q === 2 || q === 3 || q === 4 ? 0.16 : q === 1 || q === 5 ? 0.1 : 0; return [Math.cos(t) * (r + h), Math.sin(t) * (r + h)]; });
  const holes = [];
  for (let i = 0; i < 5; i++) { const t = (i / 5) * TAU; holes.push(...flip(put(disc(r * 0.17, depth * 1.001, 20), { x: Math.cos(t) * r * 0.58, y: Math.sin(t) * r * 0.58 }))); }
  return [...strip(outer, ring(n, (t) => [Math.cos(t) * r * 0.2, Math.sin(t) * r * 0.2]), depth, true), ...holes];
}
function roll() {
  // A rolled sheet of paper: seen at an angle the turns of the spiral show.
  const n = 150, a = [], b = [];
  for (let i = 0; i < n; i++) { const t = (i / (n - 1)) * TAU * 4.2, r = 0.1 + t * 0.0165; a.push([Math.cos(t) * (r + 0.017), Math.sin(t) * (r + 0.017)]); b.push([Math.cos(t) * (r - 0.017), Math.sin(t) * (r - 0.017)]); }
  const band = tube(0.57, 0.53, 0.16);
  return [...strip(a, b, 2.2, false), ...band];
}
const SOLIDS = {
  // words: a rolled note
  scroll: () => put(roll(), { rx: Math.PI / 2, rz: 0.5 }),
  // private data: a key
  key: () => put([
    ...torus(0.42, 0.115), ...put(torus(0.2, 0.05), { x: -0.62, ry: 0.9 }),
    ...put(disc(0.1, 1.35), { x: 1.08, ry: Math.PI / 2 }), ...put(disc(0.16, 0.12), { x: 0.52, ry: Math.PI / 2 }), ...put(disc(0.16, 0.12), { x: 0.72, ry: Math.PI / 2 }),
    ...put(box(0.13, 0.36, 0.13), { x: 1.62, y: -0.24 }), ...put(box(0.13, 0.26, 0.13), { x: 1.4, y: -0.2 }), ...put(box(0.1, 0.4, 0.13), { x: 1.2, y: -0.25 }),
  ], { x: -0.55 }),
  // code that runs: a clockwork
  gear: () => [...put(cog(16, 0.62, 0.24), { x: -0.28, y: 0.12 }), ...put(cog(10, 0.36, 0.3), { x: 0.72, y: -0.32, z: 0.05, rz: 0.2 }), ...put(disc(0.09, 0.9), { x: -0.28, y: 0.12 }), ...put(disc(0.08, 0.8), { x: 0.72, y: -0.32 }), ...put(box(1.75, 0.09, 0.05), { x: 0.2, y: -0.1, z: 0.36, rz: -0.42 })],
  // a way out: a pocket radio
  radio: () => [
    ...box(1.35, 1.0, 0.46), ...flip(box(1.25, 0.9, 0.36)),
    ...put(torus(0.25, 0.05), { x: -0.32, y: -0.08 }), ...put(disc(0.12, 0.22), { x: -0.32, y: -0.08 }),
    ...put(disc(0.105, 0.52), { x: 0.34, y: -0.28, ry: Math.PI / 2 }), ...put(disc(0.105, 0.52), { x: 0.34, y: -0.03, ry: Math.PI / 2 }),
    ...put(box(0.5, 0.22, 0.05), { x: 0.34, y: 0.28 }), ...put(tube(0.1, 0.06, 0.12), { x: 0.02, y: 0.28 }),
    ...put(disc(0.03, 1.3), { x: 0.86, y: 0.98, rx: Math.PI / 2, rz: -0.32 }), ...put(torus(0.055, 0.03), { x: 1.06, y: 1.6 }),
  ],
};
const CHANNEL = { words: [1, 0, 0], data: [0, 1, 0], machine: [0, 0, 1] };

const VS = `#version 300 es
in vec3 p; uniform mat3 turn; uniform vec3 at; uniform vec2 size; out float z;
void main(){ vec3 q = turn * p; z = q.z; vec2 px = at.xy + vec2(q.x, -q.y) * at.z;
  gl_Position = vec4(px / size * vec2(2., -2.) + vec2(-1., 1.), 0., 1.); }`;
const FS = `#version 300 es
precision highp float; in float z; uniform vec3 mat; out vec4 o;
void main(){ o = vec4(mat * (gl_FrontFacing ? z : -z), 0.); }`;
const VQ = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`;
// Pigments: what one unit of each material leaves of white light.
const FQ = `#version 300 es
precision highp float; uniform sampler2D t; out vec4 o;
void main(){ vec3 d = abs(texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb);
  d = 1.45 * d / (1. + .55 * d);
  vec3 a = d.r * vec3(.10, .92, 2.9) + d.g * vec3(2.3, .52, 1.55) + d.b * vec3(2.25, 1.35, .30);
  o = vec4(exp(-a), 1.); }`;

export class XRay {
  /** Returns null when this browser cannot do it; callers draw outlines instead. */
  static make() { try { return new XRay(); } catch { return null; } }
  constructor() {
    const c = this.canvas = document.createElement('canvas');
    const gl = this.gl = c.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true, alpha: false });
    if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) throw new Error('no float targets');
    const prog = (v, f) => {
      const p = gl.createProgram();
      for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
      gl.linkProgram(p);
      return p;
    };
    this.solid = prog(VS, FS); this.film = prog(VQ, FQ);
    this.u = Object.fromEntries(['turn', 'at', 'size', 'mat'].map((n) => [n, gl.getUniformLocation(this.solid, n)]));
    this.tex = gl.createTexture(); this.fbo = gl.createFramebuffer(); this.none = gl.createVertexArray();
    this.mesh = {};
    for (const [k, f] of Object.entries(SOLIDS)) {
      const d = new Float32Array(f()), vao = gl.createVertexArray();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(this.solid, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
      this.mesh[k] = { vao, n: d.length / 3 };
    }
    this.w = this.h = 0;
    c.addEventListener('webglcontextlost', () => { this.lost = true; });
  }
  /** items: {object, material, x, y, size, rx, ry, rz} in CSS pixels. */
  draw(target, items, w, h, dpr = Math.min(2, window.devicePixelRatio || 1)) {
    if (this.lost) return false;
    const gl = this.gl, W = Math.max(1, Math.round(w * dpr)), H = Math.max(1, Math.round(h * dpr));
    if (W > this.w || H > this.h) {
      this.w = Math.max(W, this.w); this.h = Math.max(H, this.h);
      this.canvas.width = this.w; this.canvas.height = this.h;
      gl.bindTexture(gl.TEXTURE_2D, this.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, this.w, this.h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.lost = true; return false; }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, W, H); gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.disable(gl.CULL_FACE); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.solid);
    gl.uniform2f(this.u.size, W, H);
    for (const it of items) {
      const m = this.mesh[it.object];
      if (!m) continue;
      gl.uniformMatrix3fv(this.u.turn, false, turn(it.rx ?? 0.5, it.ry ?? 0.4, it.rz ?? 0));
      gl.uniform3f(this.u.at, it.x * dpr, it.y * dpr, it.size * dpr);
      gl.uniform3fv(this.u.mat, CHANNEL[it.material].map((v) => v * (it.strength ?? 1)));
      gl.bindVertexArray(m.vao); gl.drawArrays(gl.TRIANGLES, 0, m.n);
    }
    gl.disable(gl.BLEND); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.useProgram(this.film); gl.bindVertexArray(this.none); gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (target.width !== W || target.height !== H) { target.width = W; target.height = H; }
    const ctx = target.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(this.canvas, 0, this.h - H, W, H, 0, 0, W, H);
    return true;
  }
}

/** Flat outlines for browsers without WebGL2. Same shapes, same meaning. */
const FLAT = {
  scroll: 'M4 9c0-3 2-5 5-5h15v17c0 4-2 7-6 7H7c4 0 5-3 5-6V9c0-3-1-5-4-5s-4 2-4 5v3h8M15 11h6M15 16h6',
  key: 'M10 10a6 6 0 1 0 0 .1M14 14l13 13M22 22l4-4M18 18l3-3',
  gear: 'M16 10a6 6 0 1 0 .1 0M16 3v4M16 25v4M3 16h4M25 16h4M7 7l3 3M22 22l3 3M25 7l-3 3M10 22l-3 3',
  radio: 'M4 13h22v14H4zM11 20m-3 0a3 3 0 1 0 6 0a3 3 0 1 0-6 0M18 18h5M18 22h5M22 13l4-10',
};
const INK = { words: '#b95300', data: '#17752f', machine: '#2340a6' };
export function drawFlat(target, items, w, h, dpr = Math.min(2, window.devicePixelRatio || 1)) {
  target.width = w * dpr; target.height = h * dpr;
  const c = target.getContext('2d');
  c.scale(dpr, dpr);
  for (const it of items) {
    c.save(); const s = (it.size * 2.2) / 32;
    c.translate(it.x - 16 * s, it.y - 16 * s); c.scale(s, s);
    c.strokeStyle = INK[it.material]; c.lineWidth = 1.6; c.lineJoin = c.lineCap = 'round';
    c.stroke(new Path2D(FLAT[it.object])); c.restore();
  }
}
