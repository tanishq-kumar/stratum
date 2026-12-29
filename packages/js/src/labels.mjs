/** Edge labels: their size, and their places from the core. */

import { placeLabels } from "./wasm.mjs";

// Estimated size of label text in a box: per character, per line, and around them.
const CHAR_WIDTH = 7.2;
const LINE_HEIGHT = 14.0;

function dimension(value, fallback) {
  if (value == null) return fallback;
  const size = Number(value);
  return Number.isFinite(size) && size >= 0 ? size : 0;
}

/** The text of a label. Only strings and numbers are labels. */
export function labelText(label) {
  return typeof label === "string" || typeof label === "number" ? String(label) : null;
}

/**
 * Label box `[width, height]` of an edge, or `null` if it has no label. A missing width is
 * estimated from the longest line of the text and a missing height from the number of lines.
 * Non-finite and negative sizes count as zero.
 */
export function labelSize(label, width, height) {
  const text = labelText(label);
  if (text == null && width == null) return null;
  const lines = (text ?? "").split(/\r\n|\r|\n/);
  // Spread counts code points, as Python's len() does.
  const longest = lines.reduce((max, line) => Math.max(max, [...line].length), 0);
  return [
    dimension(width, Math.max(24.0, longest * CHAR_WIDTH + 12.0)),
    dimension(height, 6.0 + LINE_HEIGHT * lines.length),
  ];
}

/**
 * Place the labels of a finished layout and write them to its edges, in place. `sizes` has the
 * `labelSize` of each edge, `roomOf(i)` the four values of its room, and `parents` is empty without
 * containers. A label closer than the padding to the left or top edge moves the whole result, if `canMove`.
 * Returns the canvas `[width, height]`.
 */
export function addLabels(nodes, edges, { sizes, roomOf, parents = [], edgeSrc, edgeTgt, vertical, offset = [0, 0], size = [0, 0], padding, canMove = true }) {
  const [lines, labels, points] = [[], [], []];
  const labeled = edges.filter((_, i) => sizes[i]);
  const center = (p) => [p.x + p.width * 0.5, p.y + p.height * 0.5];
  edges.forEach((e, i) => {
    if (!sizes[i]) return;
    const [u, v] = [edgeSrc[i], edgeTgt[i]];
    for (const [x, y] of [e.sourcePoint ?? center(nodes[u]), ...e.bends, e.targetPoint ?? center(nodes[v])]) points.push(x, y);
    labels.push(...sizes[i], ...roomOf(i));
    lines.push(u, v, points.length / 2);
  });
  const boxes = nodes.flatMap((p) => [p.x, p.y, p.width, p.height]);
  const { out, canvas } = placeLabels(boxes, parents, lines, labels, points, vertical, [...offset, ...size, Number(padding ?? 12.0)], canMove);
  labeled.forEach((e, k) => {
    const [x, y, width, height, cx, cy] = out.subarray(6 * k);
    e.labelPosition = { x, y, width, height, cx, cy };
  });

  const [dx, dy, width, height] = canvas;
  if (dx || dy) {
    const move = ([x, y]) => [x + dx, y + dy];
    for (const p of nodes.flatMap((n) => [n, ...(n.ports ?? [])])) {
      p.x += dx;
      p.y += dy;
    }
    for (const edge of edges) {
      edge.bends = edge.bends.map(move);
      if (edge.sourcePoint) edge.sourcePoint = move(edge.sourcePoint);
      if (edge.targetPoint) edge.targetPoint = move(edge.targetPoint);
    }
  }
  return [width, height];
}
