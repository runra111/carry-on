// Turning facts into paths: how something gets in, what it can reach, how it
// leaves, and the smallest set of lines whose removal breaks every path.

export class Graph {
  constructor() { this.nodes = new Map(); this.edges = new Map(); this.paths = []; this.sigs = new Set(); }
  node(n) { if (!this.nodes.has(n.id)) this.nodes.set(n.id, n); return n.id; }
  edge(from, to, kind, why, at) {
    const id = `${from}>${to}`;
    const old = this.edges.get(id);
    if (!old) this.edges.set(id, { id, from, to, kind, why, ...at });
    else if (old.kind === 'open' && kind === 'wired') Object.assign(old, { kind, why }, at);
    return id;
  }
  path(all, grade) {
    const steps = all.filter((s, i) => all.findIndex((x) => x.id === s.id) === i);
    const nodes = steps.map((s) => s.id);
    const sig = nodes.join('|');
    if (this.sigs.has(sig) || this.paths.length >= 240) return;
    this.sigs.add(sig);
    const edges = [];
    for (let i = 1; i < steps.length; i++) edges.push(this.edge(steps[i - 1].id, steps[i].id, steps[i].kind || 'wired', steps[i].why, steps[i].at));
    this.paths.push({ nodes, edges, grade });
  }
}

/** Paths still open after some nodes have been taken away. */
export const remaining = (paths, removed) => paths.filter((p) => !p.nodes.some((n) => removed.has(n)));

/**
 * The smallest set of removable nodes that touches every path. Exact up to four
 * nodes, then greedy. Ties go to the earliest step, since stopping a path where
 * it starts leaves nothing half-running.
 */
export function smallestCut(paths, nodes) {
  if (!paths.length) return [];
  const can = [...nodes.values()].filter((n) => n.removable && paths.some((p) => p.nodes.includes(n.id)));
  const rank = { entry: 0, script: 1, data: 2, handoff: 3, out: 4 };
  const cover = new Map(can.map((n) => [n.id, paths.map((p, i) => (p.nodes.includes(n.id) ? i : -1)).filter((i) => i >= 0)]));
  // Nodes covering exactly the same paths are interchangeable; keep one.
  const seen = new Map();
  can.sort((a, b) => rank[a.type] - rank[b.type]);
  for (const n of can) { const k = cover.get(n.id).join(); if (!seen.has(k)) seen.set(k, n.id); }
  let ids = [...seen.values()].sort((a, b) => cover.get(b).length - cover.get(a).length).slice(0, 40);
  const search = (left, k, from) => {
    if (!left.size) return [];
    if (!k) return null;
    for (let i = from; i < ids.length; i++) {
      const c = cover.get(ids[i]).filter((x) => left.has(x));
      if (c.length * k < left.size) continue;
      const next = new Set(left);
      c.forEach((x) => next.delete(x));
      const r = search(next, k - 1, i + 1);
      if (r) return [ids[i], ...r];
    }
    return null;
  };
  const all = new Set(paths.map((_, i) => i));
  for (let k = 1; k <= 4; k++) { const r = search(all, k, 0); if (r) return r; }
  const cut = [];
  while (all.size) {
    let best = null, n = 0;
    for (const id of ids) { const c = cover.get(id).filter((x) => all.has(x)).length; if (c > n) { n = c; best = id; } }
    if (!best) break;
    cut.push(best);
    cover.get(best).forEach((x) => all.delete(x));
  }
  return cut;
}
