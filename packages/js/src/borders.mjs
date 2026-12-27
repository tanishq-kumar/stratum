/**
 * Edge ends on the borders of boxes, for the dagre and ELK entrypoints. The core routes an edge
 * without ports from the center of its source to the center of its target.
 *
 * This runs for every edge, so it works in place and avoids small arrays.
 */

const outside = (p, x, y, right, bottom) => p[0] < x || p[0] > right || p[1] < y || p[1] > bottom;

/** The point where the line from `a`, inside the box, to `b`, outside, crosses the border. */
function crossing(a, b, x, y, right, bottom) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const borderX = b[0] < x ? x : right;
  const borderY = b[1] < y ? y : bottom;
  const tx = b[0] < x || b[0] > right ? (borderX - a[0]) / dx : Infinity;
  const ty = b[1] < y || b[1] > bottom ? (borderY - a[1]) / dy : Infinity;
  return tx <= ty ? [borderX, a[1] + dy * tx] : [a[0] + dx * ty, borderY];
}

/**
 * The full path of a routed edge, from border to border. An end with a `sourcePoint` or
 * `targetPoint` is already in its place. `source` and `target` are boxes with a top-left `x` and
 * `y`, in the coordinates of the route.
 */
export function borderPath(edge, source, target) {
  const { bends } = edge;
  const path = [edge.sourcePoint ?? [source.x + source.width * 0.5, source.y + source.height * 0.5]];
  for (let i = 0; i < bends.length; i++) path.push(bends[i]);
  path.push(edge.targetPoint ?? [target.x + target.width * 0.5, target.y + target.height * 0.5]);

  // Each end moves to where the path first leaves its box. A path that never does keeps its end.
  let first = 0;
  let last = path.length - 1;
  if (!edge.sourcePoint) {
    const { x, y } = source;
    const right = x + source.width;
    const bottom = y + source.height;
    let i = 0;
    while (i <= last && !outside(path[i], x, y, right, bottom)) i++;
    if (i > 0 && i <= last) {
      first = i - 1;
      path[first] = crossing(path[first], path[i], x, y, right, bottom);
    }
  }
  if (!edge.targetPoint) {
    const { x, y } = target;
    const right = x + target.width;
    const bottom = y + target.height;
    let i = last;
    while (i >= first && !outside(path[i], x, y, right, bottom)) i--;
    if (i < last && i >= first) {
      last = i + 1;
      path[last] = crossing(path[last], path[i], x, y, right, bottom);
    }
  }

  // Two equal points in a row would leave an arrowhead without a direction.
  const out = [path[first]];
  for (let i = first + 1; i <= last; i++) {
    const p = path[i];
    const q = out[out.length - 1];
    if (p[0] !== q[0] || p[1] !== q[1]) out.push(p);
  }
  if (out.length === 1) out.push(path[last]);
  return out;
}
