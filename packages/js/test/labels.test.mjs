import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";

import { elkLayout } from "../src/elk.mjs";
import { initStratum, layout, layoutBuffers, reactFlow } from "../src/index.mjs";

// The Python tests read the same file, so both libraries have to produce these positions.
const CASES = JSON.parse(readFileSync(new URL("./fixtures/edge_labels.json", import.meta.url), "utf8"));

function assertClose(actual, expected, message) {
  assert.equal(actual.length, expected.length, message);
  actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) <= 1e-9, `${message}: ${actual} != ${expected}`));
}

function assertNoOverlap(result) {
  const boxes = [...result.nodes, ...result.edges.flatMap((e) => e.labelPosition ?? [])];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      const overlaps =
        a.x < b.x + b.width - 1e-7 &&
        a.x + a.width > b.x + 1e-7 &&
        a.y < b.y + b.height - 1e-7 &&
        a.y + a.height > b.y + 1e-7;
      assert.ok(!overlaps, `${JSON.stringify(a)} overlaps ${JSON.stringify(b)}`);
    }
  }
}

describe("edge labels", () => {
  before(async () => {
    await initStratum();
  });

  for (const c of CASES) {
    for (const direction of ["RIGHT", "LEFT", "DOWN", "UP"]) {
      it(`matches the shared positions: ${c.name}, ${direction}`, () => {
        const res = layout(c.nodes, c.edges, { ...c.options, direction });
        const expected = c.expected[direction];
        assertClose([res.width, res.height], expected.size, "size");
        for (const n of res.nodes) assertClose([n.x, n.y], expected.nodes[n.id], n.id);
        const labeled = res.edges.filter((e) => e.labelPosition);
        assert.deepEqual(labeled.map((e) => e.id), Object.keys(expected.labels));
        for (const e of labeled) {
          const { x, y, width, height } = e.labelPosition;
          assertClose([x, y, width, height], expected.labels[e.id], e.id);
        }
        assertNoOverlap(res);
      });
    }
  }

  it("widens the gap and reports it from layoutBuffers", () => {
    const w = new Float64Array([100, 100]);
    const h = new Float64Array([40, 40]);
    const src = new Uint32Array([0]);
    const tgt = new Uint32Array([1]);
    const res = layoutBuffers(w, h, src, tgt, {
      labelWidths: new Float64Array([200]),
      labelHeights: new Float64Array([20]),
    });
    assert.equal(res.x[1] - res.x[0], 308);
    assert.deepEqual([...res.labelLo], [res.x[0] + 100]);
    assert.deepEqual([...res.labelHi], [res.x[1]]);
    assert.equal(res.width, 432);
    assert.equal(layoutBuffers(w, h, src, tgt).x[1] - res.x[0], 120);
  });

  it("rejects label arrays of the wrong length", () => {
    const two = new Float64Array([1, 1]);
    const src = new Uint32Array([0]);
    const tgt = new Uint32Array([1]);
    assert.throws(() => layoutBuffers(two, two, src, tgt, { labelWidths: two, labelHeights: two }), /per edge/);
    assert.throws(() => layoutBuffers(two, two, src, tgt, { labelWidths: new Float64Array(1) }), /per edge/);
  });

  it("writes React Flow label fields", () => {
    const nodes = [{ id: "a" }, { id: "b" }];
    const edges = [{ id: "e", source: "a", target: "b", label: "next", labelWidth: 120, labelHeight: 18 }];
    const [edge] = reactFlow(nodes, edges).edges;
    assert.equal(edge.label, "next");
    assert.equal(edge.labelPosition.width, 120);
    assert.equal(edge.labelX, edge.labelPosition.cx);
    assert.equal(edge.labelY, edge.labelPosition.cy);
  });

  it("positions ELK labels", () => {
    const graph = {
      id: "root",
      children: [
        { id: "a", width: 80, height: 40 },
        { id: "b", width: 80, height: 40 },
      ],
      edges: [{ id: "e", sources: ["a"], targets: ["b"], labels: [{ text: "a rather long label" }] }],
    };
    const out = elkLayout(graph);
    const [label] = out.edges[0].labels;
    const [a, b] = out.children;
    assert.equal(label.height, 20);
    assert.equal(label.x, a.x + a.width + 4);
    assert.equal(b.x, label.x + label.width + 4);
    assert.equal(graph.edges[0].labels[0].x, undefined);
  });
});
