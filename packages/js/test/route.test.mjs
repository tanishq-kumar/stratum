import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { initStratum, layout, layoutCompound, reactFlow, routeEdges, routeReactFlow } from "../src/index.mjs";

const size = { width: 100, height: 40 };
const pathOf = (e) => [e.sourcePoint, ...e.bends, e.targetPoint];

function random(seed) {
  let a = seed;
  return (n) => {
    a = (Math.imul(a, 1103515245) + 12345) >>> 0;
    return (a >>> 8) % n;
  };
}

// Nodes on a loose grid, so that none lies on another one.
function scattered(seed, n = 40, m = 60) {
  const pick = random(seed);
  const nodes = Array.from({ length: n }, (_, i) => ({
    id: `n${i}`,
    x: (i % 8) * 180 + pick(50),
    y: Math.floor(i / 8) * 100 + pick(30),
    width: 60 + pick(60),
    height: 30 + pick(30),
  }));
  const edges = Array.from({ length: m }, (_, e) => {
    const s = pick(n);
    return { id: `e${e}`, source: `n${s}`, target: `n${(s + 1 + pick(n - 1)) % n}`, ...(e % 3 ? {} : { label: `edge ${e}` }) };
  });
  return { nodes, edges };
}

const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function crosses(path, node) {
  return path.some(([x, y], i) => {
    if (i === 0) return false;
    const [px, py] = path[i - 1];
    return Math.min(x, px) < node.x + node.width - 1e-6 && Math.max(x, px) > node.x + 1e-6
      && Math.min(y, py) < node.y + node.height - 1e-6 && Math.max(y, py) > node.y + 1e-6;
  });
}

function check(nodes, edges) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const labels = [];
  for (const e of edges) {
    const path = pathOf(e);
    for (const node of nodes) assert.ok(!crosses(path, node), `${e.id} crosses ${node.id}`);
    path.forEach((p, i) => assert.ok(i === 0 || p[0] === path[i - 1][0] || p[1] === path[i - 1][1], `${e.id} is slanted`));
    for (const [id, [x, y]] of [[e.source, path[0]], [e.target, path.at(-1)]]) {
      const n = byId.get(id);
      const side = x === n.x || x === n.x + n.width || y === n.y || y === n.y + n.height;
      assert.ok(side && x >= n.x && x <= n.x + n.width && y >= n.y && y <= n.y + n.height, `${e.id} ends off ${id}`);
    }
    if (!e.labelPosition) continue;
    for (const node of nodes) assert.ok(!overlaps(e.labelPosition, node), `label of ${e.id} on ${node.id}`);
    for (const other of labels) assert.ok(!overlaps(e.labelPosition, other), `label of ${e.id} on another one`);
    labels.push(e.labelPosition);
  }
}

