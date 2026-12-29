/**
 * Stratum JS/TS SDK — Drop-in WASM-powered layered graph layout for React Flow, JSON Canvas, and web apps.
 */

import {
  initStratum,
  layoutBuffers,
  layoutCompoundBuffers,
  layoutCompoundRoutedBuffers,
  parseConstraint,
  parseDirection,
  parseRouting,
  stratumVersion,
} from "./wasm.mjs";
import { coverLabels, labelSize, placeEdgeLabels } from "./labels.mjs";

export { initStratum, layoutBuffers, layoutCompoundBuffers, layoutCompoundRoutedBuffers, stratumVersion };

const PORT_SIDE_ALIASES = {
  N: "NORTH",
  TOP: "NORTH",
  NORTH: "NORTH",
  S: "SOUTH",
  BOTTOM: "SOUTH",
  SOUTH: "SOUTH",
  E: "EAST",
  RIGHT: "EAST",
  EAST: "EAST",
  W: "WEST",
  LEFT: "WEST",
  WEST: "WEST",
};

function parsePortSide(raw) {
  const key = String(raw ?? "EAST").trim().toUpperCase();
  const side = PORT_SIDE_ALIASES[key];
  if (!side) throw new Error(`unknown port side: ${raw}`);
  return side;
}

function resolveNodePorts(nodeX, nodeY, nodeW, nodeH, rawPorts) {
  if (!rawPorts || rawPorts.length === 0) return [];
  const parsed = rawPorts.map((p) => ({
    id: String(p.id),
    side: parsePortSide(p.side),
    offset: p.offset != null ? Number(p.offset) : null,
  }));
  const bySide = { NORTH: [], SOUTH: [], EAST: [], WEST: [] };
  for (const spec of parsed) bySide[spec.side].push(spec);

  const resolved = new Map();
  for (const side of ["NORTH", "SOUTH", "EAST", "WEST"]) {
    const specs = bySide[side];
    const count = specs.length;
    if (count === 0) continue;
    const span = side === "NORTH" || side === "SOUTH" ? nodeW : nodeH;
    for (let idx = 0; idx < count; idx++) {
      const spec = specs[idx];
      const pos = spec.offset != null ? spec.offset : (span * (idx + 1)) / (count + 1);
      const clamped = Math.max(0, Math.min(span, pos));
      let px, py;
      if (side === "NORTH") {
        px = nodeX + clamped;
        py = nodeY;
      } else if (side === "SOUTH") {
        px = nodeX + clamped;
        py = nodeY + nodeH;
      } else if (side === "EAST") {
        px = nodeX + nodeW;
        py = nodeY + clamped;
      } else {
        px = nodeX;
        py = nodeY + clamped;
      }
      resolved.set(spec.id, { id: spec.id, side, x: px, y: py });
    }
  }
  return parsed.map((spec) => resolved.get(spec.id));
}

// Codes of the sides in the core. 0 means no port.
const PORT_SIDE_CODES = { NORTH: 1, SOUTH: 2, EAST: 3, WEST: 4 };

const edgePortIds = (e) => [e.sourcePort ?? e.sourceHandle, e.targetPort ?? e.targetHandle];

// Side codes and offsets of the ports at both ends of every edge, or null if there are none. A node in
// `grows` gets its size from the layout, so a port there without an offset is given as a share of its
// side, which the core takes as a negative number.
function edgePortSpecs(nodes, edges, edgeSrc, edgeTgt, widths, heights, grows = null) {
  if (!nodes.some((n) => n.ports?.length > 0)) return null;
  const byNode = nodes.map((n, i) => {
    if (!grows?.has(i)) {
      const ports = resolveNodePorts(0, 0, widths[i], heights[i], n.ports);
      return new Map(ports.map((p) => [p.id, p]));
    }
    const given = new Map((n.ports ?? []).map((p) => [String(p.id), p.offset]));
    const ports = resolveNodePorts(0, 0, 1, 1, n.ports).map((p) => {
      const at = given.get(p.id) != null ? Math.max(0, Number(given.get(p.id))) : -(p.side === "NORTH" || p.side === "SOUTH" ? p.x : p.y);
      return [p.id, { side: p.side, x: at, y: at }];
    });
    return new Map(ports);
  });
  const sides = new Uint8Array(2 * edges.length);
  const offsets = new Float64Array(2 * edges.length);
  edges.forEach((edge, i) => {
    edgePortIds(edge).forEach((id, end) => {
      const port = id != null ? byNode[end === 0 ? edgeSrc[i] : edgeTgt[i]]?.get(String(id)) : null;
      if (!port) return;
      sides[2 * i + end] = PORT_SIDE_CODES[port.side];
      offsets[2 * i + end] = port.side === "NORTH" || port.side === "SOUTH" ? port.x : port.y;
    });
  });
  return sides.some((s) => s > 0) ? { sides, offsets } : null;
}

