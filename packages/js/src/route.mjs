/**
 * New paths for edges between nodes that keep their places, for editors where people move nodes.
 */

import { addLabels, labelSize } from "./labels.mjs";
import {
  REACT_FLOW_EDGE_KEYS,
  edgePortSpecs,
  nodeSize,
  resolveReactFlowSize,
} from "./shared.mjs";
import { parseDirection, runRoutes } from "./wasm.mjs";

// The flags of the core in the length of a path, and the number of points without them.
const CROSSES = 2 ** 31;
const LATER = 2 ** 29;
const POINTS = LATER - 1;

// What the next call needs to know about a result. The user only sees the edges.
const memory = new WeakMap();

const recall = (previous) => memory.get(previous) ?? memory.get(previous.edges);

function remember(result, state) {
  memory.set(result, state);
  memory.set(result.edges, state);
  return result;
}

// A path that the user kept without our own result, for example in saved edges. It has to start and end
// at a point, and to have only right angles.
function givenPath({ sourcePoint, bends, targetPoint }) {
  if (!sourcePoint || !targetPoint) return [];
  const points = [sourcePoint, ...(bends ?? []), targetPoint].map((p) => (Array.isArray(p) ? p : [p.x, p.y]));
  const fits = points.every(
    ([x, y], i) => Number.isFinite(x) && Number.isFinite(y) && (i === 0 || x === points[i - 1][0] || y === points[i - 1][1]),
  );
  return fits ? points.flat() : [];
}

// The last result in the order of the nodes and edges of this call, for the core.
function lastRoutes(previous, state, graph) {
  const { ids, parents, edgeIds, settings } = graph;
  const n = ids.length;
  const m = edgeIds.length;
  if (state && Object.keys(settings).some((key) => settings[key] !== state.graph.settings[key])) return null;
  // While someone drags a node, the nodes and edges are the same ones in every call.
  const sameGroups = state && graph.nodeIndex === state.graph.nodeIndex && parents.every((p, i) => p === state.graph.parents[i]);
  if (sameGroups && edgeIds.length === state.lens.length && edgeIds.every((_, e) => graph.before[e] === e)) return state;

  const places = new Float64Array(4 * n).fill(NaN);
  const lens = new Uint32Array(m);
  const paths = new Array(m);
  let changed = true;

  if (state) {
    const old = state.graph;
    // An edge may cross the groups around its ends. If a node joins or leaves one, check all paths.
    const nested = parents.some((p) => p >= 0) || old.parents.some((p) => p >= 0);
    if (sameGroups || !nested) {
      ids.forEach((id, i) => {
        const k = sameGroups ? i : old.nodeIndex.get(id);
        if (k !== undefined) places.set(state.out.subarray(4 * k, 4 * k + 4), 4 * i);
      });
    }
    changed = !sameGroups;
    for (let e = 0; e < m; e++) {
      const k = graph.before[e];
      if (k < 0) continue;
      lens[e] = state.lens[k];
      paths[e] = state.out.subarray(state.starts[k], state.starts[k + 1]);
    }
  } else {
    const edges = Array.isArray(previous) ? previous : previous.edges;
    if (!Array.isArray(edges)) throw new Error("previous must be an earlier result, or its edges");
    const byId = new Map(edges.map((e, i) => [String(e.id ?? `e${i}`), e]));
    for (let e = 0; e < m; e++) {
      const old = byId.get(edgeIds[e]);
      if (!old) continue;
      paths[e] = givenPath(old);
      lens[e] = paths[e].length / 2;
    }
  }

  // A node that is gone may leave a way open for an edge that had none.
  if (changed) for (let e = 0; e < m; e++) if (lens[e] >= CROSSES) lens[e] = (lens[e] | LATER) >>> 0;
  const out = new Float64Array(4 * n + paths.reduce((sum, path) => sum + path.length, 0));
  out.set(places);
  let at = 4 * n;
  for (const path of paths) {
    if (!path) continue;
    out.set(path, at);
    at += path.length;
  }
  return { lens, out };
}

// The place of every id in its list. If the list is the same as before, this is the same object.
const indexOf = (ids, oldIds, oldIndex) =>
  oldIndex && ids.length === oldIds.length && ids.every((id, i) => id === oldIds[i]) ? oldIndex : new Map(ids.map((id, i) => [id, i]));

const samePath = (a, from, b, start, length) => {
  for (let i = 0; i < length; i++) if (a[from + i] !== b[start + i]) return false;
  return true;
};

