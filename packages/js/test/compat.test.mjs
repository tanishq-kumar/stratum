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

/** Whether a point is on the outline of a `{ x, y, width, height }` box with a top-left origin. */
function onBorder(p, box) {
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const [right, bottom] = [box.x + box.width, box.y + box.height];
  const inX = p.x > box.x - 1e-6 && p.x < right + 1e-6;
  const inY = p.y > box.y - 1e-6 && p.y < bottom + 1e-6;
  return inX && inY && (near(p.x, box.x) || near(p.x, right) || near(p.y, box.y) || near(p.y, bottom));
}

const PAIRS = [["a", "b"], ["a", "c"], ["b", "d"], ["c", "d"], ["a", "d"], ["d", "a"], ["b", "b"], ["d", "e"]];

describe("edge ends without ports", () => {
  it("are on the borders of both nodes in ELK sections", async () => {
    const elk = new ELK();
    for (const direction of ["RIGHT", "LEFT", "DOWN", "UP"]) {
      for (const edgeRouting of ["ORTHOGONAL", "POLYLINE"]) {
        const res = await elk.layout({
          id: "root",
          layoutOptions: { "elk.direction": direction, "elk.edgeRouting": edgeRouting },
          children: [..."abcde"].map((id, i) => ({ id, width: 60 + i * 15, height: 30 + i * 8 })),
          edges: PAIRS.map(([s, t]) => ({ id: s + t, sources: [s], targets: [t] })),
        });
        const at = new Map(res.children.map((n) => [n.id, n]));
        for (const e of res.edges) {
          const { startPoint, endPoint } = e.sections[0];
          assert.ok(onBorder(startPoint, at.get(e.sources[0])), `${direction} ${edgeRouting} ${e.id} start`);
          assert.ok(onBorder(endPoint, at.get(e.targets[0])), `${direction} ${edgeRouting} ${e.id} end`);
        }
      }
    }
  });

  it("are on the borders of both nodes in dagre points, without repeated points", async () => {
    await dagre.initStratum();
    for (const rankdir of ["LR", "RL", "TB", "BT"]) {
      const g = new dagre.graphlib.Graph();
      g.setGraph({ rankdir, marginx: 10 });
      g.setDefaultEdgeLabel(() => ({}));
      [..."abcde"].forEach((id, i) => g.setNode(id, { width: 60 + i * 15, height: 30 + i * 8 }));
      for (const [v, w] of PAIRS) g.setEdge(v, w);
      dagre.layout(g);
      const box = (id) => {
        const n = g.node(id);
        return { ...n, x: n.x - n.width / 2, y: n.y - n.height / 2 };
      };
      for (const e of g.edges()) {
        const { points } = g.edge(e);
        assert.ok(onBorder(points[0], box(e.v)), `${rankdir} ${e.v}${e.w} start`);
        assert.ok(onBorder(points.at(-1), box(e.w)), `${rankdir} ${e.v}${e.w} end`);
        for (let i = 1; i < points.length; i++) assert.notDeepEqual(points[i], points[i - 1]);
      }
    }
  });
});

describe("apps that switch from dagre or elkjs", () => {
  it("get three points or more for every dagre edge, also for a flat self-loop", async () => {
    await dagre.initStratum();
    const g = new dagre.graphlib.Graph({ compound: true });
    g.setGraph({});
    g.setNode("group", {});
    for (const id of ["a", "b", "c"]) g.setNode(id, { width: 80, height: 40 });
    g.setParent("a", "group");
    g.setEdge("b", "c", {});
    g.setEdge("c", "c", {});
    dagre.layout(g);
    for (const e of g.edges()) assert.ok(g.edge(e).points.length >= 3, `${e.v} ${e.w}`);
  });

  it("get dagre edges on the borders when layers touch", async () => {
    await dagre.initStratum();
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "LR", ranksep: 0 });
    g.setDefaultEdgeLabel(() => ({}));
    for (const id of ["a", "b", "c"]) g.setNode(id, { width: 80, height: 40 });
    g.setEdge("a", "b");
    g.setEdge("a", "c");
    dagre.layout(g);
    for (const w of ["b", "c"]) {
      const { points } = g.edge("a", w);
      assert.equal(points[0].x, g.node("a").x + 40);
      assert.equal(points.at(-1).x, g.node(w).x - 40);
    }
  });

  it("keep the label of a dagre edge that is set again without one", () => {
    const g = new dagre.graphlib.Graph();
    g.setEdge("a", "b", { label: "x" });
    g.setEdge("a", "b");
    g.setEdge({ v: "a", w: "b" });
    assert.deepEqual(g.edge("a", "b"), { label: "x" });
    g.setEdge("a", "b", { label: "y" });
    assert.deepEqual(g.edge("a", "b"), { label: "y" });
  });

  it("can keep functions in an ELK graph, which is not changed", async () => {
    const onChange = () => {};
    const graph = {
      id: "root",
      children: [{ id: "a", width: 80, height: 40, data: { onChange }, ports: [{ id: "p" }] }, { id: "b", width: 80, height: 40 }],
      edges: [{ id: "e", sources: ["p"], targets: ["b"], labels: [{ text: "hi", width: 20, height: 10 }] }],
    };
    const before = JSON.stringify(graph);
    const res = await new ELK().layout(graph);
    assert.equal(res.children[0].data.onChange, onChange);
    assert.equal(JSON.stringify(graph), before);
    assert.ok(Number.isFinite(res.edges[0].labels[0].x));
  });
});

