// Runs the code of an example away from the page, and sends back every layout it made.
import * as stratum from "./packages/js/src/index.mjs";

const ready = stratum.initStratum({ variant: "fast" }).then(() => {
  // The first few calls are slower, because the browser still compiles the code. They are not shown.
  const nodes = [{ id: "g" }, ..."abcd"].map((n, i) => (n.id ? n : { id: n, width: 80, height: 30, parentId: i > 2 ? "g" : undefined, position: { x: 0, y: 0 } }));
  const edges = ["ab", "ac", "bd", "cd", "aa"].map(([source, target]) => ({ source, target, label: "go" }));
  for (let i = 0; i < 40; i++) {
    stratum.layout(nodes.slice(1), edges);
    stratum.layoutCompound(nodes, edges);
    stratum.reactFlow(nodes, edges);
    stratum.routeEdges(stratum.layout(nodes.slice(1), edges).nodes, edges, { dragging: true });
  }
});
const Program = (async () => {}).constructor;
const FRAMES = 400;

/** ELK JSON: boxes are placed inside their group, and lines inside the group that holds both ends. */
function fromElk(graph) {
  const nodes = [];
  const lines = [...(graph.edges ?? [])];
  const at = new Map([[graph.id, [0, 0]]]);
  const walk = (parent, inside) => {
    const [ox, oy] = at.get(parent.id);
    for (const n of parent.children ?? []) {
      at.set(n.id, [ox + n.x, oy + n.y]);
      nodes.push({ id: n.id, x: ox + n.x, y: oy + n.y, width: n.width, height: n.height, parentId: inside, isGroup: Boolean(n.children?.length) });
      lines.push(...(n.edges ?? []));
      walk(n, n.id);
    }
  };
  walk(graph);
  const edges = lines.map((e) => {
    const [ox, oy] = at.get(e.container) ?? [0, 0];
    const [part] = e.sections;
    const point = (p) => [p.x + ox, p.y + oy];
    return { id: e.id, source: e.sources[0], target: e.targets[0], sourcePoint: point(part.startPoint), bends: (part.bendPoints ?? []).map(point), targetPoint: point(part.endPoint) };
  });
  return { nodes, edges };
}

/** A dagre graph: x and y are the center of a box, and the points of a line start and end at its boxes. */
function fromDagre(g) {
  return {
    nodes: g.nodes().map((id) => { const n = g.node(id); return { id, x: n.x - n.width / 2, y: n.y - n.height / 2, width: n.width, height: n.height, parentId: g.parent(id), isGroup: g.children(id).length > 0 }; }),
    edges: g.edges().map((e) => { const p = g.edge(e).points.map(({ x, y }) => [x, y]); return { id: `${e.v} to ${e.w}`, source: e.v, target: e.w, sourcePoint: p[0], bends: p.slice(1, -1), targetPoint: p.at(-1) }; }),
  };
}

/** Any result as { nodes, edges } in absolute coordinates, with text ids. */
const shape = {
  layout: (r, [nodes, edges]) => ({ nodes: (r.nodes ?? nodes).map((n, i) => ({ ...n, parentId: nodes[i].parentId })), edges: r.edges.map((e, i) => ({ ...e, label: edges[i].label })) }),
  reactFlow(r) {
    const all = new Map(r.nodes.map((n) => [n.id, n]));
    const from = (n) => {
      const up = all.get(n?.parentId);
      const [x, y] = up ? from(up) : [0, 0];
      return n ? [x + n.position.x, y + n.position.y] : [0, 0];
    };
    return {
      nodes: r.nodes.map((n) => { const [x, y] = from(n); return { id: n.id, name: n.data?.label, x, y, width: n.measured.width, height: n.measured.height, parentId: n.parentId }; }),
      edges: r.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, label: e.label, labelPosition: e.labelPosition, bends: (e.bendPoints ?? []).map((p) => [p.x, p.y]), sourcePoint: e.sourcePoint && [e.sourcePoint.x, e.sourcePoint.y], targetPoint: e.targetPoint && [e.targetPoint.x, e.targetPoint.y] })),
    };
  },
  jsonCanvas: (r) => ({
    nodes: r.nodes.map((n) => ({ id: n.id, name: n.text ?? n.label, x: n.x, y: n.y, width: n.width, height: n.height })),
    edges: r.edges.map((e) => ({ id: e.id, source: e.fromNode, target: e.toNode, bends: [] })),
  }),
  layoutBuffers: (r, [w, h, from, to]) => ({
    nodes: Array.from(r.x, (x, i) => ({ id: String(i), x, y: r.y[i], width: w[i], height: h[i] })),
    edges: Array.from(from, (a, i) => {
      const at = r.bendStart[i];
      return { id: `e${i}`, source: String(a), target: String(to[i]), bends: Array.from({ length: r.bendLen[i] }, (_, k) => [r.bendX[at + k], r.bendY[at + k]]) };
    }),
  }),
};
shape.layoutCompound = shape.routeEdges = shape.layout;
shape.fromXyflow = shape.reactFlow;