describe("routeEdges", () => {
  before(() => initStratum());

  it("returns only edges, with the fields of layout()", () => {
    const nodes = [{ id: "a", x: 0, y: 0, ...size }, { id: "b", x: 300, y: 100, ...size }];
    const input = structuredClone(nodes);
    const result = routeEdges(nodes, [{ source: "a", target: "b", label: "yes" }], { direction: "RIGHT" });
    assert.deepEqual(nodes, input);
    assert.deepEqual(Object.keys(result), ["edges"]);
    const [edge] = result.edges;
    assert.deepEqual(pathOf(edge), [[100, 20], [200, 20], [200, 120], [300, 120]]);
    assert.deepEqual([edge.id, edge.source, edge.target], ["e0", "a", "b"]);
    assert.deepEqual([edge.labelPosition.cx, edge.labelPosition.cy], [200, 70]);
  });

  it("never moves anything for a label", () => {
    const nodes = [{ id: "a", x: -500, y: -300, ...size }, { id: "b", x: -300, y: -300, ...size }];
    const [edge] = routeEdges(nodes, [{ source: "a", target: "b", label: "a label" }]).edges;
    assert.deepEqual([edge.sourcePoint, edge.targetPoint], [[-400, -280], [-300, -280]]);
    assert.deepEqual([edge.labelPosition.cx, edge.labelPosition.cy], [-350, -280]);
  });

  it("goes around nodes, and keeps labels off nodes and each other", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const { nodes, edges } = scattered(seed);
      check(nodes, routeEdges(nodes, edges).edges);
    }
  });

  it("gives the same objects for edges that did not change", () => {
    const { nodes, edges } = scattered(3);
    const first = routeEdges(nodes, edges);
    const again = routeEdges(nodes, edges, { previous: first });
    assert.notEqual(again, first);
    again.edges.forEach((e, i) => assert.equal(e, first.edges[i]));

    // A small move changes the edges of this node, and few others.
    const moved = nodes.map((n) => (n.id === "n12" ? { ...n, x: n.x + 5, y: n.y + 5 } : n));
    const next = routeEdges(moved, edges, { previous: first });
    check(moved, next.edges);
    const changed = next.edges.filter((e, i) => e !== first.edges[i]);
    const own = edges.filter((e) => e.source === "n12" || e.target === "n12").length;
    assert.ok(changed.length >= own && changed.length <= own + 4, `${changed.length} of ${edges.length} changed, ${own} are at the node`);
    // The result before did not change, so React can still draw it.
    assert.deepEqual(first.edges, routeEdges(nodes, edges).edges);
  });

  it("finishes a drag in the first call without `dragging`", () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { nodes, edges } = scattered(seed);
      let previous = routeEdges(nodes, edges);
      let now = nodes;
      for (let i = 0; i < 60; i++) {
        now = now.map((n) => (n.id === "n9" ? { ...n, x: n.x + 13, y: n.y + 6 } : n));
        previous = routeEdges(now, edges, { previous, dragging: true });
      }
      now = now.map((n) => (n.id === "n9" ? { ...n, x: -200, y: -200 } : n));
      previous = routeEdges(now, edges, { previous, dragging: true });
      check(now, routeEdges(now, edges, { previous }).edges);
    }
  });

  it("takes edges and nodes that come and go", () => {
    const { nodes, edges } = scattered(8);
    const previous = routeEdges(nodes, edges);
    const fewer = nodes.filter((n) => n.id !== "n10");
    const added = [{ id: "new", x: -200, y: 50, ...size }, ...fewer];
    const left = edges.filter((e) => e.source !== "n10" && e.target !== "n10").reverse();
    left.push({ id: "new", source: "new", target: "n0", label: "new" });
    const next = routeEdges(added, left, { previous });
    check(added, next.edges);
    const old = new Map(previous.edges.map((e) => [e.id, e]));
    assert.ok(next.edges.filter((e) => old.get(e.id) === e).length > left.length / 2);
    // The same edge id between other nodes is a new edge.
    const turned = left.map((e) => ({ ...e, source: e.target, target: e.source }));
    check(added, routeEdges(added, turned, { previous: next }).edges);
  });

  it("finds a way that opens when a node is removed", () => {
    const wall = (id, x, y, width, height) => ({ id, x, y, width, height });
    const nodes = [
      wall("a", 0, 200, 40, 40), wall("b", 400, 200, 40, 40),
      wall("left", 200, -10, 20, 460), wall("right", 620, -10, 20, 460), wall("top", 200, -20, 440, 20), wall("bottom", 200, 440, 440, 20),
    ];
    const edges = [{ source: "a", target: "b" }];
    const closed = routeEdges(nodes, edges);
    assert.ok(nodes.some((n) => crosses(pathOf(closed.edges[0]), n)));
    const open = nodes.filter((n) => n.id !== "right");
    check(open, routeEdges(open, edges, { previous: closed }).edges);
  });

  it("starts from saved edges or a layout", () => {
    const { nodes, edges } = scattered(5);
    const first = routeEdges(nodes, edges);
    const saved = JSON.parse(JSON.stringify(first.edges));
    assert.deepEqual(routeEdges(nodes, edges, { previous: saved }).edges.map(pathOf), first.edges.map(pathOf));
    const placed = layout(nodes.map(({ id }) => ({ id })), edges, { edgeRouting: "SPLINES" });
    check(placed.nodes, routeEdges(placed.nodes, edges, { previous: placed }).edges);
    assert.throws(() => routeEdges(nodes, edges, { previous: { nodes } }), /previous/);
  });

  it("starts and ends at ports", () => {
    const nodes = [
      { id: "a", x: 0, y: 0, ...size, ports: [{ id: "out", side: "SOUTH", offset: 30 }] },
      { id: "b", x: 300, y: 0, ...size, ports: [{ id: "in", side: "WEST" }] },
    ];
    const edges = [{ source: "a", target: "b", sourceHandle: "out", targetPort: "in" }];
    const [edge] = routeEdges(nodes, edges).edges;
    assert.deepEqual([edge.sourcePoint, edge.targetPoint], [[30, 40], [300, 20]]);
  });

  it("goes around groups, and leaves its own", () => {
    const nodes = [
      { id: "g", x: 0, y: 0, width: 200, height: 120 }, { id: "a", parentId: "g", x: 20, y: 40, ...size },
      { id: "h", x: 300, y: -20, width: 200, height: 160 }, { id: "b", parentId: "h", x: 350, y: 40, ...size },
      { id: "c", x: 600, y: 40, ...size },
    ];
    const [far, near] = routeEdges(nodes, [{ source: "a", target: "c" }, { source: "a", target: "b" }]).edges;
    assert.ok(!crosses(pathOf(far), nodes[2]) && !crosses(pathOf(far), nodes[3]));
    assert.deepEqual(near.bends, []);
    // The group of b is its own until b leaves it, without any move.
    const before = routeEdges(nodes, [{ source: "a", target: "b" }]);
    const left = nodes.map((n) => (n.id === "b" ? { ...n, parentId: undefined } : n));
    assert.doesNotThrow(() => routeEdges(left, [{ source: "a", target: "b" }], { previous: before }));
  });

  it("keeps ends to the flow with flowOnly", () => {
    const nodes = [{ id: "a", x: 0, y: 200, ...size }, { id: "b", x: 0, y: 0, ...size }];
    const [edge] = routeEdges(nodes, [{ source: "a", target: "b" }], { direction: "LEFT", flowOnly: true }).edges;
    assert.deepEqual([edge.sourcePoint, edge.targetPoint], [[0, 220], [100, 20]]);
  });

  it("explains bad input", () => {
    const a = { id: "a", x: 0, y: 0 };
    assert.throws(() => routeEdges([{ id: "a" }], []), /node a has no position/);
    assert.throws(() => routeEdges([{ ...a, x: NaN }], []), /node a has no position/);
    assert.throws(() => routeEdges([a, a], []), /duplicate node id: a/);
    assert.throws(() => routeEdges([a], [{ source: "a", target: "z" }]), /unknown target node id: z/);
    assert.deepEqual(routeEdges([], []), { edges: [] });
    assert.deepEqual(routeEdges([a], []), { edges: [] });
  });

  it("gives a result for nodes that lie on each other", () => {
    const pick = random(9);
    const nodes = Array.from({ length: 30 }, (_, i) => ({ id: i, x: pick(300), y: pick(200), ...size }));
    const edges = nodes.slice(1).map((n, i) => ({ source: i, target: n.id, label: "x" }));
    let previous;
    for (let i = 0; i < 5; i++) {
      previous = routeEdges(nodes, edges, { previous, dragging: i % 2 === 0 });
      for (const e of previous.edges) assert.ok(pathOf(e).length >= 2);
    }
  });
});

