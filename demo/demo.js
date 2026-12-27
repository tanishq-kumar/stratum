import { initStratum, layout, layoutCompound } from "../packages/js/src/index.mjs";
import { cutEdges, swapped } from "./geometry.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
const OPTIONS = { layering: "network_simplex", nodePlacement: "brandes_koepf", spacingNodeNode: 20, spacingBetweenLayers: 28 };
const narrow = matchMedia("(max-width: 700px)");
const stages = [];

// 1. Add a step to a build pipeline.
function memory() {
  const start = {
    nodes: "source lint types unit build docker e2e perf scan docs staging approve deploy notify".split(" "),
    edges: `source>lint source>types source>unit source>build source>docs build>docker unit>docker lint>scan types>scan build>perf
      docker>e2e docker>staging e2e>approve perf>approve scan>approve staging>approve approve>deploy deploy>notify docs>deploy`
      .trim().split(/\s+/).map((e) => e.split(">")),
  };
  const names = ["fuzz", "audit", "smoke", "canary", "sign", "backup", "review", "tag"];
  const ideas = [["source", "e2e"], ["source", "scan"], ["unit", "approve"], ["docs", "approve"]];
  const remember = $("#remember");
  const status = $("#memory-status");
  let graph, base, shown, added, from, edits;

  const run = (g, previous) => {
    const small = narrow.matches;
    return layout(
      g.nodes.map((id) => ({ id, width: small ? 82 : 104, height: 36 })),
      g.edges.map(([source, target]) => ({ id: `${source}>${target}`, source, target })),
      { ...OPTIONS, direction: small ? "DOWN" : "RIGHT", spacingNodeNode: small ? 10 : 20, previous },
    );
  };
  const stage = new Stage($("#memory"), { onpick: pick });
  stages.push(stage);

  function draw() {
    shown = run(graph, remember.checked && base ? base : undefined);
    const { pairs, ids } = base ? swapped(base, shown, narrow.matches) : { pairs: 0, ids: new Set() };
    stage.show(shown, { hot: ids, fresh: new Set(added ? [added] : []) });
    $("#swapped").textContent = pairs;
    $("#swapped-label").textContent = pairs === 1 ? "pair swapped places" : "pairs swapped places";
    $("#add").disabled = graph.nodes.length >= start.nodes.length + names.length;
    status.textContent = !added ? "Click two boxes to add a step between them."
      : pairs ? `Added ${added}. Boxes in white changed places with a neighbour.`
      : `Added ${added}. Every box kept its order.`;
  }
  function insert(a, b) {
    base = shown;
    added = names[graph.nodes.length - start.nodes.length];
    graph = { nodes: [...graph.nodes, added], edges: [...graph.edges, [a, added], [added, b]] };
    edits++;
    draw();
  }
  function choose(id) { from = id; stage.pick(id); }
  function pick(id) {
    if ($("#add").disabled) { status.textContent = "That is enough steps. Start over to add more."; return; }
    if (from && from !== id) { const a = from; choose(null); insert(a, id); return; }
    choose(from === id ? null : id);
    status.textContent = from ? `From ${from}. Now click the box it leads to.` : "Click two boxes to add a step between them.";
  }
  function reset() {
    graph = start; base = added = null; edits = 0; choose(null);
    draw();
  }
  $("#add").addEventListener("click", () => { choose(null); insert(...ideas[edits % ideas.length]); });
  $("#reset").addEventListener("click", reset);
  remember.addEventListener("change", draw);
  narrow.addEventListener("change", reset);
  stage.root.addEventListener("keydown", (e) => { if (e.key === "Escape" && from) { choose(null); draw(); } });
  reset();
}

// 2. The same shop, laid out by both versions.
async function wires() {
  const stage = new Stage($("#wires"), { wire: 1.7 });
  stages.push(stage);
  const old = await (await fetch(new URL("shop-v0.1.2.json", import.meta.url))).json();
  const holds = new Set(old.nodes.map((n) => n.parent_id).filter(Boolean));
  const now = layoutCompound(
    old.nodes.map((n) => ({ id: n.id, parentId: n.parent_id, ...(holds.has(n.id) ? {} : { width: n.width, height: n.height }) })),
    old.edges.map(({ id, source, target }) => ({ id, source, target })),
    { ...OPTIONS, spacingBetweenLayers: 20 },
  );
  now.nodes.forEach((n) => { n.parentId ??= old.nodes.find((o) => o.id === n.id).parent_id; });
  const draw = () => {
    const r = $("#v-old").checked ? old : now;
    const cut = cutEdges(r);
    stage.show(r, { cut });
    $("#cut").textContent = cut.size;
    $("#cut-label").textContent = `of ${r.edges.length} wires cut through a box`;
  };
  for (const input of document.querySelectorAll("[name=version]")) input.addEventListener("change", draw);
  draw();
}

