/**
 * Clean-room dagre-compatible adapter for Stratum (Blood WASM).
 *
 * Usage:
 *   import { initStratum } from "stratum-layout";
 *   import dagre from "stratum-layout/dagre";
 *
 *   await initStratum();
 *   const g = new dagre.graphlib.Graph();
 *   g.setGraph({ rankdir: "LR", nodesep: 20, ranksep: 40 });
 *   g.setNode("a", { width: 100, height: 40 });
 *   g.setNode("b", { width: 100, height: 40 });
 *   g.setEdge("a", "b");
 *   dagre.layout(g);
 *   // g.node("a") -> { width: 100, height: 40, x: ..., y: ... } (center-origin, matching dagre)
 */

import { initStratum, layout as stratumLayout, layoutCompound } from "./index.mjs";
import { borderPath } from "./borders.mjs";

const RANKDIR_MAP = {
  TB: "DOWN",
  BT: "UP",
  LR: "RIGHT",
  RL: "LEFT",
};

function edgeKey(v, w, name) {
  return name != null ? `${v}\0${w}\0${name}` : `${v}\0${w}`;
}

/**
 * Lightweight clean-room `graphlib.Graph` compatible container.
 */
export class Graph {
  constructor(opts = {}) {
    this._directed = opts.directed !== false;
    this._multigraph = Boolean(opts.multigraph);
    this._compound = Boolean(opts.compound);
    this._graphLabel = {};
    this._defaultNodeLabelFn = () => ({});
    this._defaultEdgeLabelFn = () => ({});
    this._nodes = new Map();
    this._edges = new Map();
    this._edgeObjs = new Map();
    this._parents = new Map();
  }

  isDirected() {
    return this._directed;
  }

  isMultigraph() {
    return this._multigraph;
  }

  isCompound() {
    return this._compound;
  }

  setGraph(label) {
    this._graphLabel = label ?? {};
    return this;
  }

  graph() {
    return this._graphLabel;
  }

  setDefaultNodeLabel(newDefault) {
    this._defaultNodeLabelFn = typeof newDefault === "function" ? newDefault : () => newDefault;
    return this;
  }

  setDefaultEdgeLabel(newDefault) {
    this._defaultEdgeLabelFn = typeof newDefault === "function" ? newDefault : () => newDefault;
    return this;
  }

  setNode(v, value) {
    const id = String(v);
    if (arguments.length > 1) {
      this._nodes.set(id, value);
    } else if (!this._nodes.has(id)) {
      this._nodes.set(id, this._defaultNodeLabelFn(id));
    }
    return this;
  }

  node(v) {
    return this._nodes.get(String(v));
  }

  hasNode(v) {
    return this._nodes.has(String(v));
  }

  removeNode(v) {
    const id = String(v);
    this._nodes.delete(id);
    this._parents.delete(id);
    for (const [k, obj] of this._edgeObjs.entries()) {
      if (obj.v === id || obj.w === id) {
        this._edgeObjs.delete(k);
        this._edges.delete(k);
      }
    }
    return this;
  }

  nodes() {
    return Array.from(this._nodes.keys());
  }

  nodeCount() {
    return this._nodes.size;
  }

  setParent(v, parent) {
    if (!this._compound) {
      throw new Error("Cannot set parent in a non-compound graph");
    }
    const vid = String(v);
    if (!this._nodes.has(vid)) this.setNode(vid);
    if (parent == null) {
      this._parents.delete(vid);
    } else {
      const pid = String(parent);
      if (!this._nodes.has(pid)) this.setNode(pid);
      this._parents.set(vid, pid);
    }
    return this;
  }

  parent(v) {
    return this._parents.get(String(v));
  }

  children(v) {
    if (v == null) {
      return this.nodes().filter((id) => !this._parents.has(id));
    }
    const pid = String(v);
    return this.nodes().filter((id) => this._parents.get(id) === pid);
  }

  setEdge(v, w, value, name) {
    let src, tgt, val, edgeName;
    if (typeof v === "object" && v !== null) {
      src = String(v.v);
      tgt = String(v.w);
      edgeName = v.name != null ? String(v.name) : undefined;
      val = w !== undefined ? w : this._defaultEdgeLabelFn(src, tgt, edgeName);
    } else {
      src = String(v);
      tgt = String(w);
      edgeName = name != null ? String(name) : undefined;
      val = arguments.length > 2 ? value : this._defaultEdgeLabelFn(src, tgt, edgeName);
    }
    if (!this._nodes.has(src)) this.setNode(src);
    if (!this._nodes.has(tgt)) this.setNode(tgt);
    const k = edgeKey(src, tgt, edgeName);
    // Without a new label, an edge that is already there keeps the one it has.
    const hasValue = typeof v === "object" && v !== null ? w !== undefined : arguments.length > 2;
    if (!hasValue && this._edges.has(k)) return this;
    const obj = edgeName !== undefined ? { v: src, w: tgt, name: edgeName } : { v: src, w: tgt };
    this._edgeObjs.set(k, obj);
    this._edges.set(k, val);
    return this;
  }

