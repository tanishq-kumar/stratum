/**
 * Collision-free edge label placement along routed polylines.
 *
 * Mirrors `packages/stratum_core/place/place_labels.blood` operation for operation, so that both
 * give the same positions. Change them together. The WASM files do not have the core version,
 * because it is larger than this one.
 */

// Clear space kept between a label and a node or another label.
const MARGIN = 2.0;

// Blocked places that overlap by less than this only touch: it is a rounding error.
const TOUCH = 1e-9;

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

/** The point halfway along `[x0, y0, x1, y1]` segments, or `null` if they have no length. */
function midpoint(segments) {
  const lengths = [];
  let total = 0.0;
  for (const [x0, y0, x1, y1] of segments) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const length = Math.sqrt(dx * dx + dy * dy);
    lengths.push(length);
    total += length;
  }
  if (!(total > 1e-9)) return null;
  const half = total * 0.5;
  let acc = 0.0;
  for (let i = 0; i < segments.length; i++) {
    const [x0, y0, x1, y1] = segments[i];
    const length = lengths[i];
    if (acc + length >= half && length > 1e-9) {
      const t = (half - acc) / length;
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    }
    acc += length;
  }
  const last = segments[segments.length - 1];
  return [last[2], last[3]];
}

/** The parts of the segments whose `axis` coordinate is between `lo` and `hi`. */
function clip(segments, lo, hi, axis) {
  const out = [];
  for (const segment of segments) {
    const [x0, y0, x1, y1] = segment;
    const a = segment[axis];
    const b = segment[axis + 2];
    if (a === b) {
      if (lo <= a && a <= hi) out.push(segment);
      continue;
    }
    let t0 = (lo - a) / (b - a);
    let t1 = (hi - a) / (b - a);
    if (t0 > t1) [t0, t1] = [t1, t0];
    t0 = Math.max(t0, 0.0);
    t1 = Math.min(t1, 1.0);
    if (t1 > t0) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      out.push([x0 + dx * t0, y0 + dy * t0, x0 + dx * t1, y0 + dy * t1]);
    }
  }
  return out;
}

/** The value closest to `start` outside every open interval in `blocked`. */
function nearestFree(start, blocked) {
  blocked.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [];
  for (const [lo, hi] of blocked) {
    const last = merged[merged.length - 1];
    if (last && lo < last[1] - TOUCH) last[1] = Math.max(last[1], hi);
    else merged.push([lo, hi]);
  }
  for (const [lo, hi] of merged) {
    if (lo < start && start < hi) return hi - start <= start - lo ? hi : lo;
  }
  return start;
}

/** The closest free `axis` position for a box of `size` at `origin`. */
function slide(origin, size, axis, obstacles) {
  const other = 1 - axis;
  const blocked = [];
  for (const box of obstacles) {
    if (origin[other] < box[other] + box[other + 2] + MARGIN && origin[other] + size[other] + MARGIN > box[other]) {
      const lo = box[axis] - size[axis] - MARGIN;
      const hi = box[axis] + box[axis + 2] + MARGIN;
      if (lo < hi) blocked.push([lo, hi]);
    }
  }
  return nearestFree(origin[axis], blocked);
}

/**
 * Place an edge label beside its polyline, clear of the `[x, y, width, height]` obstacles.
 *
 * `vertical` is true for DOWN and UP layouts. `gap` bounds, on the flow axis, the space between
 * the two layers that holds the label: the label is centered in it, level with the part of the
 * line that crosses it. A label that collides moves across the flow to the nearest free place,
 * so it stays in its gap. Without a gap it goes to the middle of the line and may move along
 * either axis, whichever is shorter. A self-loop (a line that ends where it starts) moves
 * across the flow only, which is away from its node. `across` replaces where the label starts
 * across the flow.
 */
export function placeEdgeLabel(polyline, width, height, obstacles, { vertical = false, gap = null, across = null } = {}) {
  const flow = vertical ? 1 : 0;
  const cross = 1 - flow;
  const points = polyline.length > 0 ? polyline : [[0, 0]];
  const segments = [];
  for (let i = 0; i + 1 < points.length; i++) {
    segments.push([points[i][0], points[i][1], points[i + 1][0], points[i + 1][1]]);
  }

  let middle = gap ? midpoint(clip(segments, gap[0], gap[1], flow)) : null;
  middle ??= midpoint(segments) ?? points[0];

  const size = [width, height];
  const center = [middle[0], middle[1]];
  if (gap) center[flow] = (gap[0] + gap[1]) * 0.5;
  if (across !== null) center[cross] = across;
  const flowStart = center[flow] - size[flow] * 0.5;
  const crossStart = center[cross] - size[cross] * 0.5;

  const origin = [0, 0];
  origin[flow] = flowStart;
  origin[cross] = crossStart;
  let axis = cross;
  let free = slide(origin, size, cross, obstacles);
  const [first, last] = [points[0], points[points.length - 1]];
  if (!gap && (first[0] !== last[0] || first[1] !== last[1])) {
    const along = slide(origin, size, flow, obstacles);
    if (Math.abs(along - flowStart) < Math.abs(free - crossStart)) [axis, free] = [flow, along];
  }
  if (free !== origin[axis]) {
    origin[axis] = free;
    center[axis] = free + size[axis] * 0.5;
  }
  const [x, y] = origin;
  return { x, y, width, height, cx: center[0], cy: center[1] };
}