// The middle of each node across the flow in a previous layout, or NaN for a new node.
function previousMiddles(previous, ids, vertical) {
  const [axis, sizeKey] = vertical ? ["x", "width"] : ["y", "height"];
  const middles = new Map();
  const nodes = Array.isArray(previous) ? previous : previous.nodes;
  if (!Array.isArray(nodes)) throw new Error("previous must be a layout result or a list of nodes");
  for (const node of nodes) {
    // React Flow nodes keep their place in `position` and their size in `measured`.
    const at = (node.position ?? node)[axis];
    const size = (node.measured ?? node)[sizeKey];
    if (at != null) middles.set(String(node.id), Number(at) + Number(size ?? 0) * 0.5);
  }
  return Float64Array.from(ids, (id) => middles.get(id) ?? NaN);
}

// Sizes that are not finite numbers from 0 on count as 0, as in the core.
function nodeSize(raw, fallback) {
  const size = Number(raw ?? fallback);
  return Number.isFinite(size) && size >= 0 ? size : 0;
}

/**
 * High-level graph layout returning positioned nodes and routed edges.
 */
export function layout(nodes, edges, options = {}) {
  if (!nodes || nodes.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 };
  }

  const n = nodes.length;
  const m = edges.length;
  const widths = new Float64Array(n);
  const heights = new Float64Array(n);
  const constraints = new Uint8Array(n);
  let hasConstraints = false;

  const idToIdx = new Map();
  const ids = new Array(n);

  for (let i = 0; i < n; i++) {
    const node = nodes[i];
    const sid = String(node.id);
    if (idToIdx.has(sid)) throw new Error(`duplicate node id: ${sid}`);
    idToIdx.set(sid, i);
    ids[i] = sid;
    widths[i] = nodeSize(node.width, 100);
    heights[i] = nodeSize(node.height, 40);
    const lc = parseConstraint(node.layerConstraint ?? node.layer_constraint);
    constraints[i] = lc;
    if (lc !== 0) hasConstraints = true;
  }

  const edgeSrc = new Uint32Array(m);
  const edgeTgt = new Uint32Array(m);
  const edgeIds = new Array(m);
  const labelSizes = new Array(m).fill(null);
  let hasLabels = false;

  for (let i = 0; i < m; i++) {
    const e = edges[i];
    const s = idToIdx.get(String(e.source));
    const t = idToIdx.get(String(e.target));
    if (s === undefined) throw new Error(`unknown source node id: ${e.source}`);
    if (t === undefined) throw new Error(`unknown target node id: ${e.target}`);
    edgeSrc[i] = s;
    edgeTgt[i] = t;
    edgeIds[i] = String(e.id ?? `e${i}`);
    labelSizes[i] = labelSize(e.label, e.label_width ?? e.labelWidth, e.label_height ?? e.labelHeight);
    if (labelSizes[i]) hasLabels = true;
  }

  const direction = parseDirection(options.direction ?? "RIGHT");
  const vertical = direction === 2 || direction === 3;
  const ports = edgePortSpecs(nodes, edges, edgeSrc, edgeTgt, widths, heights);
  const res = layoutBuffers(widths, heights, edgeSrc, edgeTgt, {
    ...options,
    previousMiddles: options.previous ? previousMiddles(options.previous, ids, vertical) : null,
    portSides: ports?.sides ?? null,
    portOffsets: ports?.offsets ?? null,
    constraints: hasConstraints ? constraints : null,
    labelWidths: hasLabels ? Float64Array.from(labelSizes, (s) => s?.[0] ?? 0) : null,
    labelHeights: hasLabels ? Float64Array.from(labelSizes, (s) => s?.[1] ?? 0) : null,
  });

  const [ox, oy] = options.offset ?? [0, 0];
  const outNodes = new Array(n);
  let hasAnyPorts = false;
  const nodePortMaps = new Array(n);
  for (let i = 0; i < n; i++) {
    const nx = res.x[i] + ox;
    const ny = res.y[i] + oy;
    const entry = {
      id: ids[i],
      x: nx,
      y: ny,
      width: widths[i],
      height: heights[i],
    };
    const rawPorts = nodes[i].ports;
    if (rawPorts && rawPorts.length > 0) {
      hasAnyPorts = true;
      const resolved = resolveNodePorts(nx, ny, widths[i], heights[i], rawPorts);
      entry.ports = resolved;
      nodePortMaps[i] = new Map(resolved.map((p) => [p.id, p]));
    }
    outNodes[i] = entry;
  }

  const center = (i) => [outNodes[i].x + outNodes[i].width * 0.5, outNodes[i].y + outNodes[i].height * 0.5];

  const outEdges = new Array(m);
  const labels = [];
  const labeled = [];
  for (let i = 0; i < m; i++) {
    const start = res.bendStart[i];
    const len = res.bendLen[i];
    let bends = new Array(len);
    for (let k = 0; k < len; k++) {
      bends[k] = [res.bendX[start + k] + ox, res.bendY[start + k] + oy];
    }
    const edgeOut = {
      id: edgeIds[i],
      source: ids[edgeSrc[i]],
      target: ids[edgeTgt[i]],
      bends,
    };
    if (hasAnyPorts) {
      const [srcPortId, tgtPortId] = edgePortIds(edges[i]);
      const srcPort = srcPortId != null ? nodePortMaps[edgeSrc[i]]?.get(String(srcPortId)) ?? null : null;
      const tgtPort = tgtPortId != null ? nodePortMaps[edgeTgt[i]]?.get(String(tgtPortId)) ?? null : null;
      if (srcPort || tgtPort) {
        // The bends already lead from port to port.
        if (srcPort) edgeOut.sourcePoint = [srcPort.x, srcPort.y];
        if (tgtPort) edgeOut.targetPoint = [tgtPort.x, tgtPort.y];
      }
    }
    if (labelSizes[i]) {
      const [lw, lh] = labelSizes[i];
      const polyline = [
        edgeOut.sourcePoint ?? center(edgeSrc[i]),
        ...edgeOut.bends,
        edgeOut.targetPoint ?? center(edgeTgt[i]),
      ];
      const shift = vertical ? oy : ox;
      const lo = res.labelLo[i];
      const hi = res.labelHi[i];
      const gap = hi > lo ? [lo + shift, hi + shift] : null;
      labels.push({ polyline, width: lw, height: lh, gap });
      labeled.push(edgeOut);
    }
    outEdges[i] = edgeOut;
  }

  let { width, height } = res;
  if (hasLabels) {
    const boxes = outNodes.map((p) => [p.x, p.y, p.width, p.height]);
    placeEdgeLabels(labels, boxes, { vertical }).forEach((box, i) => {
      labeled[i].labelPosition = box;
    });
    const padding = Number(options.padding ?? 12.0);
    const usable = Number.isFinite(padding) && padding >= 0 ? padding : 12.0;
    [width, height] = coverLabels(outNodes, outEdges, [width, height], [ox, oy], usable);
  }

  return { nodes: outNodes, edges: outEdges, width, height };
}

