import assert from "node:assert/strict";
import { describe, it } from "node:test";

import ELK, { elkLayout } from "../src/elk.mjs";
import dagre from "../src/dagre.mjs";

describe("stratum-layout/elk (ELK-compatible entrypoint)", () => {
  it("lays out flat ELK graphs with ports and emits sections", async () => {
    const elk = new ELK();
    const graph = {
      id: "root",
      layoutOptions: {
        "elk.direction": "RIGHT",
        "elk.layered.layering.strategy": "NETWORK_SIMPLEX",
        "elk.spacing.nodeNode": "25",
      },
      children: [
        {
          id: "n1",
          width: 100,
          height: 40,
          ports: [{ id: "p1", layoutOptions: { "elk.port.side": "EAST" } }],
        },
        {
          id: "n2",
          width: 100,
          height: 40,
          ports: [{ id: "p2", layoutOptions: { "elk.port.side": "WEST" } }],
        },
      ],
      edges: [{ id: "e1", sources: ["p1"], targets: ["p2"] }],
    };

    const res = await elk.layout(graph);
    assert.ok(res.width > 0 && res.height > 0);
    assert.ok(res.children[1].x > res.children[0].x);
    assert.equal(res.edges[0].sections.length, 1);
    assert.equal(res.edges[0].sections[0].startPoint.x, res.children[0].x + 100);
    assert.equal(res.edges[0].sections[0].endPoint.x, res.children[1].x);
  });

  it("supports org.eclipse.elk.* long keys, padding strings, defaultLayoutOptions, and DOWN/LEFT/UP", async () => {
    const elk = new ELK({
      defaultLayoutOptions: {
        "org.eclipse.elk.direction": "DOWN",
        "org.eclipse.elk.edgeRouting": "POLYLINE",
        "org.eclipse.elk.padding": "[top=24,left=24,bottom=24,right=24]",
        "org.eclipse.elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      },
    });
    const res = await elk.layout({
      id: "root",
      children: [
        { id: "a", width: 80, height: 40 },
        { id: "b", width: 80, height: 40 },
        { id: "c", width: 80, height: 40 },
      ],
      edges: [
        { id: "e1", sources: ["a"], targets: ["b"] },
        { id: "e2", sources: ["b"], targets: ["c"] },
      ],
    });
    assert.ok(res.children[0].y >= 24 - 1e-6);
    assert.ok(res.children[0].y < res.children[1].y);
    assert.ok(res.children[1].y < res.children[2].y);

    // Synchronous elkLayout() after WASM is initialized + LEFT override
    const leftRes = elkLayout(
      {
        id: "root",
        layoutOptions: { "elk.direction": "LEFT" },
        children: [
          { id: "a", width: 80, height: 40 },
          { id: "b", width: 80, height: 40 },
        ],
        edges: [{ id: "e1", source: "a", target: "b" }],
      },
    );
    assert.ok(leftRes.children[0].x > leftRes.children[1].x);
  });

  it("handles empty graphs, cycles, and self-loops gracefully", async () => {
    const elk = new ELK();
    const empty = await elk.layout({ id: "root", children: [], edges: [] });
    assert.equal(empty.width, 0);
    assert.equal(empty.height, 0);

    const cyclic = await elk.layout({
      id: "root",
      children: [
        { id: "a", width: 80, height: 40 },
        { id: "b", width: 80, height: 40 },
      ],
      edges: [
        { id: "e1", sources: ["a"], targets: ["b"] },
        { id: "e2", sources: ["b"], targets: ["a"] },
        { id: "e3", sources: ["a"], targets: ["a"] },
      ],
    });
    assert.equal(cyclic.edges.length, 3);
    for (const e of cyclic.edges) {
      assert.equal(e.sections.length, 1);
    }
  });

  it("lays out nested ELK compound containers", async () => {
    const elk = new ELK();
    const res = await elk.layout({
      id: "root",
      layoutOptions: { "elk.direction": "RIGHT" },
      children: [
        {
          id: "grp",
          children: [
            { id: "a", width: 80, height: 40 },
            { id: "b", width: 80, height: 40 },
          ],
          edges: [{ id: "e1", sources: ["a"], targets: ["b"] }],
        },
        { id: "ext", width: 80, height: 40 },
      ],
      edges: [{ id: "e2", sources: ["b"], targets: ["ext"] }],
    });

    const grp = res.children[0];
    const ext = res.children[1];
    assert.ok(grp.width > 160);
    assert.ok(grp.children[1].x > grp.children[0].x);
    assert.ok(ext.x > grp.x + grp.width);
  });
});

describe("stratum-layout/elk nested edges", () => {
  it("gives sections relative to the container that holds both ends", async () => {
    const graph = {
      id: "root",
      children: [
        {
          id: "outer",
          children: [
            { id: "g", children: [{ id: "a", width: 80, height: 40 }] },
            { id: "b", width: 80, height: 40 },
          ],
        },
        { id: "c", width: 80, height: 40 },
      ],
      edges: [
        { id: "inside", sources: ["a"], targets: ["b"] },
        { id: "across", sources: ["a"], targets: ["c"] },
        { id: "down", sources: ["outer"], targets: ["a"] },
      ],
    };
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} != ${b}`);
    const elk = new ELK();
    for (const [routing, half] of [["ORTHOGONAL", 1], ["POLYLINE", 0.5]]) {
      const res = await elk.layout(graph, { edgeRouting: routing });
      const [outer, c] = res.children;
      const [g, b] = outer.children;
      const a = g.children[0];
      assert.deepEqual(res.edges.map((e) => e.container), ["outer", "root", "outer"]);
      const [inside, across, down] = res.edges.map((e) => e.sections[0]);
      near(inside.startPoint.x, g.x + a.x + a.width * half);
      near(inside.endPoint.x, b.x + b.width * (1 - half));
      near(across.startPoint.x, outer.x + g.x + a.x + a.width * half);
      near(across.endPoint.x, c.x + c.width * (1 - half));
      if (routing === "ORTHOGONAL") {
        near(down.startPoint.x, 0);
        assert.equal(inside.startPoint.y, inside.bendPoints[0].y);
      }
    }
  });
});

describe("stratum-layout/dagre (dagre-compatible entrypoint)", () => {
  it("lays out a graphlib.Graph with center-origin coordinates and edge points", async () => {
    await dagre.initStratum();
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "LR", nodesep: 20, ranksep: 40, ranker: "network-simplex" });
    g.setDefaultEdgeLabel(() => ({}));
    g.setNode("a", { width: 100, height: 40 });
    g.setNode("b", { width: 120, height: 40 });
    g.setEdge("a", "b");

    dagre.layout(g);

    const a = g.node("a");
    const b = g.node("b");
    assert.ok(b.x > a.x);
    // Center-origin check: a.x >= width/2
    assert.ok(a.x >= 50);
    assert.ok(a.y >= 20);
    assert.ok(g.edge("a", "b").points.length >= 2);
    assert.ok(g.graph().width > 0 && g.graph().height > 0);
  });

  it("supports all rankdir orientations (TB, BT, LR, RL), multigraph edges, and removeNode()", async () => {
    await dagre.initStratum();
    for (const [rankdir, check] of [
      ["TB", (a, b) => b.y > a.y],
      ["BT", (a, b) => b.y < a.y],
      ["LR", (a, b) => b.x > a.x],
      ["RL", (a, b) => b.x < a.x],
    ]) {
      const g = new dagre.graphlib.Graph({ multigraph: true });
      g.setGraph({ rankdir });
      g.setNode("a", { width: 80, height: 30 });
      g.setNode("b", { width: 80, height: 30 });
      g.setNode("tmp", { width: 50, height: 30 });
      g.setEdge("a", "b", { label: "first" }, "e1");
      g.setEdge({ v: "a", w: "b", name: "e2" }, { label: "second" });
      g.setEdge("a", "tmp");
      g.removeNode("tmp");

      assert.equal(g.nodeCount(), 2);
      assert.equal(g.edgeCount(), 2);
      dagre.layout(g);
      assert.ok(check(g.node("a"), g.node("b")), `failed rankdir=${rankdir}`);
      assert.ok(g.edge("a", "b", "e1").points.length >= 2);
      assert.ok(g.edge({ v: "a", w: "b", name: "e2" }).points.length >= 2);
    }
  });

  it("handles empty graphs and cycles cleanly", async () => {
    await dagre.initStratum();
    const empty = new dagre.graphlib.Graph();
    dagre.layout(empty);
    assert.equal(empty.graph().width, 0);
    assert.equal(empty.graph().height, 0);

    const cyclic = new dagre.graphlib.Graph();
    cyclic.setNode("a", { width: 80, height: 40 });
    cyclic.setNode("b", { width: 80, height: 40 });
    cyclic.setEdge("a", "b");
    cyclic.setEdge("b", "a");
    dagre.layout(cyclic);
    assert.ok(Number.isFinite(cyclic.node("a").x));
    assert.ok(Number.isFinite(cyclic.node("b").x));
  });

  it("supports dagre compound graphs via setParent()", async () => {
    await dagre.initStratum();
    const g = new dagre.graphlib.Graph({ compound: true });
    g.setGraph({ rankdir: "TB" });
    g.setNode("group", {});
    g.setNode("c1", { width: 80, height: 30 });
    g.setNode("c2", { width: 80, height: 30 });
    g.setParent("c1", "group");
    g.setParent("c2", "group");
    g.setEdge("c1", "c2");

    assert.deepEqual(g.children("group").sort(), ["c1", "c2"]);
    dagre.layout(g);

    assert.ok(g.node("c2").y > g.node("c1").y);
    assert.ok(g.node("group").height > 60);

    // Edge points start and end on the borders of the two nodes.
    const { points } = g.edge("c1", "c2");
    assert.equal(points[0].y, g.node("c1").y + 15);
    assert.equal(points.at(-1).y, g.node("c2").y - 15);
  });
});
