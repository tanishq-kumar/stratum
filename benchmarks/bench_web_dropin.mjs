#!/usr/bin/env node
/**
 * Heavy Real-World Web Drop-In Benchmark:
 *   - `stratum-layout/elk`   vs `elkjs@0.12.2`  (same ELK JSON input & output schema)
 *   - `stratum-layout/dagre` vs `dagre@0.8.5`   (same graphlib.Graph API)
 *   - `stratum-layout` `reactFlow()` & `layoutBuffers()`
 *
 * Usage:
 *   node benchmarks/bench_web_dropin.mjs
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), "..");
const JS_BENCH_DIR = "/tmp/stratum-js-bench";
const LARGE_MODELS_DIR = path.resolve(REPO_ROOT, "..", "layerd", "benchmark", "fixtures", "large-models");

const WARMUPS = 2;
const ITERS = 5;
// Same methods for every engine. elkjs and dagre use these by default; Stratum has faster defaults.
const STRATUM_SAME = { layering: "network_simplex", nodePlacement: "brandes_koepf" };
const TIMEOUT_MS = 15000;

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function fmtMs(v) {
  if (v == null || !Number.isFinite(v)) return "n/a";
  return v < 1 ? `${v.toFixed(3)} ms` : `${v.toFixed(2)} ms`;
}

// ---------------------------------------------------------------------------
// Heavy realistic web fixtures
// ---------------------------------------------------------------------------

function makeWorkflow500() {
  // 500-node multi-stage LLM/agent workflow DAG with fan-out, fan-in, and skip edges
  const layers = 25;
  const perLayer = 20;
  const n = layers * perLayer;
  const nodes = [];
  const edges = [];
  for (let l = 0; l < layers; l++) {
    for (let k = 0; k < perLayer; k++) {
      const id = l * perLayer + k;
      nodes.push({ id: `n${id}`, width: 160, height: 56 });
      if (l + 1 < layers) {
        const next1 = (l + 1) * perLayer + k;
        const next2 = (l + 1) * perLayer + ((k + 3) % perLayer);
        edges.push({ id: `e${edges.length}`, source: `n${id}`, target: `n${next1}` });
        if (k % 2 === 0) {
          edges.push({ id: `e${edges.length}`, source: `n${id}`, target: `n${next2}` });
        }
      }
      if (l + 3 < layers && k % 5 === 0) {
        edges.push({ id: `e${edges.length}`, source: `n${id}`, target: `n${(l + 3) * perLayer + k}` });
      }
    }
  }
  return { name: "workflow-500", desc: "LLM/Agent workflow DAG", nodes, edges, compound: false };
}

function makeMicroserviceMesh1500() {
  // 1,500-node layered microservice dependency graph (~2,700 edges)
  const layers = 30;
  const perLayer = 50;
  const nodes = [];
  const edges = [];
  for (let l = 0; l < layers; l++) {
    for (let k = 0; k < perLayer; k++) {
      const id = l * perLayer + k;
      nodes.push({ id: `s${id}`, width: 140, height: 48 });
      if (l + 1 < layers) {
        edges.push({ id: `e${edges.length}`, source: `s${id}`, target: `s${(l + 1) * perLayer + k}` });
        if (k % 2 === 0) {
          edges.push({
            id: `e${edges.length}`,
            source: `s${id}`,
            target: `s${(l + 1) * perLayer + ((k + 7) % perLayer)}`,
          });
        }
      }
      if (l + 2 < layers && k % 4 === 0) {
        edges.push({
          id: `e${edges.length}`,
          source: `s${id}`,
          target: `s${(l + 2) * perLayer + ((k + 1) % perLayer)}`,
        });
      }
    }
  }
  return { name: "microservices-1500", desc: "Service dependency mesh", nodes, edges, compound: false };
}

function makeCompound2000() {
  // 40 nested group containers x 50 nodes each = 2,040 nodes, ~2,500 edges (intra + cross-group)
  const groups = 40;
  const perGroup = 50;
  const nodes = [];
  const edges = [];
  for (let g = 0; g < groups; g++) {
    const gid = `grp_${g}`;
    nodes.push({ id: gid, width: 100, height: 60, isGroup: true });
    for (let k = 0; k < perGroup; k++) {
      const nid = `g${g}_n${k}`;
      nodes.push({ id: nid, parentId: gid, width: 120, height: 40 });
      if (k > 0) {
        edges.push({ id: `e${edges.length}`, source: `g${g}_n${k - 1}`, target: nid });
      }
      if (k >= 4 && k % 4 === 0) {
        edges.push({ id: `e${edges.length}`, source: `g${g}_n${k - 4}`, target: nid });
      }
    }
    if (g > 0) {
      edges.push({
        id: `e${edges.length}`,
        source: `g${g - 1}_n${perGroup - 1}`,
        target: `g${g}_n0`,
      });
    }
  }
  return { name: "compound-2k", desc: "40 nested groups x 50 nodes", nodes, edges, compound: true };
}

function loadRealModel(name, desc) {
  const p = path.join(LARGE_MODELS_DIR, `${name}.json`);
  if (!existsSync(p)) return null;
  const data = JSON.parse(readFileSync(p, "utf8"));
  const n = Number(data.node_count);
  const nodes = new Array(n);
  for (let i = 0; i < n; i++) nodes[i] = { id: `n${i}`, width: 100, height: 40 };
  const edges = data.edges.map(([u, v], idx) => ({ id: `e${idx}`, source: `n${u}`, target: `n${v}` }));
  return { name, desc, nodes, edges, compound: false };
}

function getFixture(name) {
  if (name === "workflow-500") return makeWorkflow500();
  if (name === "microservices-1500") return makeMicroserviceMesh1500();
  if (name === "compound-2k") return makeCompound2000();
  if (name === "gpt2-10") return loadRealModel("gpt2-10", "Real GPT-2 compute graph");
  if (name === "large-dataflow") return loadRealModel("large-dataflow", "Real production dataflow");
  if (name === "transformer-x64") return loadRealModel("transformer-x64", "Real 64-layer Transformer");
  throw new Error(`unknown fixture: ${name}`);
}

function toElkGraph(fx) {
  if (!fx.compound) {
    return {
      id: "root",
      layoutOptions: { "elk.direction": "RIGHT", "elk.layered.layering.strategy": "NETWORK_SIMPLEX", "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF" },
      children: fx.nodes.map((n) => ({ id: n.id, width: n.width, height: n.height })),
      edges: fx.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] })),
    };
  }
  const byId = new Map();
  const rootChildren = [];
  for (const n of fx.nodes) {
    const obj = n.isGroup
      ? { id: n.id, children: [], edges: [] }
      : { id: n.id, width: n.width, height: n.height };
    byId.set(n.id, obj);
    if (!n.parentId) rootChildren.push(obj);
  }
  for (const n of fx.nodes) {
    if (n.parentId) byId.get(n.parentId).children.push(byId.get(n.id));
  }
  const rootEdges = fx.edges.map((e) => ({ id: e.id, sources: [e.source], targets: [e.target] }));
  return {
    id: "root",
    layoutOptions: { "elk.direction": "RIGHT", "elk.layered.layering.strategy": "NETWORK_SIMPLEX", "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF", "elk.hierarchyHandling": "INCLUDE_CHILDREN" },
    children: rootChildren,
    edges: rootEdges,
  };
}

function toFlatBuffers(fx) {
  const n = fx.nodes.length;
  const m = fx.edges.length;
  const idToIdx = new Map();
  const widths = new Float64Array(n);
  const heights = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    idToIdx.set(fx.nodes[i].id, i);
    widths[i] = fx.nodes[i].width;
    heights[i] = fx.nodes[i].height;
  }
  const src = new Uint32Array(m);
  const tgt = new Uint32Array(m);
  for (let i = 0; i < m; i++) {
    src[i] = idToIdx.get(fx.edges[i].source);
    tgt[i] = idToIdx.get(fx.edges[i].target);
  }
  return { widths, heights, src, tgt };
}

// ---------------------------------------------------------------------------
// Worker runner (isolated per engine + fixture so OOM/stack-overflow/timeout is clean)
// ---------------------------------------------------------------------------

async function runWorker(engine, fixtureName) {
  const fx = getFixture(fixtureName);
  if (!fx) {
    process.stdout.write(JSON.stringify({ status: "missing" }));
    return;
  }

  const sdkUrl = pathToFileURL(path.join(REPO_ROOT, "packages", "js", "src", "index.mjs")).href;
  const elkUrl = pathToFileURL(path.join(REPO_ROOT, "packages", "js", "src", "elk.mjs")).href;
  const dagreUrl = pathToFileURL(path.join(REPO_ROOT, "packages", "js", "src", "dagre.mjs")).href;

  const tStart = performance.now();
  const checkTimeout = () => {
    if (performance.now() - tStart > TIMEOUT_MS) {
      process.stdout.write(JSON.stringify({ status: "timeout" }));
      process.exit(0);
    }
  };

  if (engine === "stratum-buffers") {
    if (fx.compound) {
      process.stdout.write(JSON.stringify({ status: "skip" }));
      return;
    }
    const { initStratum, layoutBuffers } = await import(sdkUrl);
    await initStratum({ variant: "fast" });
    const { widths, heights, src, tgt } = toFlatBuffers(fx);
    for (let i = 0; i < WARMUPS; i++) layoutBuffers(widths, heights, src, tgt, STRATUM_SAME);
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      const t0 = performance.now();
      layoutBuffers(widths, heights, src, tgt, STRATUM_SAME);
      samples.push(performance.now() - t0);
    }
    process.stdout.write(JSON.stringify({ status: "ok", median_ms: median(samples) }));
    return;
  }

  if (engine === "stratum-reactflow") {
    const { initStratum, reactFlow } = await import(sdkUrl);
    await initStratum({ variant: "fast" });
    const rfNodes = fx.nodes.map((n) => ({
      id: n.id,
      ...(n.parentId ? { parentId: n.parentId } : {}),
      measured: { width: n.width, height: n.height },
    }));
    const rfEdges = fx.edges.map((e) => ({ id: e.id, source: e.source, target: e.target }));
    for (let i = 0; i < WARMUPS; i++) reactFlow(rfNodes, rfEdges, { direction: "RIGHT", ...STRATUM_SAME });
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      const t0 = performance.now();
      reactFlow(rfNodes, rfEdges, { direction: "RIGHT", ...STRATUM_SAME });
      samples.push(performance.now() - t0);
    }
    process.stdout.write(JSON.stringify({ status: "ok", median_ms: median(samples) }));
    return;
  }

  if (engine === "stratum-elk") {
    const { default: ELK } = await import(elkUrl);
    const elk = new ELK({ variant: "fast" });
    const g = toElkGraph(fx);
    for (let i = 0; i < WARMUPS; i++) await elk.layout(g);
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      const t0 = performance.now();
      await elk.layout(g);
      samples.push(performance.now() - t0);
    }
    process.stdout.write(JSON.stringify({ status: "ok", median_ms: median(samples) }));
    return;
  }

  if (engine === "stratum-dagre") {
    const { default: dagre } = await import(dagreUrl);
    await dagre.initStratum({ variant: "fast" });
    const build = () => {
      const g = new dagre.graphlib.Graph({ compound: fx.compound });
      g.setGraph({ rankdir: "LR", ranker: "network-simplex" });
      g.setDefaultEdgeLabel(() => ({}));
      for (const n of fx.nodes) g.setNode(n.id, { width: n.width, height: n.height });
      if (fx.compound) {
        for (const n of fx.nodes) if (n.parentId) g.setParent(n.id, n.parentId);
      }
      for (const e of fx.edges) g.setEdge(e.source, e.target);
      return g;
    };
    for (let i = 0; i < WARMUPS; i++) dagre.layout(build(), STRATUM_SAME);
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      const g = build();
      const t0 = performance.now();
      dagre.layout(g, STRATUM_SAME);
      samples.push(performance.now() - t0);
    }
    process.stdout.write(JSON.stringify({ status: "ok", median_ms: median(samples) }));
    return;
  }

  const require = createRequire(path.join(JS_BENCH_DIR, "package.json"));

  if (engine === "elkjs") {
    const ELK = require("elkjs");
    const elk = new ELK();
    for (let i = 0; i < WARMUPS; i++) {
      checkTimeout();
      await elk.layout(toElkGraph(fx));
      checkTimeout();
    }
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      checkTimeout();
      const g = toElkGraph(fx);
      const t0 = performance.now();
      await elk.layout(g);
      samples.push(performance.now() - t0);
      checkTimeout();
    }
    process.stdout.write(JSON.stringify({ status: "ok", median_ms: median(samples) }));
    return;
  }

  if (engine === "dagre") {
    const dagre = require("dagre");
    const build = () => {
      const g = new dagre.graphlib.Graph({ compound: fx.compound });
      g.setGraph({ rankdir: "LR", ranker: "network-simplex" });
      g.setDefaultEdgeLabel(() => ({}));
      for (const n of fx.nodes) g.setNode(n.id, { width: n.width, height: n.height });
      if (fx.compound) {
        for (const n of fx.nodes) if (n.parentId) g.setParent(n.id, n.parentId);
      }
      for (const e of fx.edges) g.setEdge(e.source, e.target);
      return g;
    };
    for (let i = 0; i < WARMUPS; i++) {
      checkTimeout();
      dagre.layout(build());
      checkTimeout();
    }
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      checkTimeout();
      const g = build();
      const t0 = performance.now();
      dagre.layout(g);
      samples.push(performance.now() - t0);
      checkTimeout();
    }
    process.stdout.write(JSON.stringify({ status: "ok", median_ms: median(samples) }));
    return;
  }
}

function spawnWorker(engine, fixtureName) {
  const res = spawnSync(process.execPath, [SCRIPT_PATH, "--worker", engine, fixtureName], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: TIMEOUT_MS + 2000,
    killSignal: "SIGKILL",
    maxBuffer: 16 * 1024 * 1024,
  });
  if ((res.error && res.error.code === "ETIMEDOUT") || res.signal) {
    return { status: "timeout" };
  }
  if (res.status !== 0) {
    const err = (res.stderr || res.stdout || "").trim();
    if (err.includes("Maximum call stack size exceeded")) return { status: "crash (stack overflow)" };
    if (err.includes("heap out of memory")) return { status: "crash (OOM)" };
    return { status: `error (${err.split("\n")[0].slice(0, 60)})` };
  }
  const lines = (res.stdout || "").trim().split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trim().startsWith("{")) return JSON.parse(lines[i].trim());
  }
  return { status: "error" };
}

async function main() {
  const wIdx = process.argv.indexOf("--worker");
  if (wIdx >= 0) {
    await runWorker(process.argv[wIdx + 1], process.argv[wIdx + 2]);
    return;
  }

  const fixtures = [
    "workflow-500",
    "microservices-1500",
    "compound-2k",
    "gpt2-10",
    "large-dataflow",
    "transformer-x64",
  ];

  console.log("| Workload | Nodes / Edges | `stratum/elk` | `elkjs` | ELK Speedup | `stratum/dagre` | `dagre` | Dagre Speedup | `stratum.reactFlow` | `stratum.layoutBuffers` |");
  console.log("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|");

  for (const name of fixtures) {
    const fx = getFixture(name);
    if (!fx) continue;

    const sElk = spawnWorker("stratum-elk", name);
    const rElk = spawnWorker("elkjs", name);
    const sDag = spawnWorker("stratum-dagre", name);
    const rDag = spawnWorker("dagre", name);
    const sRf = spawnWorker("stratum-reactflow", name);
    const sBuf = spawnWorker("stratum-buffers", name);

    const fmtCell = (r) => (r.status === "ok" ? fmtMs(r.median_ms) : r.status);
    const speedup = (fast, slow) => {
      if (fast.status !== "ok") return "-";
      if (slow.status === "ok") return `**${(slow.median_ms / fast.median_ms).toFixed(1)}x**`;
      if (slow.status === "timeout" || slow.status.startsWith("crash")) return "**∞**";
      return "-";
    };

    console.log(
      `| \`${name}\` | ${fx.nodes.length.toLocaleString("en-US")} / ${fx.edges.length.toLocaleString("en-US")} | ` +
        `**${fmtCell(sElk)}** | ${fmtCell(rElk)} | ${speedup(sElk, rElk)} | ` +
        `**${fmtCell(sDag)}** | ${fmtCell(rDag)} | ${speedup(sDag, rDag)} | ` +
        `${fmtCell(sRf)} | ${fmtCell(sBuf)} |`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