// The size a node asks for. For a container `measured` is the outcome of the layout before, not a size
// it needs, so the container can get smaller again.
function resolveReactFlowSize(node, defaultW, defaultH, isContainer) {
  if (!isContainer && node.measured && node.measured.width != null && node.measured.height != null) {
    return [Number(node.measured.width), Number(node.measured.height)];
  }
  if (node.width != null && node.height != null) {
    return [Number(node.width), Number(node.height)];
  }
  if (node.style && node.style.width != null && node.style.height != null) {
    return [Number(node.style.width), Number(node.style.height)];
  }
  return [defaultW, defaultH];
}

/**
 * Nested container layout. With orthogonal routing every edge gets a route that crosses container
 * borders but never passes through an unrelated node or container: `sourcePoint` and `targetPoint`
 * are on the borders of its two nodes and `bends` are the turns between them, in absolute canvas
 * coordinates. An edge label gets its place in `labelPosition`, in the same coordinates. Edges with a
 * `sourcePort` or `targetPort` start and end at that port. The `ports` of a node are in the same
 * coordinates as its `x` and `y`, so relative to its parent with `relativeChildren`.
 */
export function layoutCompound(nodes, edges, options = {}) {
  if (!nodes || nodes.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0 };
  }
  const parentKey = options.parentKey ?? "parentId";
  const relativeChildren = options.relativeChildren ?? false;
  const n = nodes.length;
  const m = edges.length;
  const widths = new Float64Array(n);
  const heights = new Float64Array(n);
  const parentIdx = new Int32Array(n).fill(-1);
  const idToIdx = new Map();
  const ids = new Array(n);

  for (let i = 0; i < n; i++) {
    const sid = String(nodes[i].id);
    if (idToIdx.has(sid)) throw new Error(`duplicate node id: ${sid}`);
    idToIdx.set(sid, i);
    ids[i] = sid;
    widths[i] = Number(nodes[i].width ?? 100);
    heights[i] = Number(nodes[i].height ?? 40);
  }
  for (let i = 0; i < n; i++) {
    const pid = nodes[i][parentKey];
    if (pid != null && idToIdx.has(String(pid)) && idToIdx.get(String(pid)) !== i) {
      parentIdx[i] = idToIdx.get(String(pid));
    }
  }

  const edgeSrc = new Uint32Array(m);
  const edgeTgt = new Uint32Array(m);
  const labelSizes = edges.map((e) =>
    labelSize(e.label, e.label_width ?? e.labelWidth, e.label_height ?? e.labelHeight),
  );
  const hasLabels = labelSizes.some((s) => s);
  for (let i = 0; i < m; i++) {
    const s = idToIdx.get(String(edges[i].source));
    const t = idToIdx.get(String(edges[i].target));
    if (s === undefined) throw new Error(`unknown source node id: ${edges[i].source}`);
    if (t === undefined) throw new Error(`unknown target node id: ${edges[i].target}`);
    edgeSrc[i] = s;
    edgeTgt[i] = t;
  }

  const containers = new Set(parentIdx);
  const ports = edgePortSpecs(nodes, edges, edgeSrc, edgeTgt, widths, heights, containers);
  const res = layoutCompoundRoutedBuffers(widths, heights, parentIdx, edgeSrc, edgeTgt, {
    ...options,
    labelWidths: hasLabels ? Float64Array.from(labelSizes, (s) => s?.[0] ?? 0) : null,
    labelHeights: hasLabels ? Float64Array.from(labelSizes, (s) => s?.[1] ?? 0) : null,
    portSides: ports?.sides ?? null,
    portOffsets: ports?.offsets ?? null,
  });
  const [ox, oy] = options.offset ?? [0, 0];
  const outNodes = new Array(n);
  const portMaps = new Array(n);
  for (let i = 0; i < n; i++) {
    outNodes[i] = {
      id: ids[i],
      x: res.x[i] + ox,
      y: res.y[i] + oy,
      width: res.width[i],
      height: res.height[i],
    };
    if (nodes[i].ports?.length > 0) {
      const { x, y, width, height } = outNodes[i];
      outNodes[i].ports = resolveNodePorts(x, y, width, height, nodes[i].ports);
      portMaps[i] = new Map(outNodes[i].ports.map((p) => [p.id, p]));
    }
  }
  const orthogonal = parseRouting(options.edgeRouting ?? options.edge_routing ?? "ORTHOGONAL") === 0;
  const outEdges = edges.map((e, idx) => {
    const points = [];
    const start = res.bendStart[idx];
    for (let k = start; k < start + res.bendLen[idx]; k++) {
      points.push([res.bendX[k] + ox, res.bendY[k] + oy]);
    }
    const out = {
      id: String(e.id ?? `e${idx}`),
      source: String(e.source),
      target: String(e.target),
      bends: points,
    };
    if (orthogonal && points.length > 0) {
      out.bends = points.slice(1, -1);
      out.sourcePoint = points[0];
      out.targetPoint = points[points.length - 1];
    }
    if (ports) {
      const [from, to] = edgePortIds(e);
      const start = from != null ? portMaps[edgeSrc[idx]]?.get(String(from)) : null;
      const end = to != null ? portMaps[edgeTgt[idx]]?.get(String(to)) : null;
      if (start) out.sourcePoint = [start.x, start.y];
      if (end) out.targetPoint = [end.x, end.y];
    }
    return out;
  });

  let [width, height] = [res.totalWidth, res.totalHeight];
  if (hasLabels) {
    const direction = parseDirection(options.direction ?? "RIGHT");
    const vertical = direction === 2 || direction === 3;
    const labels = nestedLabels(outNodes, outEdges, labelSizes, res.labelRoom, parentIdx, edgeSrc, edgeTgt, vertical, [ox, oy]);
    const placed = placeEdgeLabels(labels, [], { vertical });
    let k = 0;
    outEdges.forEach((e, i) => {
      if (labelSizes[i]) e.labelPosition = placed[k++];
    });
    const padding = Number(options.padding ?? 12.0);
    const usable = Number.isFinite(padding) && padding >= 0 ? padding : 12.0;
    [width, height] = coverLabels(outNodes, outEdges, [width, height], [ox, oy], usable);
  }
  if (relativeChildren) {
    for (let i = 0; i < n; i++) {
      const pi = parentIdx[i];
      if (pi < 0) continue;
      outNodes[i].x = res.x[i] - res.x[pi];
      outNodes[i].y = res.y[i] - res.y[pi];
      if (outNodes[i].ports) {
        const { x, y, width, height } = outNodes[i];
        outNodes[i].ports = resolveNodePorts(x, y, width, height, nodes[i].ports);
      }
    }
  }
  return { nodes: outNodes, edges: outEdges, width, height };
}