/**
 * Centers for `[wanted center, size]` labels in a row, in the order of what they want. They keep
 * `MARGIN` apart and move as little as possible: labels that touch share the shift. With a `range`
 * they stay inside it, if it has room for all of them.
 */
function spread(labels, range) {
  const order = labels.map((_, i) => i).sort((a, b) => labels[a][0] - labels[b][0] || a - b);
  const offsets = [];
  const blocks = []; // [sum of shifted wishes, count]
  let offset = 0.0;
  for (let k = 0; k < order.length; k++) {
    const [want, size] = labels[order[k]];
    if (k > 0) offset += (labels[order[k - 1]][1] + size) * 0.5 + MARGIN;
    offsets.push(offset);
    let sum = want - offset;
    let count = 1;
    while (blocks.length > 0) {
      const [lastSum, lastCount] = blocks[blocks.length - 1];
      if (lastSum / lastCount <= sum / count) break;
      blocks.pop();
      sum = lastSum + sum;
      count += lastCount;
    }
    blocks.push([sum, count]);
  }
  const last = order.length - 1;
  const least = range ? range[0] + labels[order[0]][1] * 0.5 : -Infinity;
  const most = range ? range[1] - labels[order[last]][1] * 0.5 - offsets[last] : Infinity;
  const centers = new Array(labels.length);
  let k = 0;
  for (const [sum, count] of blocks) {
    const shift = Math.max(Math.min(sum / count, most), least);
    for (const end = k + count; k < end; k++) centers[order[k]] = shift + offsets[k];
  }
  return centers;
}

/**
 * Place the labels of a graph. Each one is `{ polyline, width, height, gap }`, as for
 * `placeEdgeLabel`. Labels in the same gap are placed together, in the order of their lines, so
 * that the labels of two edges side by side do not change sides. The others come after them.
 *
 * In a graph with containers a label can have two more fields. `range` bounds, across the flow, the
 * container that its gap belongs to. `nodes` replaces the nodes it has to stay clear of, because the
 * containers around an edge are not in its way. Labels can share one such array.
 */
export function placeEdgeLabels(labels, nodes, { vertical = false } = {}) {
  const placed = new Array(labels.length);
  const boxes = [];
  // For every array of nodes: the same nodes, followed by the labels placed so far.
  const around = new Map();
  const obstaclesOf = (own) => {
    let entry = around.get(own);
    if (!entry) around.set(own, (entry = { list: [...own], seen: 0 }));
    while (entry.seen < boxes.length) entry.list.push(boxes[entry.seen++]);
    return entry.list;
  };
  const place = (i, across) => {
    const { polyline, width, height, gap, nodes: own = nodes } = labels[i];
    const box = placeEdgeLabel(polyline, width, height, obstaclesOf(own), { vertical, gap, across });
    boxes.push([box.x, box.y, box.width, box.height]);
    placed[i] = box;
  };

  const gaps = new Map();
  labels.forEach(({ gap, range }, i) => {
    if (!gap) return;
    const key = `${gap[0]} ${gap[1]} ${range ?? ""}`;
    if (gaps.has(key)) gaps.get(key).push(i);
    else gaps.set(key, [i]);
  });
  for (const members of gaps.values()) {
    const wishes = members.map((i) => {
      const { polyline, width, height, gap } = labels[i];
      const box = placeEdgeLabel(polyline, width, height, [], { vertical, gap });
      return vertical ? [box.cx, width] : [box.cy, height];
    });
    const centers = spread(wishes, labels[members[0]].range);
    members.forEach((i, k) => place(i, centers[k]));
  }
  labels.forEach(({ gap }, i) => {
    if (!gap) place(i, null);
  });
  return placed;
}

/**
 * Make the canvas hold every label with `padding` around it. A label closer than `padding` to
 * the left or top edge moves the whole result, in place. Returns the canvas `[width, height]`.
 */
export function coverLabels(nodes, edges, size, [ox, oy], padding) {
  const boxes = edges.flatMap((e) => e.labelPosition ?? []);
  let [left, top] = [Infinity, Infinity];
  for (const b of boxes) [left, top] = [Math.min(left, b.x), Math.min(top, b.y)];
  const dx = Math.max(0, padding - (left - ox));
  const dy = Math.max(0, padding - (top - oy));

  if (dx || dy) {
    const move = ([x, y]) => [x + dx, y + dy];
    for (const node of nodes) {
      node.x += dx;
      node.y += dy;
      for (const port of node.ports ?? []) {
        port.x += dx;
        port.y += dy;
      }
    }
    for (const edge of edges) {
      edge.bends = edge.bends.map(move);
      if (edge.sourcePoint) edge.sourcePoint = move(edge.sourcePoint);
      if (edge.targetPoint) edge.targetPoint = move(edge.targetPoint);
    }
    for (const box of boxes) {
      box.x += dx;
      box.y += dy;
      box.cx += dx;
      box.cy += dy;
    }
  }

  let [right, bottom] = [-Infinity, -Infinity];
  for (const b of boxes) [right, bottom] = [Math.max(right, b.x + b.width), Math.max(bottom, b.y + b.height)];
  return [Math.max(size[0] + dx, right - ox + padding), Math.max(size[1] + dy, bottom - oy + padding)];
}
