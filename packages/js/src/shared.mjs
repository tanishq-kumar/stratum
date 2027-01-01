/**
 * What the layout and the routing of edges share: ports, sizes and names of fields.
 */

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

export function resolveNodePorts(nodeX, nodeY, nodeW, nodeH, rawPorts) {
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

export const edgePortIds = (e) => [e.sourcePort ?? e.sourceHandle, e.targetPort ?? e.targetHandle];

// Side codes and offsets of the ports at both ends of every edge, or null if there are none. A node in
// `grows` gets its size from the layout, so a port there without an offset is given as a share of its
// side, which the core takes as a negative number.
export function edgePortSpecs(nodes, edges, edgeSrc, edgeTgt, widths, heights, grows = null) {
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

// Sizes that are not finite numbers from 0 on count as 0, as in the core.
export function nodeSize(raw, fallback) {
  const size = Number(raw ?? fallback);
  return Number.isFinite(size) && size >= 0 ? size : 0;
}

// The size a node asks for. For a container `measured` is the outcome of the layout before, not a size
// it needs, so the container can get smaller again.
export function resolveReactFlowSize(node, defaultW, defaultH, isContainer) {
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

// What `reactFlow` writes on edges. Not every layout gives all of them.
export const REACT_FLOW_EDGE_KEYS = ["bends", "bendPoints", "sourcePoint", "targetPoint", "labelX", "labelY", "labelPosition"];