// The labels of a graph with containers, for `placeEdgeLabels`. Nothing else is in the gap of a label.
// A label without one stays clear of every box, except the containers around its whole edge.
function nestedLabels(nodes, edges, sizes, room, parentIdx, edgeSrc, edgeTgt, vertical, [ox, oy]) {
  const [flow, across] = vertical ? [oy, ox] : [ox, oy];
  const center = (p) => [p.x + p.width * 0.5, p.y + p.height * 0.5];
  // The containers around node `i`, from the inside out. Parents that form a cycle end the list.
  const containersOf = (i) => {
    const out = new Set();
    for (let p = parentIdx[i]; p >= 0 && !out.has(p); p = parentIdx[p]) out.add(p);
    return out;
  };
  const around = new Map(); // obstacles by innermost shared container
  const obstacles = (u, v) => {
    const outer = containersOf(v).add(v);
    let shared = [...containersOf(u).add(u)].filter((p) => outer.has(p));
    if (u === v) shared = shared.filter((p) => p !== u);
    const key = shared.join(" ");
    if (!around.has(key)) {
      const skip = new Set(shared);
      around.set(key, nodes.filter((_, i) => !skip.has(i)).map((p) => [p.x, p.y, p.width, p.height]));
    }
    return around.get(key);
  };

  const labels = [];
  edges.forEach((e, i) => {
    if (!sizes[i]) return;
    const [u, v] = [edgeSrc[i], edgeTgt[i]];
    const [width, height] = sizes[i];
    const polyline = [e.sourcePoint ?? center(nodes[u]), ...e.bends, e.targetPoint ?? center(nodes[v])];
    const [lo, hi, from, to] = room.subarray(4 * i, 4 * i + 4);
    if (hi > lo) {
      const range = to > from ? [from + across, to + across] : null;
      labels.push({ polyline, width, height, gap: [lo + flow, hi + flow], range });
    } else {
      labels.push({ polyline, width, height, gap: null, nodes: obstacles(u, v) });
    }
  });
  return labels;
}