// Gives every edge with a label a place in the middle of its path, or next to it if that is taken.
function placeLabels(graph, edges, sizes, vertical) {
  if (!sizes.some((s) => s)) return;
  const { nodes, parents } = graph;
  const boxes = graph.ids.map((_, i) => ({ x: nodes[4 * i], y: nodes[4 * i + 1], width: nodes[4 * i + 2], height: nodes[4 * i + 3] }));
  addLabels(boxes, edges, {
    sizes,
    // There are no layers here, so no label has a room between two of them.
    roomOf: () => [0, 0, 0, 0],
    parents: parents.some((p) => p >= 0) ? parents : [],
    edgeSrc: graph.sources,
    edgeTgt: graph.targets,
    vertical,
    canMove: false,
  });
}

const sameBox = (a, b) => a === b || (a && b && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height);

/**
 * Finds a path for every edge, and leaves all nodes where they are. Returns only the edges.
 *
 * `nodes` have an `id`, `x`, `y`, `width` and `height`, and can have `ports` and a `parentId`. All positions
 * are absolute, also those of nodes in a group. Edges go around all nodes and groups that they do not
 * belong to. Where that is not possible, they cross as little as they can.
 *
 * With `previous`, the last result, edges that still fit stay exactly the same, and are the same objects.
 */
export function routeEdges(nodes, edges, options = {}) {
  const state = options.previous ? recall(options.previous) : undefined;
  const old = state?.graph;
  const n = nodes.length;
  const m = edges.length;
  const direction = parseDirection(options.direction ?? "RIGHT");
  const spacing = Number(options.spacingEdgeNode ?? 10);
  const ids = nodes.map((node) => String(node.id));
  const nodeIndex = indexOf(ids, old?.ids, old?.nodeIndex);
  if (nodeIndex.size < n) throw new Error(`duplicate node id: ${ids.find((id, i) => nodeIndex.get(id) !== i)}`);

  const widths = nodes.map((node) => nodeSize(node.width, 100));
  const heights = nodes.map((node) => nodeSize(node.height, 40));
  const places = new Float64Array(4 * n);
  const parents = new Int32Array(n).fill(-1);
  nodes.forEach((node, i) => {
    const [x, y] = [Number(node.x), Number(node.y)];
    if (node.x == null || node.y == null || !Number.isFinite(x + y)) throw new Error(`node ${ids[i]} has no position`);
    places.set([x, y, widths[i], heights[i]], 4 * i);
    const parent = node.parentId != null ? nodeIndex.get(String(node.parentId)) : undefined;
    if (parent !== undefined && parent !== i) parents[i] = parent;
  });

  const sources = new Uint32Array(m);
  const targets = new Uint32Array(m);
  const pairs = new Uint32Array(2 * m);
  edges.forEach((edge, e) => {
    const s = nodeIndex.get(String(edge.source));
    const t = nodeIndex.get(String(edge.target));
    if (s === undefined) throw new Error(`unknown source node id: ${edge.source}`);
    if (t === undefined) throw new Error(`unknown target node id: ${edge.target}`);
    pairs[2 * e] = sources[e] = s;
    pairs[2 * e + 1] = targets[e] = t;
  });

  const edgeIds = edges.map((edge, e) => String(edge.id ?? `e${e}`));
  const graph = {
    ids, nodeIndex, nodes: places, parents, sources, targets, edgeIds,
    edgeIndex: indexOf(edgeIds, old?.edgeIds, old?.edgeIndex),
    settings: { direction, flowOnly: Boolean(options.flowOnly), gap: Number.isFinite(spacing) && spacing >= 0 ? spacing : 10 },
  };
  // For each edge its place in the last result, or -1 for a new one.
  graph.before = edgeIds.map((id, e) => {
    const k = old?.edgeIndex.get(id);
    return k !== undefined && old.ids[old.sources[k]] === ids[sources[e]] && old.ids[old.targets[k]] === ids[targets[e]] ? k : -1;
  });
  const before = options.previous && m > 0 ? lastRoutes(options.previous, state, graph) : null;
  const ports = edgePortSpecs(nodes, edges, sources, targets, widths, heights);
  const { lens, out } = m > 0
    ? runRoutes(places, pairs, parents, ports, { ...graph.settings, dragging: options.dragging }, before)
    : { lens: new Uint32Array(0), out: places };

  const starts = new Uint32Array(m + 1);
  starts[0] = 4 * n;
  // For each edge the last result, if its path is still the same.
  const last = new Array(m);
  const results = edges.map((edge, e) => {
    const length = 2 * (lens[e] & POINTS);
    const from = starts[e];
    starts[e + 1] = from + length;
    const k = graph.before[e];
    const same = k >= 0 && state.starts[k + 1] - state.starts[k] === length && samePath(out, from, state.out, state.starts[k], length);
    if (same) last[e] = state.edges[k];
    const result = { id: edgeIds[e], source: ids[sources[e]], target: ids[targets[e]] };
    if (same) {
      result.bends = last[e].bends;
      result.sourcePoint = last[e].sourcePoint;
      result.targetPoint = last[e].targetPoint;
      return result;
    }
    const points = [];
    for (let i = from; i < from + length; i += 2) points.push([out[i], out[i + 1]]);
    result.bends = points.slice(1, -1);
    result.sourcePoint = points[0];
    result.targetPoint = points[points.length - 1];
    return result;
  });

  const sizes = edges.map((e) => labelSize(e.label, e.label_width ?? e.labelWidth, e.label_height ?? e.labelHeight));
  placeLabels(graph, results, sizes, direction >= 2);
  // An edge without any change stays the same object, so that React does not draw it again.
  results.forEach((edge, e) => {
    if (last[e] && sameBox(last[e].labelPosition, edge.labelPosition)) results[e] = last[e];
  });
  return remember({ edges: results }, { graph, lens, out, starts, edges: results });
}

