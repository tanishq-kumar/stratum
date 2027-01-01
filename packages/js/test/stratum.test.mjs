import assert from "node:assert/strict";
import { describe, it, before } from "node:test";
import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { gzipSync } from "node:zlib";

import {
  initStratum,
  jsonCanvas,
  layout,
  layoutBuffers,
  layoutCompound,
  layoutCompoundRoutedBuffers,
  reactFlow,
  stratumVersion,
} from "../src/index.mjs";

describe("stratum-layout (Blood WASM)", () => {
  before(async () => {
    const ver = await initStratum({ variant: "fast" });
    assert.equal(ver, 1);
  });

  it("reports ABI version 1", () => {
    assert.equal(stratumVersion(), 1);
  });

  it("lays out a DAG with FIRST/LAST constraints and self-loops", () => {
    const res = layout(
      [
        { id: "start", width: 100, height: 40, layerConstraint: "FIRST" },
        { id: "mid", width: 100, height: 40 },
        { id: "end", width: 100, height: 40 },
        { id: "pinned", width: 100, height: 40, layerConstraint: "LAST" },
      ],
      [
        { source: "start", target: "mid" },
        { source: "mid", target: "end" },
        { source: "start", target: "pinned" },
        { source: "mid", target: "mid" }, // self-loop
      ],
      { direction: "RIGHT", layering: "network_simplex", nodePlacement: "brandes_koepf" },
    );

    const byId = new Map(res.nodes.map((n) => [n.id, n]));
    assert.ok(byId.get("start").x < byId.get("mid").x);
    assert.ok(byId.get("mid").x < byId.get("end").x);
    assert.equal(byId.get("pinned").x, byId.get("end").x);
    assert.equal(res.edges[3].bends.length, 4); // exterior self-loop arch
  });

  it("adapts React Flow nodes and edges cleanly", () => {
    const rfNodes = [
      { id: "1", data: { label: "A" }, measured: { width: 140, height: 48 } },
      { id: "2", data: { label: "B" }, measured: { width: 140, height: 48 } },
    ];
    const rfEdges = [{ id: "e1-2", source: "1", target: "2" }];
    const out = reactFlow(rfNodes, rfEdges, { direction: "DOWN" });

    assert.equal(out.nodes[0].data.label, "A");
    assert.ok(out.nodes[1].position.y > out.nodes[0].position.y);
    assert.ok(out.edges[0].bendPoints.length >= 2);
  });

  it("handles React Flow compound parentId containers natively in Blood WASM", () => {
    const rfNodes = [
      { id: "grp", type: "group", width: 40, height: 40 },
      { id: "a", parentId: "grp", measured: { width: 100, height: 40 } },
      { id: "b", parentId: "grp", measured: { width: 100, height: 40 } },
      { id: "out", measured: { width: 100, height: 40 } },
    ];
    const rfEdges = [
      { id: "e1", source: "a", target: "b" },
      { id: "e2", source: "b", target: "out" },
    ];
    const res = reactFlow(rfNodes, rfEdges, { direction: "RIGHT" });
    const byId = new Map(res.nodes.map((n) => [n.id, n]));
    assert.ok(byId.get("grp").measured.width > 200);
    assert.ok(byId.get("b").position.x > byId.get("a").position.x);
    assert.ok(byId.get("out").position.x > byId.get("grp").position.x + byId.get("grp").measured.width);
  });

  it("routes edges across nested containers with the values shared with Python", async () => {
    const file = new URL("../../python/tests/data/compound_routes.json", import.meta.url);
    const { nodes, edges, expected } = JSON.parse(await readFile(file, "utf8"));
    const close = (got, want, what) => {
      assert.equal(got.length, want.length, what);
      got.forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-6, `${what}: ${got} != ${want}`));
    };
    for (const [direction, want] of Object.entries(expected)) {
      const res = layoutCompound(nodes, edges, { direction });
      close([res.width, res.height], [want.width, want.height], direction);
      for (const n of res.nodes) close([n.x, n.y, n.width, n.height], want.nodes[n.id], n.id);
      for (const e of res.edges) {
        const points = [e.sourcePoint, ...e.bends, e.targetPoint];
        close(points.flat(), want.routes[e.id].flat(), `${direction} ${e.id}`);
      }
    }
  });

  it("passes container routes on to React Flow edges", () => {
    const { edges } = reactFlow(
      [
        { id: "g", width: 10, height: 10 },
        { id: "a", parentId: "g", width: 80, height: 40 },
        { id: "b", width: 80, height: 40 },
      ],
      [{ id: "e", source: "a", target: "b" }],
    );
    assert.ok(edges[0].bendPoints.length >= 2);
    assert.equal(edges[0].sourcePoint.y, edges[0].bendPoints[0].y);
    assert.equal(edges[0].targetPoint.y, edges[0].bendPoints.at(-1).y);
  });

  it("returns routes from layoutCompoundRoutedBuffers and refuses mismatched lengths", () => {
    const w = new Float64Array([10, 80, 80]);
    const h = new Float64Array([10, 40, 40]);
    const parents = new Int32Array([-1, 0, -1]);
    const res = layoutCompoundRoutedBuffers(w, h, parents, new Uint32Array([1, 9]), new Uint32Array([2, 0]));
    assert.equal(res.bendLen[0], res.totalBends);
    assert.equal(res.bendLen[1], 0);
    assert.equal(res.bendX[0], res.x[1] + 80);
    assert.equal(res.bendX.at(-1), res.x[2]);
    const none = new Uint32Array(0);
    assert.throws(() => layoutCompoundRoutedBuffers(w, h, new Int32Array(2), none, none), /mismatch/);
    assert.throws(() => layoutCompoundRoutedBuffers(w, h, parents, new Uint32Array(1), none), /mismatch/);
    assert.equal(layoutCompoundRoutedBuffers(none, none, none, none, none).totalBends, 0);
  });

  it("adapts JSON Canvas 1.0 cleanly", () => {
    const canvas = {
      nodes: [
        { id: "a", type: "text", text: "Hello", width: 200, height: 80 },
        { id: "b", type: "text", text: "World", width: 200, height: 80 },
      ],
      edges: [{ id: "e1", fromNode: "a", toNode: "b" }],
    };
    const out = jsonCanvas(canvas, { direction: "RIGHT" });
    assert.ok(out.nodes[1].x > out.nodes[0].x);
  });

  it("lays out 10,000 nodes via TypedArray layoutBuffers in milliseconds", () => {
    const n = 10_000;
    const m = 19_996;
    const widths = new Float64Array(n).fill(100);
    const heights = new Float64Array(n).fill(40);
    const src = new Uint32Array(m);
    const tgt = new Uint32Array(m);
    let idx = 0;
    for (let i = 0; i < n - 1; i++) {
      src[idx] = i;
      tgt[idx] = i + 1;
      idx++;
      if (i + 3 < n) {
        src[idx] = i;
        tgt[idx] = i + 3;
        idx++;
      }
    }

    // Warmup
    layoutBuffers(widths, heights, src, tgt);
    const t0 = performance.now();
    const res = layoutBuffers(widths, heights, src, tgt);
    const dt = performance.now() - t0;

    assert.equal(res.x.length, n);
    assert.ok(res.width > 0 && res.height > 0);
    assert.ok(dt < 200, `expected < 200ms in WASM, got ${dt.toFixed(2)}ms`);
    console.log(`  [WASM bench] layered-10k (10,000n / 19,996e): ${dt.toFixed(2)} ms`);
  });

  it("returns every bend when edges skip many layers", () => {
    const n = 40;
    const src = [];
    const tgt = [];
    for (let i = 0; i < n; i++) {
      for (const j of [i + 1, i + 25]) {
        if (j < n) {
          src.push(i);
          tgt.push(j);
        }
      }
    }
    const sizes = new Float64Array(n).fill(50);
    const res = layoutBuffers(sizes, sizes, Uint32Array.from(src), Uint32Array.from(tgt));
    const total = res.bendLen.reduce((a, b) => a + b, 0);
    assert.ok(total > 2 * src.length);
    assert.equal(res.bendX.length, total);
    assert.ok(res.bendLen.every((len) => len > 0));
    assert.ok(res.bendX.every((x) => x > 0));
  });

  it("makes initStratum() idempotent when called repeatedly", async () => {
    const v1 = await initStratum({ variant: "fast" });
    const v2 = await initStratum({ variant: "fast" });
    assert.equal(v1, 1);
    assert.equal(v2, 1);
  });

  it("sanitizes NaN, Infinity, and negative node dimensions safely", () => {
    const res = layout(
      [
        { id: "a", width: Number.NaN, height: -20 },
        { id: "b", width: Number.POSITIVE_INFINITY, height: 40 },
      ],
      [{ source: "a", target: "b" }],
      { padding: -10, spacingNodeNode: Number.NaN },
    );
    assert.ok(Number.isFinite(res.width) && res.width > 0);
    assert.ok(Number.isFinite(res.height) && res.height > 0);
    for (const n of res.nodes) {
      assert.ok(Number.isFinite(n.x) && n.x >= 0);
      assert.ok(Number.isFinite(n.y) && n.y >= 0);
    }
  });

  it("resolves explicit ports and sourceHandle/targetHandle in reactFlow()", () => {
    const rfNodes = [
      {
        id: "src",
        measured: { width: 120, height: 60 },
        ports: [{ id: "out-top", side: "EAST", offset: 15 }],
      },
      {
        id: "dst",
        measured: { width: 120, height: 60 },
        ports: [{ id: "in-mid", side: "WEST" }],
      },
    ];
    const rfEdges = [
      { id: "e1", source: "src", target: "dst", sourceHandle: "out-top", targetHandle: "in-mid" },
    ];
    const out = reactFlow(rfNodes, rfEdges, { direction: "RIGHT" });
    const srcNode = out.nodes[0];
    const dstNode = out.nodes[1];
    assert.equal(srcNode.ports.length, 1);
    assert.equal(out.edges[0].sourcePoint.x, srcNode.position.x + 120);
    assert.equal(out.edges[0].sourcePoint.y, srcNode.position.y + 15);
    assert.equal(out.edges[0].targetPoint.x, dstNode.position.x);
    assert.equal(out.edges[0].targetPoint.y, dstNode.position.y + 30);
  });

  it("writes out the paths of its WASM files, so bundlers can find them", async () => {
    const code = await readFile(new URL("../src/wasm.mjs", import.meta.url), "utf8");
    for (const name of ["stratum.wasm", "stratum.fast.wasm", "stratum.layout.wasm"]) {
      assert.ok(code.includes(`new URL("../wasm/${name}", import.meta.url)`), name);
    }
  });

  // If a file has to grow for a good reason, raise its limit and update the sizes in the READMEs.
  it("keeps its WASM files small", async () => {
    for (const [name, limit] of [["stratum.wasm", 66], ["stratum.fast.wasm", 87], ["stratum.layout.wasm", 57]]) {
      const wasm = await readFile(new URL(`../wasm/${name}`, import.meta.url));
      const size = gzipSync(wasm, { level: 9 }).length / 1024;
      assert.ok(size <= limit, `${name} is ${size.toFixed(1)} KiB gzipped, over the limit of ${limit} KiB`);
    }
  });

  it("lays out the result of reactFlow() again as if it were new", () => {
    const size = { width: 100, height: 40 };
    const nodes = [
      { id: "g" },
      { id: "a", parentId: "g", ...size, ports: [{ id: "out", side: "RIGHT", offset: 9, type: "source" }] },
      { id: "b", parentId: "g", ...size },
      { id: "c", ...size },
    ];
    const edges = [
      { id: "ab", source: "a", target: "b", sourceHandle: "out", label: "next" },
      { id: "bc", source: "b", target: "c" },
      { id: "ac", source: "a", target: "c" },
    ];
    for (const graph of [nodes, nodes.map(({ parentId, ...n }) => n)]) {
      for (const edgeRouting of ["ORTHOGONAL", "POLYLINE", "SPLINES"]) {
        const first = reactFlow(graph, edges, { direction: "RIGHT" });
        const fresh = reactFlow(graph, edges, { direction: "DOWN", edgeRouting });
        const again = reactFlow(first.nodes, first.edges, { direction: "DOWN", edgeRouting });
        assert.deepEqual(again, fresh, edgeRouting);
        const [port] = again.nodes[1].ports;
        assert.equal(port.offset, 9);
        assert.equal(port.type, "source");
        assert.equal(port.side, "EAST");
      }
    }
    // A label that is gone leaves nothing behind, and the input is not changed.
    const { label, ...plain } = reactFlow(nodes, edges).edges[0];
    const before = structuredClone(plain);
    assert.equal(label, "next");
    assert.equal("labelPosition" in reactFlow(nodes, [plain]).edges[0], false);
    assert.deepEqual(plain, before);
    // A size on the container itself still counts.
    for (const own of [{ width: 500, height: 400 }, { style: { width: 500, height: 400 } }]) {
      const [group] = reactFlow([{ ...nodes[0], ...own, measured: size }, ...nodes.slice(1)], edges).nodes;
      assert.deepEqual(group.measured, { width: 500, height: 400 });
    }
  });

  it("orders nodes by the ports their edges use", () => {
    const targets = ["a", "b", "c"];
    for (const [direction, side, axis] of [["RIGHT", "EAST", "y"], ["LEFT", "WEST", "y"], ["DOWN", "SOUTH", "x"], ["UP", "NORTH", "x"]]) {
      const nodes = [
        { id: "s", width: 60, height: 60, ports: [{ id: "p3", side, offset: 50 }, { id: "p2", side, offset: 30 }, { id: "p1", side, offset: 10 }] },
        ...targets.map((id) => ({ id, width: 60, height: 60 })),
      ];
      const edges = targets.map((id, i) => ({ source: "s", target: id, sourcePort: `p${3 - i}` }));
      const byAxis = (out) => out.nodes.slice(1).sort((p, q) => p[axis] - q[axis]).map((n) => n.id);
      assert.deepEqual(byAxis(layout(nodes, edges, { direction })), ["c", "b", "a"], direction);
      // The same graph, with edges that do not name a port.
      const plain = targets.map((id) => ({ source: "s", target: id }));
      assert.deepEqual(byAxis(layout(nodes, plain, { direction })), targets, direction);
    }
  });

  // Pairs of nodes in one column whose order differs between two layouts.
  const flips = (before, after) => {
    const old = new Map(before.nodes.map((n) => [n.id, n]));
    const kept = after.nodes.filter((n) => old.has(n.id));
    return kept.flatMap((a) =>
      kept.filter((b) => a.x === b.x && old.get(a.id).x === old.get(b.id).x && a.y < b.y !== old.get(a.id).y < old.get(b.id).y && a.id < b.id),
    ).length;
  };

  it("keeps the order of the other nodes when one is added or removed", () => {
    let state = 7;
    const pick = (k) => (state = (state * 48271) % 2147483647) % k;
    let withoutPrevious = 0;
    for (let round = 0; round < 40; round++) {
      const nodes = Array.from({ length: 24 }, (_, i) => ({ id: `n${i}`, width: 40, height: 30 }));
      const edges = Array.from({ length: 40 }, () => {
        const a = pick(23);
        return { source: `n${a}`, target: `n${a + 1 + pick(Math.min(6, 23 - a))}` };
      });
      const before = layout(nodes, edges);
      const more = [[...nodes, { id: "new", width: 40, height: 30 }], [...edges, { source: `n${pick(24)}`, target: "new" }]];
      const gone = `n${pick(24)}`;
      const less = [nodes.filter((n) => n.id !== gone), edges.filter((e) => e.source !== gone && e.target !== gone)];
      for (const [n, e] of [more, less]) {
        assert.equal(flips(before, layout(n, e, { previous: before })), 0);
        assert.equal(flips(before, layout(n, e, { previous: before.nodes })), 0);
        withoutPrevious += flips(before, layout(n, e));
      }
    }
    assert.ok(withoutPrevious > 0, "the graphs do not test anything");
  });

  it("takes React Flow nodes as the previous layout", () => {
    const nodes = ["s", "a", "b"].map((id) => ({ id, measured: { width: 40, height: 40 } }));
    const edges = ["a", "b"].map((id) => ({ id: `s-${id}`, source: "s", target: id }));
    const at = (id, y) => ({ id, position: { x: 80, y }, measured: { width: 40, height: 40 } });
    const y = (previous) => reactFlow(nodes, edges, { previous }).nodes.map((n) => n.position.y);
    const [, a1, b1] = y([at("a", 0), at("b", 60)]);
    const [, a2, b2] = y([at("a", 60), at("b", 0)]);
    assert.ok(a1 < b1 && b2 < a2);
  });

  it("refuses port arrays of the wrong length", () => {
    const f = Float64Array.of(10, 10);
    const [s, t] = [Uint32Array.of(0), Uint32Array.of(1)];
    assert.throws(() => layoutBuffers(f, f, s, t, { portSides: Uint8Array.of(3, 4) }), /two entries per edge/);
    assert.throws(() => layoutBuffers(f, f, s, t, { portSides: Uint8Array.of(3), portOffsets: f }), /two entries per edge/);
  });
});

