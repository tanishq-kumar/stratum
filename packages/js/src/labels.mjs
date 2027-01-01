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
  let [count, pointCount] = [0, 0];
  edges.forEach((e, i) => {
    if (!sizes[i]) return;
    count++;
    pointCount += e.bends.length + 2;
  });
  const counts = [4 * nodes.length, parents.length, 3 * count, 6 * count, 2 * pointCount];
  const write = (boxes, groups, lines, labels, points) => {
    nodes.forEach((p, i) => {
      boxes[4 * i] = p.x;
      boxes[4 * i + 1] = p.y;
      boxes[4 * i + 2] = p.width;
      boxes[4 * i + 3] = p.height;
    });
    groups.set(parents);
    let [k, at] = [0, 0];
    const put = (point) => {
      points[at++] = point[0];
      points[at++] = point[1];
    };
    const center = (p) => [p.x + p.width * 0.5, p.y + p.height * 0.5];
    edges.forEach((e, i) => {
      if (!sizes[i]) return;
      put(e.sourcePoint ?? center(nodes[edgeSrc[i]]));
      e.bends.forEach(put);
      put(e.targetPoint ?? center(nodes[edgeTgt[i]]));
      labels.set(sizes[i], 6 * k);
      labels.set(roomOf(i), 6 * k + 2);
      lines[3 * k] = edgeSrc[i];
      lines[3 * k + 1] = edgeTgt[i];
      lines[3 * k + 2] = at / 2;
      k++;
    });
  };
  const { out, canvas } = placeLabels(counts, write, vertical, [...offset, ...size, Number(padding ?? 12.0)], canMove);
  let k = 0;
  edges.forEach((e, i) => {
    if (!sizes[i]) return;
    e.labelPosition = { x: out[k], y: out[k + 1], width: out[k + 2], height: out[k + 3], cx: out[k + 4], cy: out[k + 5] };
    k += 6;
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
