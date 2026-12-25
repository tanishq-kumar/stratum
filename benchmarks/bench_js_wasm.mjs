#!/usr/bin/env node
/**
 * Reproducible Native Blood + JS/WASM benchmark (issue #50).
 *
 * Compares:
 *   1. Native Blood CLI:      ./build/bin/stratum bench 1000 | 10000 | 100000
 *   2. Stratum Blood WASM:    packages/js/wasm/stratum.fast.wasm (--opt 3)
 *                             packages/js/wasm/stratum.wasm      (--opt z)
 *      via packages/js/src/index.mjs `layoutBuffers` and `layout`
 *      in Node.js and Bun (if available).
 *   3. JS comparators:        dagre + elkjs installed in /tmp/stratum-js-bench
 *      on chain-64, chain-1k, tree-1023, grid-32x32, layered-10k, gpt2-10
 *      (fixtures that exceed a 15s cap are skipped/marked timeout).
 *   4. Reference numbers:     native Blood + py-layerd read from
 *      benchmarks/results/results.json.
 *
 * Usage:
 *   node benchmarks/bench_js_wasm.mjs [--json /tmp/results.json]
 *
 * Worker modes (used internally):
 *   node benchmarks/bench_js_wasm.mjs --stratum-worker --variant fast|size
 *   node benchmarks/bench_js_wasm.mjs --comparator-worker --engine dagre|elkjs --fixture NAME
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), "..");
const JS_BENCH_DIR = "/tmp/stratum-js-bench";
const LARGE_MODELS_DIR = path.resolve(REPO_ROOT, "..", "layerd", "benchmark", "fixtures", "large-models");
const CLI_BIN = path.join(REPO_ROOT, "build", "bin", "stratum");
const WASM_DIR = path.join(REPO_ROOT, "packages", "js", "wasm");
const RESULTS_JSON = path.join(REPO_ROOT, "benchmarks", "results", "results.json");

const WARMUPS = 3;
const ITERS = 5;
const COMPARATOR_TIMEOUT_MS = 15000;
const COMPARATOR_HARD_TIMEOUT_MS = 17000;

const FIXTURE_NAMES = [
  "chain-64",
  "chain-1k",
  "tree-1023",
  "grid-32x32",
  "layered-10k",
  "gpt2-10",
  "large-dataflow",
  "transformer-x64",
  "chain-100k",
];

const COMPARATOR_FIXTURES = [
  "chain-64",
  "chain-1k",
  "tree-1023",
  "grid-32x32",
  "layered-10k",
  "gpt2-10",
];

const COMPARATOR_ENGINES = ["dagre", "elkjs"];
const WASM_VARIANTS = ["fast", "size"];

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function fmtBytes(n) {
  return n.toLocaleString("en-US");
}

function fmtMs(ms) {
  if (ms == null || !Number.isFinite(ms)) return "n/a";
  return ms < 1 ? ms.toFixed(4) : ms.toFixed(3);
}

function fmtKiB(bytes) {
  return (bytes / 1024).toFixed(1);
}

// ---------------------------------------------------------------------------
// Fixture generation (matches benchmarks/suite.py exactly)
// ---------------------------------------------------------------------------

function makeChain(n, width, height) {
  const widths = new Float64Array(n).fill(width);
  const heights = new Float64Array(n).fill(height);
  const m = Math.max(0, n - 1);
  const src = new Uint32Array(m);
  const tgt = new Uint32Array(m);
  for (let i = 0; i < m; i++) {
    src[i] = i;
    tgt[i] = i + 1;
  }
  return { widths, heights, src, tgt };
}

function makeSyntheticFixture(name) {
  if (name === "chain-64") return makeChain(64, 100, 40);
  if (name === "chain-1k") return makeChain(1000, 80, 30);
  if (name === "chain-100k") return makeChain(100000, 80, 30);

  if (name === "tree-1023") {
    const n = 1023;
    const widths = new Float64Array(n).fill(80);
    const heights = new Float64Array(n).fill(30);
    const m = n - 1;
    const src = new Uint32Array(m);
    const tgt = new Uint32Array(m);
    for (let i = 0; i < m; i++) {
      src[i] = Math.floor((i + 1) / 2);
      tgt[i] = i + 1;
    }
    return { widths, heights, src, tgt };
  }

  if (name === "grid-32x32") {
    const side = 32;
    const n = side * side;
    const widths = new Float64Array(n).fill(60);
    const heights = new Float64Array(n).fill(30);
    const s = [];
    const t = [];
    for (let r = 0; r < side; r++) {
      for (let c = 0; c < side; c++) {
        const u = r * side + c;
        if (c + 1 < side) {
          s.push(u);
          t.push(u + 1);
        }
        if (r + 1 < side) {
          s.push(u);
          t.push(u + side);
        }
      }
    }
    return {
      widths,
      heights,
      src: Uint32Array.from(s),
      tgt: Uint32Array.from(t),
    };
  }

  if (name === "layered-10k") {
    const n = 10000;
    const widths = new Float64Array(n).fill(100);
    const heights = new Float64Array(n).fill(40);
    const s = [];
    const t = [];
    for (let i = 0; i < n - 1; i++) {
      s.push(i);
      t.push(i + 1);
      if (i + 3 < n) {
        s.push(i);
        t.push(i + 3);
      }
    }
    return {
      widths,
      heights,
      src: Uint32Array.from(s),
      tgt: Uint32Array.from(t),
    };
  }

  return null;
}

function loadFixture(name) {
  const synthetic = makeSyntheticFixture(name);
  if (synthetic) return synthetic;

  const jsonPath = path.join(LARGE_MODELS_DIR, `${name}.json`);
  if (!existsSync(jsonPath)) {
    throw new Error(`fixture ${name}: missing ${jsonPath}`);
  }
  const data = JSON.parse(readFileSync(jsonPath, "utf8"));
  const n = Number(data.node_count);
  const widths = new Float64Array(n).fill(100);
  const heights = new Float64Array(n).fill(40);
  const rawEdges = data.edges;
  const m = rawEdges.length;
  const src = new Uint32Array(m);
  const tgt = new Uint32Array(m);
  for (let i = 0; i < m; i++) {
    src[i] = Number(rawEdges[i][0]);
    tgt[i] = Number(rawEdges[i][1]);
  }
  return { widths, heights, src, tgt };
}

function fixtureToObjects(fx) {
  const n = fx.widths.length;
  const m = fx.src.length;
  const nodes = new Array(n);
  for (let i = 0; i < n; i++) {
    nodes[i] = { id: String(i), width: fx.widths[i], height: fx.heights[i] };
  }
  const edges = new Array(m);
  for (let i = 0; i < m; i++) {
    edges[i] = { id: `e${i}`, source: String(fx.src[i]), target: String(fx.tgt[i]) };
  }
  return { nodes, edges };
}

// ---------------------------------------------------------------------------
// Same methods for every engine: network simplex layering and Brandes-Koepf placement.
// They are the defaults of elkjs and dagre; Stratum's own defaults are faster but do less work.
// ---------------------------------------------------------------------------

const STRATUM_SAME = { layering: "network_simplex", nodePlacement: "brandes_koepf" };
const ELK_SAME = {
  "elk.algorithm": "layered",
  "elk.direction": "RIGHT",
  "elk.layered.layering.strategy": "NETWORK_SIMPLEX",
  "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
};

// ---------------------------------------------------------------------------
// Timing helpers
// ---------------------------------------------------------------------------

function benchSync(fn, warmups = WARMUPS, iters = ITERS) {
  for (let i = 0; i < warmups; i++) fn();
  const samples = [];
  for (let i = 0; i < iters; i++) {
    const t0 = performance.now();
    fn();
    const dt = performance.now() - t0;
    samples.push(dt);
  }
  return { median_ms: median(samples), samples_ms: samples };
}

// ---------------------------------------------------------------------------
// Worker: Stratum WASM (Node or Bun)
// ---------------------------------------------------------------------------

async function runStratumWorker(variant) {
  const sdkPath = path.join(REPO_ROOT, "packages", "js", "src", "index.mjs");
  const { initStratum, layoutBuffers, layout, stratumVersion } = await import(pathToFileURL(sdkPath).href);
  const abiVersion = await initStratum({ variant });
  const runtime = process.versions.bun
    ? `bun ${process.versions.bun}`
    : `node ${process.version}`;

  const fixtures = {};
  for (const name of FIXTURE_NAMES) {
    const fx = loadFixture(name);
    const { nodes, edges } = fixtureToObjects(fx);
    const lb = benchSync(() => layoutBuffers(fx.widths, fx.heights, fx.src, fx.tgt, STRATUM_SAME));
    const lbFast = benchSync(() => layoutBuffers(fx.widths, fx.heights, fx.src, fx.tgt));
    const lay = benchSync(() => layout(nodes, edges, STRATUM_SAME));
    fixtures[name] = {
      nodes: fx.widths.length,
      edges: fx.src.length,
      layoutBuffers: lb,
      layoutBuffersFastSettings: lbFast,
      layout: lay,
    };
  }

  process.stdout.write(
    JSON.stringify({
      runtime,
      variant,
      abi_version: abiVersion,
      stratum_version_call: stratumVersion(),
      fixtures,
    }),
  );
}

// ---------------------------------------------------------------------------
// Worker: JS comparators (dagre / elkjs)
// ---------------------------------------------------------------------------

async function runComparatorWorker(engine, fixture) {
  const pkgJson = path.join(JS_BENCH_DIR, "package.json");
  if (!existsSync(pkgJson)) {
    throw new Error(`${JS_BENCH_DIR}/package.json missing — install dagre/elkjs there first`);
  }
  const require = createRequire(pkgJson);

  if (engine === "dagre") {
    const dagre = require("dagre");
    const fx = loadFixture(fixture);
    const n = fx.widths.length;
    const m = fx.src.length;
    const nodeIds = Array.from({ length: n }, (_, i) => String(i));
    const edgePairs = Array.from({ length: m }, (_, i) => [String(fx.src[i]), String(fx.tgt[i])]);

    const buildGraph = () => {
      const g = new dagre.graphlib.Graph();
      g.setGraph({ rankdir: "LR", ranker: "network-simplex" });
      g.setDefaultEdgeLabel(() => ({}));
      for (let i = 0; i < n; i++) {
        g.setNode(nodeIds[i], { width: fx.widths[i], height: fx.heights[i] });
      }
      for (let i = 0; i < m; i++) {
        g.setEdge(edgePairs[i][0], edgePairs[i][1]);
      }
      return g;
    };

    const tStart = performance.now();
    const elapsed = () => performance.now() - tStart;
    // warmups
    for (let i = 0; i < WARMUPS; i++) {
      if (elapsed() > COMPARATOR_TIMEOUT_MS) {
        process.stdout.write(JSON.stringify({ status: "timeout", engine, fixture, elapsed_ms: elapsed() }));
        return;
      }
      const g = buildGraph();
      dagre.layout(g);
    }
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      if (elapsed() > COMPARATOR_TIMEOUT_MS) {
        process.stdout.write(JSON.stringify({ status: "timeout", engine, fixture, elapsed_ms: elapsed() }));
        return;
      }
      const g = buildGraph();
      const t0 = performance.now();
      dagre.layout(g);
      const dt = performance.now() - t0;
      samples.push(dt);
      if (elapsed() > COMPARATOR_TIMEOUT_MS) {
        process.stdout.write(JSON.stringify({ status: "timeout", engine, fixture, elapsed_ms: elapsed() }));
        return;
      }
    }
    process.stdout.write(
      JSON.stringify({
        status: "ok",
        engine,
        fixture,
        nodes: n,
        edges: m,
        median_ms: median(samples),
        samples_ms: samples,
        elapsed_ms: elapsed(),
      }),
    );
    return;
  }

  if (engine === "elkjs") {
    const ELK = require("elkjs");
    const elk = new ELK();
    const fx = loadFixture(fixture);
    const n = fx.widths.length;
    const m = fx.src.length;
    const nodeIds = Array.from({ length: n }, (_, i) => String(i));
    const edgePairs = Array.from({ length: m }, (_, i) => [String(fx.src[i]), String(fx.tgt[i])]);

    const buildGraph = () => ({
      id: "root",
      layoutOptions: ELK_SAME,
      children: Array.from({ length: n }, (_, i) => ({
        id: nodeIds[i],
        width: fx.widths[i],
        height: fx.heights[i],
      })),
      edges: Array.from({ length: m }, (_, i) => ({
        id: `e${i}`,
        sources: [edgePairs[i][0]],
        targets: [edgePairs[i][1]],
      })),
    });

    const tStart = performance.now();
    const elapsed = () => performance.now() - tStart;
    for (let i = 0; i < WARMUPS; i++) {
      if (elapsed() > COMPARATOR_TIMEOUT_MS) {
        process.stdout.write(JSON.stringify({ status: "timeout", engine, fixture, elapsed_ms: elapsed() }));
        return;
      }
      const g = buildGraph();
      await elk.layout(g);
      if (elapsed() > COMPARATOR_TIMEOUT_MS) {
        process.stdout.write(JSON.stringify({ status: "timeout", engine, fixture, elapsed_ms: elapsed() }));
        return;
      }
    }
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      if (elapsed() > COMPARATOR_TIMEOUT_MS) {
        process.stdout.write(JSON.stringify({ status: "timeout", engine, fixture, elapsed_ms: elapsed() }));
        return;
      }
      const g = buildGraph();
      const t0 = performance.now();
      await elk.layout(g);
      const dt = performance.now() - t0;
      samples.push(dt);
      if (elapsed() > COMPARATOR_TIMEOUT_MS) {
        process.stdout.write(JSON.stringify({ status: "timeout", engine, fixture, elapsed_ms: elapsed() }));
        return;
      }
    }
    process.stdout.write(
      JSON.stringify({
        status: "ok",
        engine,
        fixture,
        nodes: n,
        edges: m,
        median_ms: median(samples),
        samples_ms: samples,
        elapsed_ms: elapsed(),
      }),
    );
    return;
  }

  throw new Error(`unknown comparator engine: ${engine}`);
}

// ---------------------------------------------------------------------------
// Parent orchestration helpers
// ---------------------------------------------------------------------------

function runStratumWorkerProcess(runtimeExe, runtimeLabel, variant) {
  const res = spawnSync(runtimeExe, [SCRIPT_PATH, "--stratum-worker", "--variant", variant], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 300000,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) {
    return { status: "error", error: String(res.error) };
  }
  if (res.status !== 0) {
    return {
      status: "error",
      error: `exit ${res.status}: ${(res.stderr || res.stdout || "").trim().slice(0, 500)}`,
    };
  }
  try {
    const parsed = JSON.parse((res.stdout || "").trim());
    parsed.runtime_label = runtimeLabel;
    return parsed;
  } catch (err) {
    return { status: "error", error: `invalid JSON: ${String(err)}; stdout=${(res.stdout || "").slice(0, 300)}` };
  }
}

function runComparatorFixture(engine, fixture) {
  const pkgDir = path.join(JS_BENCH_DIR, "node_modules", engine);
  if (!existsSync(pkgDir)) {
    return { status: "unavailable", engine, fixture, reason: `${engine} not installed in ${JS_BENCH_DIR}` };
  }
  const res = spawnSync(
    process.execPath,
    [SCRIPT_PATH, "--comparator-worker", "--engine", engine, "--fixture", fixture],
    {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: COMPARATOR_HARD_TIMEOUT_MS,
      killSignal: "SIGKILL",
      maxBuffer: 8 * 1024 * 1024,
    },
  );
  if (res.error && res.error.code === "ETIMEDOUT") {
    return {
      status: "timeout",
      engine,
      fixture,
      reason: `exceeded ${COMPARATOR_TIMEOUT_MS / 1000}s cap`,
    };
  }
  if (res.signal) {
    return {
      status: "timeout",
      engine,
      fixture,
      reason: `killed by ${res.signal} (${COMPARATOR_TIMEOUT_MS / 1000}s cap)`,
    };
  }
  if (res.status !== 0) {
    return {
      status: "error",
      engine,
      fixture,
      error: `exit ${res.status}: ${(res.stderr || res.stdout || "").trim().slice(0, 500)}`,
    };
  }
  const lines = (res.stdout || "").trim().split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i].trim();
    if (line.startsWith("{")) {
      try {
        return JSON.parse(line);
      } catch {
        // keep scanning
      }
    }
  }
  return {
    status: "error",
    engine,
    fixture,
    error: `no JSON output: ${(res.stdout || "").slice(0, 300)}`,
  };
}

function runCliBench(nRequested) {
  if (!existsSync(CLI_BIN)) {
    return {
      status: "error",
      n_requested: nRequested,
      error: `missing ${CLI_BIN}; run \`just build-cli\` first`,
    };
  }
  const re =
    /stratum bench \((\d+) nodes, (\d+) edges\): fresh=([0-9.]+)ms \(([0-9.]+) KiB\) \| reused=([0-9.]+)ms \((\d+) allocs\)/;

  const runOnce = () => {
    const res = spawnSync(CLI_BIN, ["bench", String(nRequested)], {
      cwd: REPO_ROOT,
      encoding: "utf8",
      timeout: 120000,
    });
    if (res.error) throw res.error;
    if (res.status !== 0) throw new Error(`exit ${res.status}: ${res.stderr}`);
    const m = re.exec(res.stdout || "");
    if (!m) throw new Error(`unexpected CLI output: ${res.stdout}`);
    return {
      nodes: Number(m[1]),
      edges: Number(m[2]),
      fresh_ms: Number(m[3]),
      fresh_kib: Number(m[4]),
      reused_ms: Number(m[5]),
      allocs: Number(m[6]),
      raw_line: (res.stdout || "").trim(),
    };
  };

  try {
    for (let i = 0; i < WARMUPS; i++) runOnce();
    const runs = [];
    for (let i = 0; i < ITERS; i++) runs.push(runOnce());
    return {
      status: "ok",
      n_requested: nRequested,
      nodes: runs[0].nodes,
      edges: runs[0].edges,
      fresh_ms: median(runs.map((r) => r.fresh_ms)),
      fresh_kib: median(runs.map((r) => r.fresh_kib)),
      reused_ms: median(runs.map((r) => r.reused_ms)),
      allocs: runs[0].allocs,
      runs,
    };
  } catch (err) {
    return { status: "error", n_requested: nRequested, error: String(err) };
  }
}

function measureFile(label, filePath) {
  if (!existsSync(filePath)) {
    return { label, path: filePath, status: "missing" };
  }
  const buf = readFileSync(filePath);
  const gz = gzipSync(buf, { level: 9 });
  return {
    status: "ok",
    label,
    path: filePath,
    bytes: buf.length,
    gzip9_bytes: gz.length,
  };
}

function loadReferenceResults() {
  if (!existsSync(RESULTS_JSON)) return {};
  const groups = JSON.parse(readFileSync(RESULTS_JSON, "utf8"));
  const byFixture = {};
  for (const group of groups) {
    for (const row of group.rows || []) {
      byFixture[row.name] = {
        group: group.title,
        nodes: row.nodes,
        edges: row.edges,
        stratum_blood: row.engines?.stratum_blood ?? null,
        stratum_blood_reuse: row.engines?.stratum_blood_reuse ?? null,
        py_layerd: row.engines?.py_layerd ?? null,
      };
    }
  }
  return byFixture;
}

function findBunExecutable() {
  const homeBun = path.join(os.homedir(), ".bun", "bin", "bun");
  if (existsSync(homeBun)) return homeBun;
  const probe = spawnSync("bun", ["--version"], { encoding: "utf8" });
  if (!probe.error && probe.status === 0) return "bun";
  return null;
}

function pkgVersion(name) {
  const p = path.join(JS_BENCH_DIR, "node_modules", name, "package.json");
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8")).version;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Main orchestration
// ---------------------------------------------------------------------------

async function runAll() {
  const jsonOutIdx = process.argv.indexOf("--json");
  const jsonOutPath = jsonOutIdx >= 0 ? process.argv[jsonOutIdx + 1] : null;

  for (const f of ["stratum.wasm", "stratum.fast.wasm"]) {
    const p = path.join(WASM_DIR, f);
    if (!existsSync(p)) {
      throw new Error(`missing ${p}; run \`just build-wasm\` first`);
    }
  }

  const cli = [1000, 10000, 100000].map((n) => runCliBench(n));

  const nodeExe = process.execPath;
  const bunExe = findBunExecutable();
  const runtimes = [{ label: "node", exe: nodeExe }];
  if (bunExe) {
    runtimes.push({ label: "bun", exe: bunExe });
  } else {
    runtimes.push({ label: "bun", exe: null });
  }

  const wasm = {};
  for (const rt of runtimes) {
    wasm[rt.label] = { status: rt.exe ? "ok" : "unavailable" };
    if (!rt.exe) {
      wasm[rt.label].reason = "bun executable not found";
      continue;
    }
    for (const variant of WASM_VARIANTS) {
      wasm[rt.label][variant] = runStratumWorkerProcess(rt.exe, rt.label, variant);
    }
  }

  const comparators = {};
  for (const engine of COMPARATOR_ENGINES) {
    comparators[engine] = {};
    for (const fixture of COMPARATOR_FIXTURES) {
      comparators[engine][fixture] = runComparatorFixture(engine, fixture);
    }
  }

  const references = loadReferenceResults();

  const bundleSizes = {
    stratum_size: measureFile("stratum.wasm (--opt z)", path.join(WASM_DIR, "stratum.wasm")),
    stratum_fast: measureFile("stratum.fast.wasm (--opt 3)", path.join(WASM_DIR, "stratum.fast.wasm")),
    dagre: measureFile(
      "dagre/dist/dagre.min.js",
      path.join(JS_BENCH_DIR, "node_modules", "dagre", "dist", "dagre.min.js"),
    ),
    elkjs: measureFile(
      "elkjs/lib/elk.bundled.js",
      path.join(JS_BENCH_DIR, "node_modules", "elkjs", "lib", "elk.bundled.js"),
    ),
  };

  const env = {
    date: new Date().toISOString().slice(0, 10),
    platform: `${os.platform()} ${os.arch()}`,
    os_release: os.release(),
    cpus: os.cpus()[0]?.model ?? "unknown",
    cpu_count: os.cpus().length,
    node_version: process.version,
    bun_version: bunExe
      ? (spawnSync(bunExe, ["--version"], { encoding: "utf8" }).stdout || "").trim()
      : null,
    dagre_version: pkgVersion("dagre"),
    elkjs_version: pkgVersion("elkjs"),
    warmups: WARMUPS,
    iters: ITERS,
    comparator_timeout_ms: COMPARATOR_TIMEOUT_MS,
  };

  const payload = {
    env,
    command: `node benchmarks/bench_js_wasm.mjs`,
    fixture_names: FIXTURE_NAMES,
    bundle_sizes: bundleSizes,
    cli,
    wasm,
    comparators,
    references,
  };

  if (jsonOutPath) {
    writeFileSync(jsonOutPath, JSON.stringify(payload, null, 2));
  }

  process.stdout.write(renderMarkdown(payload));
}

// ---------------------------------------------------------------------------
// Markdown rendering
// ---------------------------------------------------------------------------

function renderMarkdown(r) {
  const lines = [];
  const e = r.env;
  lines.push("# Raw Benchmark Results (bench_js_wasm.mjs)");
  lines.push("");
  lines.push(`- Date: ${e.date}`);
  lines.push(`- Platform: ${e.platform} (${e.os_release}), ${e.cpus} x ${e.cpu_count}`);
  lines.push(`- Node.js: ${e.node_version}`);
  lines.push(`- Bun: ${e.bun_version ?? "unavailable"}`);
  lines.push(`- dagre: ${e.dagre_version ?? "unavailable"}; elkjs: ${e.elkjs_version ?? "unavailable"}`);
  lines.push(`- Methodology: warmups=${e.warmups}, iters=${e.iters}, median wall-time (ms)`);
  lines.push(`- Comparator timeout cap: ${e.comparator_timeout_ms} ms per fixture`);
  lines.push("");

  // Bundle sizes
  lines.push("## Bundle Sizes (raw + gzip -9)");
  lines.push("");
  lines.push("| Artifact | Raw bytes | Raw KiB | Gzip-9 bytes | Gzip-9 KiB |");
  lines.push("|---|---:|---:|---:|---:|");
  for (const key of ["stratum_size", "stratum_fast", "dagre", "elkjs"]) {
    const b = r.bundle_sizes[key];
    if (!b || b.status !== "ok") {
      lines.push(`| ${key} | n/a | n/a | n/a | n/a |`);
      continue;
    }
    lines.push(
      `| ${b.label} | ${fmtBytes(b.bytes)} | ${fmtKiB(b.bytes)} | ${fmtBytes(b.gzip9_bytes)} | ${fmtKiB(b.gzip9_bytes)} |`,
    );
  }
  lines.push("");

  // CLI
  lines.push("## Native Blood CLI (`./build/bin/stratum bench <n>`)");
  lines.push("");
  lines.push("| Requested n | Nodes | Edges | Fresh median (ms) | Fresh KiB | Reused median (ms) | Reused allocs |");
  lines.push("|---:|---:|---:|---:|---:|---:|---:|");
  for (const c of r.cli) {
    if (c.status !== "ok") {
      lines.push(`| ${c.n_requested} | error | - | - | - | - | - |`);
      continue;
    }
    lines.push(
      `| ${c.n_requested} | ${c.nodes} | ${c.edges} | ${fmtMs(c.fresh_ms)} | ${c.fresh_kib.toFixed(1)} | ${fmtMs(c.reused_ms)} | ${c.allocs} |`,
    );
  }
  lines.push("");

  // WASM per runtime
  for (const rt of ["node", "bun"]) {
    lines.push(`## Stratum WASM — ${rt === "node" ? "Node.js" : "Bun"}`);
    lines.push("");
    const rtData = r.wasm[rt];
    if (!rtData || rtData.status !== "ok") {
      lines.push(`unavailable: ${rtData?.reason ?? "unknown"}`);
      lines.push("");
      continue;
    }
    // show worker runtime version
    const ver = rtData.fast?.runtime ?? rtData.size?.runtime ?? rt;
    lines.push(`Runtime: \`${ver}\``);
    lines.push("");
    lines.push(
      "| Fixture | Nodes / Edges | fast (--opt 3) layoutBuffers | fast (--opt 3) layout | size (--opt z) layoutBuffers | size (--opt z) layout |",
    );
    lines.push("|---|---:|---:|---:|---:|---:|");
    for (const name of r.fixture_names) {
      const fast = rtData.fast?.fixtures?.[name];
      const size = rtData.size?.fixtures?.[name];
      if (!fast || !size) {
        lines.push(`| \`${name}\` | error | n/a | n/a | n/a | n/a |`);
        continue;
      }
      lines.push(
        `| \`${name}\` | ${fast.nodes.toLocaleString("en-US")} / ${fast.edges.toLocaleString("en-US")} | ` +
          `${fmtMs(fast.layoutBuffers.median_ms)} | ${fmtMs(fast.layout.median_ms)} | ` +
          `${fmtMs(size.layoutBuffers.median_ms)} | ${fmtMs(size.layout.median_ms)} |`,
      );
    }
    lines.push("");
  }

  // Comparators
  lines.push("## JS Comparators (dagre / elkjs)");
  lines.push("");
  lines.push("| Fixture | dagre median (ms) | elkjs median (ms) | Status |");
  lines.push("|---|---:|---:|---|");
  for (const fixture of COMPARATOR_FIXTURES) {
    const d = r.comparators.dagre[fixture];
    const k = r.comparators.elkjs[fixture];
    const dCell = d.status === "ok" ? fmtMs(d.median_ms) : d.status;
    const kCell = k.status === "ok" ? fmtMs(k.median_ms) : k.status;
    const status = [d.status !== "ok" ? `dagre:${d.status}` : null, k.status !== "ok" ? `elkjs:${k.status}` : null]
      .filter(Boolean)
      .join("; ");
    lines.push(`| \`${fixture}\` | ${dCell} | ${kCell} | ${status || "ok"} |`);
  }
  lines.push("");

  // References
  lines.push("## Reference Numbers (benchmarks/results/results.json)");
  lines.push("");
  lines.push(
    "| Fixture | Nodes / Edges | Native Blood (ms) | Native Blood algo MiB | Native Blood RSS MiB | py-layerd (ms) | py-layerd RSS MiB |",
  );
  lines.push("|---|---:|---:|---:|---:|---:|---:|");
  for (const name of r.fixture_names) {
    const ref = r.references[name];
    if (!ref) {
      lines.push(`| \`${name}\` | n/a | n/a | n/a | n/a | n/a | n/a |`);
      continue;
    }
    const sb = ref.stratum_blood;
    const pl = ref.py_layerd;
    lines.push(
      `| \`${name}\` | ${ref.nodes.toLocaleString("en-US")} / ${ref.edges.toLocaleString("en-US")} | ` +
        `${fmtMs(sb?.ms)} | ${sb?.algo_mib ?? "n/a"} | ${sb?.rss_mib ?? "n/a"} | ` +
        `${fmtMs(pl?.ms)} | ${pl?.rss_mib ?? "n/a"} |`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const invokedDirectly =
  process.argv[1] != null && path.resolve(process.argv[1]) === path.resolve(SCRIPT_PATH);

if (!invokedDirectly && process.env.STRATUM_BENCH_FORCE_RUN !== "1") {
  // Imported as a module: expose helpers without running the benchmark.
} else if (args.includes("--stratum-worker")) {
  const vi = args.indexOf("--variant");
  const variant = vi >= 0 ? args[vi + 1] : "fast";
  runStratumWorker(variant).catch((err) => {
    process.stderr.write(String(err?.stack || err));
    process.exit(1);
  });
} else if (args.includes("--comparator-worker")) {
  const ei = args.indexOf("--engine");
  const fi = args.indexOf("--fixture");
  const engine = ei >= 0 ? args[ei + 1] : "";
  const fixture = fi >= 0 ? args[fi + 1] : "";
  runComparatorWorker(engine, fixture).catch((err) => {
    process.stderr.write(String(err?.stack || err));
    process.exit(1);
  });
} else {
  runAll().catch((err) => {
    process.stderr.write(String(err?.stack || err));
    process.exit(1);
  });
}