// 3. Any graph.
const SAMPLES = {
  attention: "embed -> query -> attend\nembed -> key -> attend\nembed -> value -> attend\nembed -> mask -> attend\nattend -> add\nembed -> add\nadd -> mlp -> logits\nadd -> logits",
  release: "commit -> build -> test -> publish\ncommit -> lint -> publish\nbuild -> sign -> publish\npublish -> npm\npublish -> pypi\npublish -> notes\ncommit -> notes",
};
function read(text) {
  const nodes = new Set();
  const edges = new Map();
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const names = line.split("->").map((s) => s.trim());
    if (names.some((s) => !s)) throw new Error(`Line ${i + 1} needs a name on both sides of each arrow.`);
    names.forEach((s) => nodes.add(s));
    for (let k = 1; k < names.length; k++) edges.set(`${names[k - 1]}>${names[k]}`, [names[k - 1], names[k]]);
  });
  if (!nodes.size) throw new Error("Type a line like: build -> test");
  return {
    nodes: [...nodes].map((id) => ({ id, width: Math.max(64, id.length * 10 + 30), height: 36 })),
    edges: [...edges].map(([id, [source, target]]) => ({ id, source, target })),
  };
}
function tenThousand() {
  let seed = 7;
  const rand = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const [rows, cols] = [125, 80];
  const nodes = Array.from({ length: rows * cols }, (_, i) => ({ id: String(i), width: 60, height: 30 }));
  const edges = [];
  for (let i = cols; i < nodes.length; i++) {
    const at = i % cols;
    const above = i - at - cols;
    for (const d of new Set([0, rand(3) - 1])) edges.push({ id: `${i}:${d}`, source: String(above + Math.min(Math.max(at + d, 0), cols - 1)), target: String(i) });
  }
  return { nodes, edges };
}
function own() {
  const stage = new Stage($("#own"));
  stages.push(stage);
  const text = $("#graph");
  const message = $("#own-status");
  const show = (g) => {
    const big = g.nodes.length > 400;
    const options = { ...OPTIONS, direction: narrow.matches ? "DOWN" : "RIGHT" };
    let r = layout(g.nodes, g.edges, options);
    // Browsers round their clocks, so time many runs together.
    let runs = 0;
    const t0 = performance.now();
    let t1 = t0;
    while (t1 - t0 < 60 && runs < 5000) { r = layout(g.nodes, g.edges, options); runs++; t1 = performance.now(); }
    const ms = (t1 - t0) / runs;
    stage.show(r);
    $("#ms").textContent = ms < 0.01 ? "<0.01" : ms < 10 ? ms.toFixed(2) : ms.toFixed(0);
    message.textContent = `${plural(g.nodes.length, "node")}, ${plural(g.edges.length, "edge")}. Average of ${plural(runs, "run")} in this browser.`;
    text.removeAttribute("aria-invalid");
  };
  let wait;
  const update = () => {
    try { show(read(text.value)); }
    catch (e) { message.textContent = e.message; text.setAttribute("aria-invalid", "true"); }
  };
  text.addEventListener("input", () => { clearTimeout(wait); wait = setTimeout(update, 250); });
  for (const b of document.querySelectorAll("[data-sample]")) {
    b.addEventListener("click", () => {
      clearTimeout(wait);
      if (b.dataset.sample === "10k") { text.value = ""; show(tenThousand()); return; }
      text.value = SAMPLES[b.dataset.sample];
      update();
    });
  }
  narrow.addEventListener("change", () => { if (text.value) update(); });
  text.value = SAMPLES.attention;
  update();
}

const pause = $("#pause");
const setPaused = (on) => {
  for (const s of stages) s.pause(on);
  pause.textContent = on ? "Play motion" : "Pause motion";
  pause.dataset.paused = on ? "1" : "";
};
pause.addEventListener("click", () => setPaused(!pause.dataset.paused));

try {
  await initStratum({ variant: "fast" });
  memory();
  own();
  await wires();
  setPaused(matchMedia("(prefers-reduced-motion: reduce)").matches);
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  $("#problem").hidden = false;
}