// What `reactFlow` writes on edges. Not every layout gives all of them.
const REACT_FLOW_EDGE_KEYS = ["bends", "bendPoints", "sourcePoint", "targetPoint", "labelX", "labelY", "labelPosition"];

/**
 * Drop-in React Flow (xyflow) adapter — auto-enables native Blood compound layout when
 * any node carries `parentId`, preserves all node/edge fields, and writes `position` + `measured`.
 *
 * The result can be laid out again. Ports keep their `offset` and other fields, what an earlier layout
 * wrote on an edge is replaced or removed, and containers fit their children again: `width` and `height`
 * or `style` set the smallest size of a container, `measured` does not.
 */
export function reactFlow(nodes, edges, options = {}) {
  const defaultW = options.defaultWidth ?? 150;
  const defaultH = options.defaultHeight ?? 50;
  if (!nodes || nodes.length === 0) {
    return { nodes: [], edges: edges.map((e) => ({ ...e })) };
  }

  const containers = new Set();
  for (const n of nodes) if (n.parentId != null) containers.add(String(n.parentId));
  const hasParents = containers.size > 0;
  const genericNodes = nodes.map((n) => {
    const [width, height] = resolveReactFlowSize(n, defaultW, defaultH, containers.has(String(n.id)));
    const out = { id: String(n.id), width, height };
    if (n.layerConstraint != null) out.layerConstraint = n.layerConstraint;
    if (n.ports != null) out.ports = n.ports;
    if (n.parentId != null) out.parentId = String(n.parentId);
    return out;
  });

  const genericEdges = edges.map((e, idx) => {
    const out = {
      id: String(e.id ?? `e${idx}`),
      source: String(e.source),
      target: String(e.target),
    };
    if (e.sourceHandle != null) out.sourceHandle = String(e.sourceHandle);
    if (e.targetHandle != null) out.targetHandle = String(e.targetHandle);
    if (e.sourcePort != null) out.sourcePort = String(e.sourcePort);
    if (e.targetPort != null) out.targetPort = String(e.targetPort);
    // A React element label has no text to measure; give it `labelWidth` and `labelHeight`.
    if (e.label != null) out.label = e.label;
    if (e.labelWidth != null) out.labelWidth = Number(e.labelWidth);
    if (e.labelHeight != null) out.labelHeight = Number(e.labelHeight);
    return out;
  });

  const res = hasParents
    ? layoutCompound(genericNodes, genericEdges, { ...options, relativeChildren: true })
    : layout(genericNodes, genericEdges, options);
  const posById = new Map(res.nodes.map((n) => [n.id, n]));
  const edgeById = new Map(res.edges.map((e) => [e.id, e]));

  const outNodes = nodes.map((n) => {
    const p = posById.get(String(n.id));
    const out = {
      ...n,
      position: { x: p.x, y: p.y },
      measured: { width: p.width, height: p.height },
    };
    if (p.ports) out.ports = p.ports.map((port, i) => ({ ...n.ports[i], ...port }));
    return out;
  });

  // Removing keys is slow, so only do it when an earlier layout wrote some.
  const again = edges.some((e) => REACT_FLOW_EDGE_KEYS.some((key) => key in e));
  const outEdges = edges.map((e, idx) => {
    const eid = String(e.id ?? `e${idx}`);
    const re = edgeById.get(eid);
    const bends = re ? re.bends : [];
    if (again) {
      e = { ...e };
      for (const key of REACT_FLOW_EDGE_KEYS) delete e[key];
    }
    const out =
      bends.length > 0
        ? {
            ...e,
            bends,
            bendPoints: bends.map(([x, y]) => ({ x, y })),
          }
        : { ...e };
    if (re?.sourcePoint) out.sourcePoint = { x: re.sourcePoint[0], y: re.sourcePoint[1] };
    if (re?.targetPoint) out.targetPoint = { x: re.targetPoint[0], y: re.targetPoint[1] };
    if (re?.labelPosition) {
      out.labelX = re.labelPosition.cx;
      out.labelY = re.labelPosition.cy;
      out.labelPosition = re.labelPosition;
    }
    return out;
  });

  return { nodes: outNodes, edges: outEdges, width: res.width, height: res.height };
}

export const fromXyflow = reactFlow;

/**
 * Drop-in JSON Canvas 1.0 (Obsidian Canvas) adapter.
 */
export function jsonCanvas(canvas, options = {}) {
  const rawNodes = canvas.nodes ?? [];
  const rawEdges = canvas.edges ?? [];
  if (rawNodes.length === 0) return { ...canvas, nodes: [], edges: [...rawEdges] };

  const genericNodes = rawNodes.map((n) => ({
    id: String(n.id),
    width: Number(n.width ?? 250),
    height: Number(n.height ?? 120),
  }));
  const genericEdges = rawEdges.map((e, idx) => ({
    id: String(e.id ?? `e${idx}`),
    source: String(e.fromNode),
    target: String(e.toNode),
  }));

  const res = layout(genericNodes, genericEdges, options);
  const posById = new Map(res.nodes.map((n) => [n.id, n]));

  return {
    ...canvas,
    nodes: rawNodes.map((n) => {
      const p = posById.get(String(n.id));
      return { ...n, x: Math.round(p.x), y: Math.round(p.y) };
    }),
    edges: rawEdges.map((e) => ({ ...e })),
  };
}