describe("routeReactFlow", () => {
  before(() => initStratum());

  const nodes = [
    { id: "g", type: "group", position: { x: 0, y: 0 }, style: { width: 220, height: 160 } },
    { id: "a", parentId: "g", position: { x: 20, y: 60 }, measured: size },
    { id: "b", position: { x: 400, y: 200 }, measured: size, data: { title: "b" } },
    { id: "c", position: { x: 400, y: 0 }, measured: size },
  ];
  const edges = [
    { id: "ab", source: "a", target: "b", label: "go", data: { kept: true } },
    { id: "cb", source: "c", target: "b" },
  ];

  it("writes the same fields as reactFlow(), in absolute coordinates", () => {
    const result = routeReactFlow(nodes, edges);
    assert.deepEqual(Object.keys(result), ["edges"]);
    const [ab] = result.edges;
    assert.deepEqual(ab.sourcePoint, { x: 120, y: 80 });
    assert.deepEqual(ab.targetPoint, { x: 400, y: 220 });
    assert.deepEqual(ab.bendPoints, ab.bends.map(([x, y]) => ({ x, y })));
    assert.equal(ab.data, edges[0].data);
    assert.deepEqual([ab.labelX, ab.labelY], [ab.labelPosition.cx, ab.labelPosition.cy]);
    const laidOut = reactFlow(nodes, edges).edges[0];
    assert.deepEqual(Object.keys(laidOut).sort(), Object.keys(ab).sort());
  });

  it("gives the same objects for edges that did not change", () => {
    const first = routeReactFlow(nodes, edges);
    const moved = nodes.map((n) => (n.id === "c" ? { ...n, position: { x: 420, y: 10 }, dragging: true } : n));
    const next = routeReactFlow(moved, edges, { previous: first });
    assert.equal(next.edges[0], first.edges[0]);
    assert.notEqual(next.edges[1], first.edges[1]);
    // Also if the app keeps the routed edges, and passes them in again.
    const again = routeReactFlow(moved, next.edges, { previous: next });
    again.edges.forEach((e, i) => assert.equal(e, next.edges[i]));
    // An edge with other fields is a new object with the same path.
    const selected = edges.map((e) => ({ ...e, selected: true }));
    const picked = routeReactFlow(moved, selected, { previous: next });
    assert.ok(picked.edges.every((e) => e.selected));
    assert.deepEqual(picked.edges[0].bends, next.edges[0].bends);
  });

  it("starts from the result of reactFlow(), and removes old fields", () => {
    const placed = reactFlow(nodes, edges);
    const result = routeReactFlow(placed.nodes, placed.edges, { previous: placed });
    assert.deepEqual(Object.keys(result.edges[1]).sort(), Object.keys(routeReactFlow(placed.nodes, edges).edges[1]).sort());
    const unlabeled = placed.edges.map((e) => ({ ...e, label: undefined }));
    assert.ok(!("labelPosition" in routeReactFlow(placed.nodes, unlabeled, { previous: result }).edges[0]));
  });

  it("gives edges that would share a line a place side by side", () => {
    const at = (id, x, y) => ({ id, x, y, ...size });
    const boxes = [at("a", 0, 0), at("b", 300, 200), at("c", 0, 100), at("d", 300, 300)];
    const [first, second] = routeEdges(boxes, [{ source: "a", target: "b" }, { source: "c", target: "d" }]).edges;
    assert.equal(first.bends[0][0] - second.bends[0][0], 8);
    // Two edges from the same side share their line until they split.
    const [left, right] = routeEdges(boxes, [{ source: "a", target: "b" }, { source: "a", target: "d" }]).edges;
    assert.deepEqual(left.bends[0], right.bends[0]);
  });

  it("routes a nested layout", () => {
    const placed = layoutCompound(nodes.map(({ id, parentId }) => ({ id, parentId, ...size })), edges);
    const boxes = placed.nodes.map((n, i) => ({ ...n, parentId: nodes[i].parentId }));
    const flow = reactFlow(nodes.map((n) => ({ ...n, style: undefined, width: 100, height: 40, measured: undefined })), edges);
    const a = routeEdges(boxes, edges).edges;
    const b = routeReactFlow(flow.nodes, edges).edges;
    assert.deepEqual(a.map((e) => e.bends), b.map((e) => e.bends ?? []));
  });
});
