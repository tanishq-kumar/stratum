import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { createGraph, initStratum, layout, layoutCompound, routeEdges } from "../src/index.mjs";
import { getWasmRuntime } from "../src/wasm.mjs";

const size = { width: 100, height: 40 };
const nodes = [{ id: "a", ...size }, { id: "b", ...size }, { id: "c", ...size }];
const edges = [{ id: "ab", source: "a", target: "b", label: "next" }, { id: "ac", source: "a", target: "c" }];

// No input is known to crash the engine, so this hands it an address outside its memory.
const crash = () => {
  const far = 0xfffffff0;
  assert.throws(() => getWasmRuntime().exports.stratum_max_bends_compound(far, far, far, far, far, far), WebAssembly.RuntimeError);
};

describe("after a crash", () => {
  for (const variant of ["size", "fast", "layout"]) {
    it(`the next call works again, with the "${variant}" file`, async () => {
      await initStratum({ variant });
      const before = layout(nodes, edges);
      crash();
      assert.deepEqual(layout(nodes, edges), before);
      crash();
      assert.deepEqual(layoutCompound(nodes, edges).edges.length, 2);
      if (variant !== "layout") {
        crash();
        assert.equal(routeEdges(before.nodes, edges).edges.length, 2);
      }
    });
  }

  describe("with createGraph()", () => {
    beforeEach(() => initStratum());

    it("an old graph says that it was lost, and a new one works", () => {
      const old = createGraph(2, 1);
      crash();
      for (let i = 0; i < 2; i++) assert.throws(() => old.layout(), /this graph was lost/);
      old.free();
      const graph = createGraph(2, 1);
      graph.widths.fill(100);
      graph.heights.fill(40);
      graph.to[0] = 1;
      assert.ok(graph.layout().width > 200);
      graph.free();
    });
  });

  it("initStratum() works too, and can load another file", async () => {
    await initStratum();
    crash();
    const version = await initStratum();
    assert.equal(layout(nodes, edges).nodes.length, 3);
    crash();
    assert.equal(await initStratum({ variant: "fast" }), version);
    assert.equal(layout(nodes, edges).nodes.length, 3);
  });
});