  edge(v, w, name) {
    if (typeof v === "object" && v !== null) {
      return this._edges.get(edgeKey(String(v.v), String(v.w), v.name != null ? String(v.name) : undefined));
    }
    return this._edges.get(edgeKey(String(v), String(w), name != null ? String(name) : undefined));
  }

  edges() {
    return Array.from(this._edgeObjs.values());
  }

  edgeCount() {
    return this._edges.size;
  }
}

export const graphlib = { Graph };

/**
 * Lay out a dagre-compatible `Graph` in place using Stratum's Blood WASM engine.
 * Writes center-origin `x`, `y` onto each node label and `points` onto each edge label. An edge
 * label with a `width` or `height` gets room between the layers, and a center-origin `x`, `y`.
 */
export function layout(g, opts = {}) {
  const nodeIds = g.nodes();
  const gl = g.graph() ?? {};
  if (nodeIds.length === 0) {
    gl.width = 0;
    gl.height = 0;
    return g;
  }

  const rankdir = String(gl.rankdir ?? opts.rankdir ?? "TB").toUpperCase();
  const direction = RANKDIR_MAP[rankdir] ?? "DOWN";
  const nodesep = Number(gl.nodesep ?? opts.nodesep ?? 50);
  const ranksep = Number(gl.ranksep ?? opts.ranksep ?? 50);
  const marginx = Number(gl.marginx ?? opts.marginx ?? 0);
  const marginy = Number(gl.marginy ?? opts.marginy ?? 0);
  const ranker = String(gl.ranker ?? opts.ranker ?? "").toLowerCase();
  const layering = ranker.includes("simplex") ? "NETWORK_SIMPLEX" : "LONGEST_PATH";

  const hasParents = g.isCompound() && nodeIds.some((id) => g.parent(id) != null);
  const genericNodes = nodeIds.map((id) => {
    const lbl = g.node(id) ?? {};
    const entry = {
      id,
      width: Number(lbl.width ?? 0),
      height: Number(lbl.height ?? 0),
    };
    if (hasParents) {
      const p = g.parent(id);
      if (p != null) entry.parentId = p;
    }
    return entry;
  });

  const edgeObjs = g.edges();
  const genericEdges = edgeObjs.map((e, idx) => {
    const lbl = g.edge(e) ?? {};
    const entry = { id: `e${idx}`, source: e.v, target: e.w };
    if (lbl.width > 0 || lbl.height > 0) {
      entry.labelWidth = Number(lbl.width ?? 0);
      entry.labelHeight = Number(lbl.height ?? 0);
    }
    return entry;
  });

  const stratumOpts = {
    direction,
    layering,
    spacingNodeNode: nodesep,
    spacingBetweenLayers: ranksep,
    padding: Math.max(marginx, marginy),
    ...opts,
  };

  const res = hasParents
    ? layoutCompound(genericNodes, genericEdges, { ...stratumOpts, parentKey: "parentId", relativeChildren: false })
    : stratumLayout(genericNodes, genericEdges, stratumOpts);

  const posById = new Map(res.nodes.map((n) => [n.id, n]));
  for (const id of nodeIds) {
    const p = posById.get(id);
    const lbl = g.node(id) ?? {};
    // dagre uses center-origin coordinates
    lbl.x = p.x + p.width * 0.5;
    lbl.y = p.y + p.height * 0.5;
    lbl.width = p.width;
    lbl.height = p.height;
    g.setNode(id, lbl);
  }

  for (let idx = 0; idx < edgeObjs.length; idx++) {
    const e = edgeObjs[idx];
    const re = res.edges[idx];
    const sn = posById.get(e.v);
    const tn = posById.get(e.w);
    const lbl = g.edge(e) ?? {};
    const points = borderPath(re, sn, tn).map((p) => ({ x: p[0], y: p[1] }));
    // dagre gives three points or more, and renderers such as dagre-d3 count on the inner ones.
    if (points.length === 2) {
      const [a, b] = points;
      points.splice(1, 0, { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 });
    }
    lbl.points = points;
    if (re.labelPosition) {
      lbl.x = re.labelPosition.cx;
      lbl.y = re.labelPosition.cy;
    }
    g.setEdge(e, lbl);
  }

  gl.width = res.width;
  gl.height = res.height;
  g.setGraph(gl);
  return g;
}

export { initStratum };
export default { graphlib, layout, initStratum };
