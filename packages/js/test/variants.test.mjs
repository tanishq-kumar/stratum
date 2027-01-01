import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { createGraph, initStratum, layout, layoutCompound, reactFlow, routeEdges } from "../src/index.mjs";
import { ELK } from "../src/elk.mjs";

const size = { width: 100, height: 40 };
const nodes = [
  { id: "g" },
  { id: "a", parentId: "g", ...size, ports: [{ id: "out", side: "EAST", offset: 9 }] },
  { id: "b", parentId: "g", ...size },
  { id: "c", ...size },
];
const flat = nodes.slice(1).map(({ parentId, ...node }) => node);
const edges = [
  { id: "ab", source: "a", target: "b", sourcePort: "out", label: "next" },
  { id: "bc", source: "b", target: "c", label: "then" },
  { id: "ac", source: "a", target: "c" },
  { id: "ca", source: "c", target: "a" },
];

async function everyLayout(variant) {
  await initStratum({ variant });
  const results = [];
  for (const direction of ["RIGHT", "DOWN", "LEFT", "UP"]) {
    for (const edgeRouting of ["ORTHOGONAL", "POLYLINE", "SPLINES"]) {
      for (const nodePlacement of ["SIMPLE", "BRANDES_KOEPF"]) {
        const options = { direction, edgeRouting, nodePlacement, layering: "NETWORK_SIMPLEX" };
        results.push(layout(flat, edges, options), layoutCompound(nodes, edges, options), reactFlow(nodes, edges, options));
      }
    }
  }
  const graph = createGraph(3, 2);
  graph.widths.fill(100);
  graph.heights.fill(40);
  graph.to.set([1, 2]);
  graph.layout();
  results.push([...graph.x, ...graph.y, ...graph.bendX]);
  graph.free();
  return results;
}

describe("the layout variant", () => {
  after(() => initStratum());

  it("gives the same layouts as the default", async () => {
    assert.deepEqual(await everyLayout("layout"), await everyLayout("size"));
  });

  it("says that it cannot route edges", async () => {
    const placed = [{ id: "a", x: 0, y: 0, ...size }, { id: "b", x: 200, y: 90, ...size }];
    const edge = [{ source: "a", target: "b" }];
    await initStratum({ variant: "layout" });
    assert.throws(() => routeEdges(placed, edge), /"layout" variant of Stratum cannot route edges/);
    await initStratum();
    assert.equal(routeEdges(placed, edge).edges.length, 1);
  });

  it("works with the ELK class", async () => {
    const graph = { id: "root", children: [{ id: "a", ...size }, { id: "b", ...size }], edges: [{ id: "e", sources: ["a"], targets: ["b"] }] };
    const [small, normal] = [new ELK({ variant: "layout" }), new ELK()];
    assert.deepEqual(await small.layout(structuredClone(graph)), await normal.layout(structuredClone(graph)));
  });
});