describe("edges with ports, layer constraints and self-loops", () => {
  const SIDES = ["NORTH", "SOUTH", "EAST", "WEST"];
  const DIRECTIONS = ["RIGHT", "LEFT", "DOWN", "UP"];

  // True if the line from a to b runs through the inside of a node.
  const hits = (a, b, n) =>
    Math.max(a[0], b[0]) > n.x + 0.01 &&
    Math.min(a[0], b[0]) < n.x + n.width - 0.01 &&
    Math.max(a[1], b[1]) > n.y + 0.01 &&
    Math.min(a[1], b[1]) < n.y + n.height - 0.01;

  function check(res, { ownNodes }) {
    for (const e of res.edges) {
      const points = [e.sourcePoint, ...e.bends, e.targetPoint].filter(Boolean);
      for (const [x, y] of points) {
        assert.ok(x >= 0 && y >= 0 && x <= res.width && y <= res.height, `${e.id} leaves the drawing`);
      }
      for (let i = 1; i < points.length; i++) {
        const [a, b] = [points[i - 1], points[i]];
        assert.ok(a[0] === b[0] || a[1] === b[1], `${e.id} is slanted`);
        for (const n of res.nodes) {
          const own = n.id === e.source || n.id === e.target;
          if (!own || ownNodes) assert.ok(!hits(a, b, n), `${e.id} runs through ${n.id}`);
        }
      }
    }
  }

  it("orthogonal edges lead from port to port around every node", async () => {
    await initStratum();
    const nodes = ["a", "b", "c", "d"].map((id, i) => ({
      id,
      width: 60 + 20 * i,
      height: 30 + 10 * i,
      ports: SIDES.map((side) => ({ id: side, side })),
    }));
    for (const direction of DIRECTIONS) {
      for (const sourceHandle of SIDES) {
        for (const targetHandle of SIDES) {
          const edges = [["a", "b"], ["a", "c"], ["b", "d"], ["d", "a"], ["c", "c"]].map(([source, target]) => ({
            id: `${source}${target}`,
            source,
            target,
            sourceHandle,
            targetHandle,
          }));
          const res = layout(nodes, edges, { direction, spacingNodeNode: 10, padding: 0 });
          check(res, { ownNodes: true });
          for (const e of res.edges) {
            const port = (id, side) => res.nodes.find((n) => n.id === id).ports.find((p) => p.id === side);
            const [p, q] = [port(e.source, sourceHandle), port(e.target, targetHandle)];
            assert.deepEqual([e.sourcePoint, e.targetPoint], [[p.x, p.y], [q.x, q.y]]);
          }
        }
      }
    }
  });

  it("edges against a layer constraint do not run through nodes", async () => {
    await initStratum();
    const pins = { a: "FIRST", b: "FIRST", c: "FIRST", y: "LAST", z: "LAST" };
    const nodes = ["a", "b", "c", "m", "x", "y", "z"].map((id) => ({
      id,
      width: 80,
      height: 30,
      layerConstraint: pins[id],
    }));
    const edges = [["a", "c"], ["m", "a"], ["x", "b"], ["y", "m"], ["y", "z"], ["z", "a"], ["m", "x"]].map(
      ([source, target]) => ({ id: source + target, source, target }),
    );
    for (const direction of DIRECTIONS) {
      for (const layering of ["longest_path", "network_simplex"]) {
        const res = layout(nodes, edges, { direction, layering });
        check(res, { ownNodes: false });
        const along = direction === "RIGHT" || direction === "LEFT" ? "x" : "y";
        const at = Object.fromEntries(res.nodes.map((n) => [n.id, n[along]]));
        assert.ok(at.a === at.b && at.b === at.c && at.y === at.z && at.a !== at.y);
      }
    }
  });

  it("a self-loop on a node without a size stays on one side of it", () => {
    const { nodes, edges } = layout(
      [{ id: "a", width: 0, height: 0 }, { id: "b", width: 50, height: 20 }],
      [{ source: "a", target: "a" }],
      { direction: "RIGHT" },
    );
    assert.equal(edges[0].bends.length, 4);
    assert.ok(edges[0].bends.every(([x, y]) => x === nodes[0].x && y < nodes[0].y));
  });

  it("self-loops stay inside the drawing and off the nodes next to them", async () => {
    await initStratum();
    const nodes = ["a", "b", "c"].map((id) => ({ id, width: 80, height: 30 }));
    const edges = ["a", "b", "b", "b", "c"].map((id, i) => ({ id: `e${i}`, source: id, target: id }));
    for (const direction of DIRECTIONS) {
      for (const padding of [0, 12]) {
        check(layout(nodes, edges, { direction, padding, spacingNodeNode: 10 }), { ownNodes: false });
      }
    }
  });
});

it("bad node input", async () => {
  await initStratum();
  const twice = [{ id: "a" }, { id: "a" }];
  assert.throws(() => layout(twice, []), /duplicate node id: a/);
  assert.throws(() => layoutCompound(twice, []), /duplicate node id: a/);
  const [node] = layout([{ id: "a", width: NaN, height: -5 }], []).nodes;
  assert.deepEqual([node.width, node.height], [0, 0]);
  assert.throws(() => layout([{ id: "a" }], [], { previous: {} }), /previous must be/);
});
