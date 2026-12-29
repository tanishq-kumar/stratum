// Times one engine in Node: stratum-wasm, stratum-elk, stratum-dagre, elkjs or dagre.
// stratum-elk and stratum-dagre get the same graph objects as elkjs and dagre.
// Usage: node run.mjs <engine> <graph.txt> <warmups> <iters>
// A graph that takes over 4 s is laid out once.
import { readFileSync } from "node:fs";

const [engine, file, warmups, iters] = process.argv.slice(2);
const nums = readFileSync(file, "utf8").split(/\s+/).filter(Boolean).map(Number);
const [n, m] = nums;
const at = 2 + 2 * n;
const widths = Float64Array.from({ length: n }, (_, i) => nums[2 + 2 * i]);
const heights = Float64Array.from({ length: n }, (_, i) => nums[3 + 2 * i]);
const src = Uint32Array.from({ length: m }, (_, i) => nums[at + 2 * i]);
const tgt = Uint32Array.from({ length: m }, (_, i) => nums[at + 2 * i + 1]);

// Each returns { build, layout }. Only layout is timed.
const engines = {
  async "stratum-wasm"() {
    const { initStratum, layoutBuffers } = await import("../../../packages/js/src/index.mjs");
    await initStratum({ variant: "fast" });
    const opts = { layering: "network_simplex", nodePlacement: "brandes_koepf" };
    return { build: () => null, layout: () => layoutBuffers(widths, heights, src, tgt, opts) };
  },
  async elkjs() {
    const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
    return forElk(new ELK());
  },
  async "stratum-elk"() {
    const { default: ELK } = await import("../../../packages/js/src/elk.mjs");
    const elk = new ELK({ variant: "fast" });
    await elk.layout({ id: "root", children: [], edges: [] }); // loads the WASM file
    return forElk(elk);
  },
  async dagre() {
    const { default: dagre } = await import("@dagrejs/dagre");
    return forDagre(dagre);
  },
  async "stratum-dagre"() {
    const { default: dagre } = await import("../../../packages/js/src/dagre.mjs");
    await dagre.initStratum({ variant: "fast" });
    return forDagre(dagre);
  },
};

function forElk(elk) {
  const layoutOptions = {
    "elk.algorithm": "layered",
    "elk.direction": "RIGHT",
    "elk.layered.layering.strategy": "NETWORK_SIMPLEX",
    "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    "elk.edgeRouting": "ORTHOGONAL",
    "elk.spacing.nodeNode": "20",
    "elk.layered.spacing.nodeNodeBetweenLayers": "20",
  };
  const build = () => ({
    id: "root",
    layoutOptions,
    children: Array.from(widths, (width, i) => ({ id: `n${i}`, width, height: heights[i] })),
    edges: Array.from(src, (s, i) => ({ id: `e${i}`, sources: [`n${s}`], targets: [`n${tgt[i]}`] })),
  });
  return { build, layout: (g) => elk.layout(g) };
}

function forDagre(dagre) {
  const build = () => {
    const g = new dagre.graphlib.Graph({ multigraph: true });
    g.setGraph({ rankdir: "LR", ranker: "network-simplex", nodesep: 20, ranksep: 20 });
    g.setDefaultEdgeLabel(() => ({}));
    widths.forEach((width, i) => g.setNode(String(i), { width, height: heights[i] }));
    src.forEach((s, i) => g.setEdge(String(s), String(tgt[i]), {}, String(i)));
    return g;
  };
  return { build, layout: (g) => dagre.layout(g) };
}

const { build, layout } = await engines[engine]();
const run = async () => {
  const g = build();
  const t0 = performance.now();
  await layout(g);
  return performance.now() - t0;
};

const BUDGET_MS = 4_000;
let times = [await run()];
if (times[0] < BUDGET_MS) {
  for (let i = 1, spent = times[0]; i < Number(warmups) && spent < BUDGET_MS; i++) spent += await run();
  times = [];
  for (let spent = 0; times.length < Number(iters) && spent < BUDGET_MS; spent += times.at(-1)) times.push(await run());
}
console.log(JSON.stringify({ times_ns: times.map((t) => Math.round(t * 1e6)) }));
