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
  }
});
const Program = (async () => {}).constructor;
const FRAMES = 400;

/** Any result as { nodes, edges } in absolute coordinates, with text ids. */
const shape = {
  layout: (r, [nodes, edges]) => ({ nodes: r.nodes.map((n, i) => ({ ...n, parentId: nodes[i].parentId })), edges: r.edges.map((e, i) => ({ ...e, label: edges[i].label })) }),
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
shape.layoutCompound = shape.layout;
shape.fromXyflow = shape.reactFlow;

onmessage = async ({ data: { job, code } }) => {
  const frames = [];
  const said = [];
  const lib = { ...stratum, initStratum: () => ready };
  for (const [name, plain] of Object.entries(shape)) {
    lib[name] = (...args) => {
      const start = performance.now();
      const r = stratum[name](...args);
      const ms = performance.now() - start;
      const options = args.at(-1) ?? {};
      const flow = String(options.direction ?? "RIGHT");
      const picture = { ...plain(r, args), ms, down: flow === "DOWN" || flow === "UP", style: String(options.edgeRouting ?? "ORTHOGONAL").toUpperCase() };
      picture.edges.forEach((e, i) => { e.id = String(e.id ?? i); });
      if (frames.length === FRAMES) frames.pop();
      frames.push(picture);
      return r;
    };
  }
  const tell = (...things) => said.push(things.map((v) => (typeof v === "string" ? v : JSON.stringify(v))).join(" "));
  try {
    await ready;
    postMessage({ job, started: true });
    // The import line is for your own project. Here the library is already loaded.
    const body = code.replace(/^[ \t]*import\s*\{([^}]*)\}\s*from\s*["']stratum-layout["'];?/gm, (_, names) => `const {${names.replace(/\bas\b/g, ":")}} = $lib;`);
    if (/^[ \t]*import\b/m.test(body)) throw new Error('only "stratum-layout" can be imported here');
    await new Program("$lib", "console", `"use strict";\n${body}`)(lib, { ...console, log: tell, info: tell, warn: tell, error: tell });
    postMessage({ job, frames, said });
  } catch (e) {
    postMessage({ job, frames, said, error: String(e?.message ?? e) });
  }
};
