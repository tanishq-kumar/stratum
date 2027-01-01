// Small helpers for laid out graphs: { nodes, edges } as Stratum returns them.
export const byId = (r) => new Map(r.nodes.map((n) => [n.id, n]));
const parentOf = (n) => n.parentId ?? n.parent_id ?? null;
export const parents = (r) => new Set(r.nodes.map(parentOf).filter(Boolean));
const middle = (n) => [n.x + n.width / 2, n.y + n.height / 2];

/** The part of the line from a to b that lies inside a box, as [from, to] in 0..1, or null. */
export function inside(a, b, n) {
  let lo = 0;
  let hi = 1;
  for (const [k, from, size] of [[0, n.x, n.width], [1, n.y, n.height]]) {
    const d = b[k] - a[k];
    const p = from + 0.01;
    const q = from + size - 0.01;
    if (Math.abs(d) < 1e-9) {
      if (a[k] <= p || a[k] >= q) return null;
    } else {
      const u = (p - a[k]) / d;
      const v = (q - a[k]) / d;
      lo = Math.max(lo, Math.min(u, v));
      hi = Math.min(hi, Math.max(u, v));
    }
  }
  return lo < hi ? [lo, hi] : null;
}

/** Cuts off the start of a path that lies inside its own box. */
function leave(path, n) {
  let last = -1;
  let at = 0;
  for (let i = 0; i + 1 < path.length; i++) {
    const hit = inside(path[i], path[i + 1], n);
    if (hit) [last, at] = [i, hit[1]];
  }
  if (last < 0) return path;
  const [a, b] = [path[last], path[last + 1]];
  return [[a[0] + (b[0] - a[0]) * at, a[1] + (b[1] - a[1]) * at], ...path.slice(last + 1)];
}

/** The visible path of an edge, from the border of its source to the border of its target. */
export function edgePath(e, nodes) {
  const s = nodes.get(e.source);
  const t = nodes.get(e.target);
  let path = [e.sourcePoint ?? middle(s), ...e.bends, e.targetPoint ?? middle(t)];
  if (!e.sourcePoint) path = leave(path, s);
  if (!e.targetPoint) path = leave(path.toReversed(), t).toReversed();
  return path;
}

/** Ids of the edges that run through a node or container they do not belong to. */
export function cutEdges(r) {
  const nodes = byId(r);
  const family = (id) => {
    const out = new Set();
    for (let n = nodes.get(id); n; n = nodes.get(parentOf(n))) out.add(n.id);
    return out;
  };
  const cut = new Set();
  for (const e of r.edges) {
    if (e.source === e.target) continue;
    const own = family(e.source).union(family(e.target));
    const path = edgePath(e, nodes);
    if (r.nodes.some((n) => !own.has(n.id) && path.some((p, i) => i > 0 && inside(path[i - 1], p, n)))) cut.add(e.id);
  }
  return cut;
}

/** Pairs of nodes that share a layer before and after, and changed places. */
export function swapped(before, after, vertical) {
  const [flow, cross, size] = vertical ? ["y", "x", "height"] : ["x", "y", "width"];
  const old = byId(before);
  const layer = (n) => Math.round((n[flow] + n[size] / 2) * 10);
  const both = after.nodes.filter((n) => old.has(n.id));
  const ids = new Set();
  let pairs = 0;
  for (let i = 0; i < both.length; i++) {
    for (let j = 0; j < i; j++) {
      const [a, b] = [both[i], both[j]];
      const [p, q] = [old.get(a.id), old.get(b.id)];
      if (layer(a) !== layer(b) || layer(p) !== layer(q)) continue;
      if (a[cross] < b[cross] !== p[cross] < q[cross]) {
        pairs++;
        ids.add(a.id).add(b.id);
      }
    }
  }
  return { pairs, ids };
}

/** The points along a curve that two points pull, without its ends. */
export const bezier = (p) => Array.from({ length: 23 }, (_, i) => {
  const t = (i + 1) / 24;
  const u = 1 - t;
  return [0, 1].map((k) => u ** 3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t ** 3 * p[3][k]);
});
/** With curved lines, two bends pull each edge from one end to the other. */
export function curves(r) {
  const nodes = byId(r);
  for (const e of r.edges) {
    if (e.bends.length === 2) e.bends = bezier([e.sourcePoint ?? middle(nodes.get(e.source)), ...e.bends, e.targetPoint ?? middle(nodes.get(e.target))]);
  }
}
