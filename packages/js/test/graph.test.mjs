import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { createGraph, initStratum, layout, layoutBuffers } from "../src/index.mjs";

const RESULTS = ["x", "y", "bendStart", "bendLen", "bendX", "bendY", "width", "height", "totalBends"];

function randomGraph(random, n, m) {
  const pick = (count) => Math.floor(random() * count);
  return {
    widths: Float64Array.from({ length: n }, () => 40 + pick(100)),
    heights: Float64Array.from({ length: n }, () => 20 + pick(60)),
    from: Uint32Array.from({ length: m }, () => pick(n)),
    to: Uint32Array.from({ length: m }, () => pick(n)),
    labelWidths: Float64Array.from({ length: m }, () => pick(2) * (20 + pick(50))),
    labelHeights: Float64Array.from({ length: m }, () => 16),
    portSides: Uint8Array.from({ length: 2 * m }, () => pick(5)),
    portOffsets: Float64Array.from({ length: 2 * m }, () => pick(20)),
    constraints: Uint8Array.from({ length: n }, () => (pick(8) === 0 ? 1 + pick(2) : 0)),
    previousMiddles: Float64Array.from({ length: n }, () => (pick(4) === 0 ? NaN : pick(500))),
  };
}

function seeded(seed) {
  return () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
}

const KEYS = {
  labels: ["labelWidths", "labelHeights"],
  ports: ["portSides", "portOffsets"],
  constraints: ["constraints"],
  previous: ["previousMiddles"],
};

describe("createGraph()", () => {
  before(() => initStratum());

  it("gives the same result as layoutBuffers(), with every mix of extras", () => {
    const random = seeded(7);
    for (let round = 0; round < 64; round++) {
      const [n, m] = [1 + Math.floor(random() * 40), Math.floor(random() * 60)];
      const input = randomGraph(random, n, m);
      const names = Object.keys(KEYS).filter((_, bit) => (round >> bit) & 1);
      const keys = names.flatMap((name) => KEYS[name]);
      const options = { direction: ["RIGHT", "LEFT", "DOWN", "UP"][round % 4], nodePlacement: round % 3 ? "SIMPLE" : "BRANDES_KOEPF" };
      const graph = createGraph(n, m, Object.fromEntries(names.map((name) => [name, true])));
      for (const key of ["widths", "heights", "from", "to", ...keys]) graph[key].set(input[key]);

      const expected = layoutBuffers(input.widths, input.heights, input.from, input.to, {
        ...options,
        ...Object.fromEntries(keys.map((key) => [key, input[key]])),
      });
      assert.equal(graph.layout(options), graph);
      for (const key of names.includes("labels") ? [...RESULTS, "labelLo", "labelHi"] : RESULTS) {
        assert.deepEqual(graph[key], expected[key], `${key} in round ${round}`);
      }
      graph.free();
    }
  });

  it("does not copy: input and result are in the memory of the engine", () => {
    const graph = createGraph(2, 1);
    graph.widths.fill(100);
    graph.heights.fill(40);
    graph.to[0] = 1;
    graph.layout();
    for (const key of ["widths", "heights", "from", "to", "x", "y", "bendStart", "bendLen", "bendX", "bendY"]) {
      assert.equal(graph[key].buffer, graph.x.buffer, key);
    }
    // The same array each time, so reading it in a loop makes no new ones.
    assert.equal(graph.x, graph.x);
    graph.free();
  });

  it("can change and lay out again", () => {
    const graph = createGraph(3, 2);
    graph.widths.fill(100);
    graph.heights.fill(40);
    graph.to.set([1, 2]);
    graph.layout({ direction: "DOWN" });
    const first = graph.width;
    graph.widths[1] = 300;
    assert.equal(graph.layout({ direction: "DOWN" }).width, first + 200);
    // Node 2 after node 1.
    graph.from[1] = 1;
    graph.layout({ direction: "DOWN" });
    assert.ok(graph.y[2] > graph.y[1]);
    graph.free();
  });

  it("keeps its result while other layouts run and the memory grows", () => {
    const random = seeded(3);
    const input = randomGraph(random, 30, 45);
    const graph = createGraph(30, 45);
    for (const key of ["widths", "heights", "from", "to"]) graph[key].set(input[key]);
    graph.layout();
    const expected = Object.fromEntries(RESULTS.map((key) => [key, structuredClone(graph[key])]));
    const old = graph.x;

    layout([{ id: "a" }, { id: "b" }], [{ source: "a", target: "b", label: "text" }]);
    const others = [];
    while (old.length > 0) others.push(createGraph(200000, 10));
    // The memory grew: the array from before is empty, and the graph has the current one.
    assert.equal(old.length, 0);
    for (const key of RESULTS) assert.deepEqual(graph[key], expected[key], key);
    for (const key of ["widths", "heights", "from", "to"]) assert.deepEqual(graph[key], input[key], key);
    assert.equal(graph.layout().width, expected.width);
    for (const other of [...others, graph]) other.free();
  });

  it("works on after another WASM file was loaded", async () => {
    const graph = createGraph(2, 1);
    graph.widths.fill(50);
    graph.heights.fill(20);
    graph.to[0] = 1;
    const { width } = graph.layout();
    await initStratum({ variant: "fast" });
    assert.equal(graph.x.length, 2);
    assert.equal(graph.layout().width, width);
    graph.free();
    await initStratum();
  });

  it("gives its memory back", () => {
    const sizes = [];
    for (let round = 0; round < 200; round++) {
      const graph = createGraph(5000, 8000);
      graph.to.fill(1);
      sizes.push(graph.x.buffer.byteLength);
      graph.free();
      graph.free();
    }
    assert.equal(sizes.at(-1), sizes[2]);
  });

  it("says what is wrong", () => {
    assert.throws(() => createGraph(-1, 0), /nodeCount/);
    assert.throws(() => createGraph(1, 0.5), /edgeCount/);
    const graph = createGraph(2, 1);
    assert.equal(graph.labelWidths, null);
    assert.equal(graph.labelLo, null);
    graph.to[0] = 2;
    assert.throws(() => graph.layout(), /edge 0 goes to a node that does not exist/);
    graph.free();
    assert.throws(() => graph.x, /freed/);
    assert.throws(() => graph.layout(), /freed/);
  });

  it("takes an empty graph", () => {
    const graph = createGraph(0, 0);
    assert.equal(graph.layout().width, 0);
    assert.equal(graph.x.length, 0);
    assert.equal(graph.bendX.length, 0);
    graph.free();
  });
});
