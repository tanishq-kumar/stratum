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
import { addLabels, labelSize } from "./labels.mjs";
import { createGraph } from "./graph.mjs";
import { routeEdges, routeReactFlow } from "./route.mjs";
import {
  REACT_FLOW_EDGE_KEYS,
  edgePortIds,
  edgePortSpecs,
  nodeSize,
  resolveNodePorts,
  resolveReactFlowSize,
} from "./shared.mjs";

export {
  createGraph,
  initStratum,
  layoutBuffers,
  layoutCompoundBuffers,
  layoutCompoundRoutedBuffers,
  routeEdges,
  routeReactFlow,
  stratumVersion,
};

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

  const outEdges = new Array(m);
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
    outEdges[i] = edgeOut;
  }

  let { width, height } = res;
  if (hasLabels) {
    [width, height] = addLabels(outNodes, outEdges, {
      sizes: labelSizes,
      roomOf: (i) => [res.labelLo[i], res.labelHi[i], 0, 0],
      edgeSrc,
      edgeTgt,
      vertical,
      offset: [ox, oy],
      size: [width, height],
      padding: options.padding,
    });
  }

  return { nodes: outNodes, edges: outEdges, width, height };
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
    [width, height] = addLabels(outNodes, outEdges, {
      sizes: labelSizes,
      roomOf: (i) => res.labelRoom.subarray(4 * i, 4 * i + 4),
      parents: parentIdx,
      edgeSrc,
      edgeTgt,
      vertical,
      offset: [ox, oy],
      size: [width, height],
      padding: options.padding,
    });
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