onmessage = async ({ data: { job, code } }) => {
  const frames = [];
  const said = [];
  const lib = { ...stratum, initStratum: () => ready };
  const keep = (picture) => {
    picture.edges.forEach((e, i) => { e.id = String(e.id ?? i); });
    if (frames.length === FRAMES) frames.pop();
    frames.push(picture);
  };
  for (const [name, plain] of Object.entries(shape)) {
    lib[name] = (...args) => {
      const start = performance.now();
      const r = stratum[name](...args);
      const ms = performance.now() - start;
      const options = args.at(-1) ?? {};
      const flow = String(options.direction ?? "RIGHT");
      keep({ ...plain(r, args), ms, routed: name === "routeEdges", down: flow === "DOWN" || flow === "UP", style: String(options.edgeRouting ?? "ORTHOGONAL").toUpperCase() });
      return r;
    };
  }
  // A graph that stays in the memory of the engine: every layout of it is one picture.
  lib.createGraph = (...args) => {
    const graph = stratum.createGraph(...args);
    const run = graph.layout.bind(graph);
    graph.layout = (options = {}) => {
      const start = performance.now();
      run(options);
      const ms = performance.now() - start;
      const flow = String(options.direction ?? "RIGHT");
      keep({ ...shape.layoutBuffers(graph, [graph.widths, graph.heights, graph.from, graph.to]), ms, down: flow === "DOWN" || flow === "UP", style: String(options.edgeRouting ?? "ORTHOGONAL").toUpperCase() });
      return graph;
    };
    return graph;
  };
  const tell = (...things) => said.push(things.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" "));
  try {
    await ready;
    postMessage({ job, started: true });
    // The import line is for your own project. Here the library is already loaded.
    const body = code.replace(/^[ \t]*import\s*\{([^}]*)\}\s*from\s*["']stratum-layout["'];?/gm, (_, names) => `const {${names.replace(/\bas\b/g, ":")}} = $lib;`);
    // The APIs of elkjs and dagre have their own files, which only their pages need.
    const other = {};
    if (/"stratum-layout\/elk"/.test(code)) {
      const { ELK } = await import("./packages/js/src/elk.mjs");
      other.elk = class extends ELK {
        constructor(options) { super({ ...options, variant: "fast" }); }
        async layout(graph, options) {
          const start = performance.now();
          const r = await super.layout(graph, options);
          const ms = performance.now() - start;
          const flow = String((options?.layoutOptions ?? graph.layoutOptions)?.["elk.direction"]);
          keep({ ...fromElk(r), ms, down: flow === "DOWN" || flow === "UP" });
          return r;
        }
      };
    }
    if (/"stratum-layout\/dagre"/.test(code)) {
      const { default: dagre } = await import("./packages/js/src/dagre.mjs");
      const layout = (g) => {
        const start = performance.now();
        const r = dagre.layout(g);
        const ms = performance.now() - start;
        keep({ ...fromDagre(g), ms, down: !/^(LR|RL)$/i.test(g.graph().rankdir ?? "TB") });
        return r;
      };
      other.dagre = { ...dagre, layout, initStratum: () => ready };
    }
    const program = body.replace(/^[ \t]*import\s+(\w+)\s+from\s*["']stratum-layout\/(elk|dagre)["'];?/gm, "const $1 = $$other.$2;");
    if (/^[ \t]*import\b/m.test(program)) throw new Error('only "stratum-layout" can be imported here');
    await new Program("$lib", "$other", "console", `"use strict";\n${program}`)(lib, other, { ...console, log: tell, info: tell, warn: tell, error: tell });
    postMessage({ job, frames, said });
  } catch (e) {
    postMessage({ job, frames, said, error: String(e?.message ?? e) });
  }
};