/**
 * `routeEdges` for React Flow: takes its nodes and edges, and returns copies of the edges with the same
 * fields as `reactFlow()` writes. The nodes keep their places.
 *
 * While React Flow says that a node is dragged or resized, a call has a time limit. The first call after
 * that finishes what is left, so there is nothing to do when a drag ends.
 */
export function routeReactFlow(nodes, edges, options = {}) {
  const defaultW = options.defaultWidth ?? 150;
  const defaultH = options.defaultHeight ?? 50;
  const byId = new Map(nodes.map((node) => [String(node.id), node]));
  const places = new Map();
  // React Flow keeps positions relative to the parent.
  const placeOf = (id) => {
    if (places.has(id)) return places.get(id);
    const node = byId.get(id);
    const own = { x: Number(node.position?.x ?? NaN), y: Number(node.position?.y ?? NaN) };
    // Parents that form a cycle end here.
    places.set(id, own);
    if (node.parentId != null && byId.has(String(node.parentId))) {
      const parent = placeOf(String(node.parentId));
      places.set(id, { x: own.x + parent.x, y: own.y + parent.y });
    }
    return places.get(id);
  };
  const boxes = nodes.map((node) => {
    const [width, height] = resolveReactFlowSize(node, defaultW, defaultH, false);
    const { x, y } = placeOf(String(node.id));
    return { id: node.id, x, y, width, height, ports: node.ports, parentId: node.parentId };
  });

  const state = options.previous ? recall(options.previous) : undefined;
  const routed = routeEdges(boxes, edges, {
    ...options,
    dragging: options.dragging ?? nodes.some((node) => node.dragging || node.resizing),
    previous: state?.routed ?? options.previous,
  });
  const plain = memory.get(routed);
  const old = state?.drawn;
  const drawn = edges.map((edge, e) => {
    const route = routed.edges[e];
    const k = old && state.graph.edgeIndex.get(plain.graph.edgeIds[e]);
    if (k !== undefined && old.routes[k] === route && (old.inputs[k] === edge || old.outputs[k] === edge)) return old.outputs[k];
    const result = { ...edge };
    for (const key of REACT_FLOW_EDGE_KEYS) if (key in result) delete result[key];
    const point = ([x, y]) => ({ x, y });
    if (route.bends.length > 0) {
      result.bends = route.bends;
      result.bendPoints = route.bends.map(point);
    }
    result.sourcePoint = point(route.sourcePoint);
    result.targetPoint = point(route.targetPoint);
    if (route.labelPosition) {
      result.labelX = route.labelPosition.cx;
      result.labelY = route.labelPosition.cy;
      result.labelPosition = route.labelPosition;
    }
    return result;
  });
  return remember({ edges: drawn }, { ...plain, routed, drawn: { inputs: edges, routes: routed.edges, outputs: drawn } });
}