describe("stratum-layout/dagre edge labels", () => {
  it("makes room for a label and gives its center", async () => {
    await dagre.initStratum();
    const run = (rankdir, label) => {
      const g = new dagre.graphlib.Graph();
      g.setGraph({ rankdir, ranksep: 20 });
      g.setNode("a", { width: 80, height: 32 });
      g.setNode("b", { width: 80, height: 32 });
      g.setEdge("a", "b", label);
      dagre.layout(g);
      return { a: g.node("a"), b: g.node("b"), e: g.edge("a", "b") };
    };
    for (const [rankdir, axis, size] of [["LR", "x", "width"], ["TB", "y", "height"]]) {
      const { a, b, e } = run(rankdir, { width: 90, height: 60, text: "kept" });
      assert.ok(e[axis] - e[size] / 2 >= a[axis] + a[size] / 2, `${rankdir} label is after a`);
      assert.ok(e[axis] + e[size] / 2 <= b[axis] - b[size] / 2, `${rankdir} label is before b`);
      assert.deepEqual([e.width, e.height, e.text], [90, 60, "kept"]);
    }
    const plain = run("LR", { label: "no size" }).e;
    assert.equal(plain.x, undefined);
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
    for (const routing of ["ORTHOGONAL", "POLYLINE"]) {
      const res = await elk.layout(graph, { edgeRouting: routing });
      const [outer, c] = res.children;
      const [g, b] = outer.children;
      const a = g.children[0];
      assert.deepEqual(res.edges.map((e) => e.container), ["outer", "root", "outer"]);
      const [inside, across, down] = res.edges.map((e) => e.sections[0]);
      assert.ok(onBorder(inside.startPoint, { ...a, x: g.x + a.x, y: g.y + a.y }), routing);
      assert.ok(onBorder(inside.endPoint, b), routing);
      assert.ok(onBorder(across.startPoint, { ...a, x: outer.x + g.x + a.x, y: outer.y + g.y + a.y }), routing);
      assert.ok(onBorder(across.endPoint, c), routing);
      if (routing === "ORTHOGONAL") {
        near(down.startPoint.x, 0);
        assert.equal(inside.startPoint.y, inside.bendPoints[0].y);
      }
    }
  });
});

describe("stratum-layout/elk port sides", () => {
  for (const nested of [false, true]) {
    it(`reads them from options and properties, and picks missing ones (${nested ? "nested" : "flat"})`, async () => {
      const children = [
        {
          id: "a", width: 100, height: 60,
          ports: [
            { id: "a1", properties: { side: "SOUTH" } },
            { id: "a2", properties: { "org.eclipse.elk.port.side": "NORTH" } },
            { id: "a3", layoutOptions: { "elk.port.side": "WEST" } },
            { id: "a4" },
          ],
        },
        { id: "b", width: 100, height: 60, ports: [{ id: "b1" }] },
      ];
      const out = await new ELK().layout({
        id: "root",
        children: nested ? [{ id: "box", children }] : children,
        edges: [{ id: "e", sources: ["a4"], targets: ["b1"] }],
      });
      const [a, b] = nested ? out.children[0].children : out.children;
      assert.deepEqual(a.ports.map((p) => [p.x, p.y]), [[50, 60], [50, 0], [0, 30], [100, 30]]);
      assert.deepEqual([b.ports[0].x, b.ports[0].y], [0, 30]);
      const [{ startPoint, endPoint }] = out.edges[0].sections;
      assert.deepEqual(startPoint, { x: a.x + 100, y: a.y + 30 });
      assert.deepEqual(endPoint, { x: b.x, y: b.y + 30 });
    });
  }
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

  it("gives edge labels a place in graphs with parents", async () => {
    await dagre.initStratum();
    const g = new dagre.graphlib.Graph({ compound: true });
    g.setGraph({ rankdir: "TB" });
    g.setNode("group", {});
    for (const id of ["c1", "c2"]) {
      g.setNode(id, { width: 80, height: 30 });
      g.setParent(id, "group");
    }
    g.setEdge("c1", "c2", { width: 200, height: 40 });
    dagre.layout(g);

    const [top, bottom, group, label] = [g.node("c1"), g.node("c2"), g.node("group"), g.edge("c1", "c2")];
    assert.ok(label.y - 20 > top.y + 15 && label.y + 20 < bottom.y - 15);
    assert.ok(group.width >= 200);
    assert.equal(label.x, top.x);
  });
});
