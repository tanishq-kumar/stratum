import { initStratum, layout, layoutCompound } from "../packages/js/src/index.mjs";
import { cutEdges, swapped } from "./geometry.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
const OPTIONS = { layering: "network_simplex", nodePlacement: "brandes_koepf", spacingNodeNode: 20, spacingBetweenLayers: 28 };
const narrow = matchMedia("(max-width: 700px)");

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
  const stage = new Stage($("#memory"), { onpick: pick, onadd: split });

  const full = () => graph.nodes.length >= start.nodes.length + names.length;
  const hint = () => ($("#plus").checked ? "Click a + to add a step on that wire." : "Click two boxes to add a step between them.");
  function draw() {
    $("#add").disabled = full();
    stage.adding = $("#plus").checked && !full();
    shown = run(graph, remember.checked && base ? base : undefined);
    const { pairs, ids } = base ? swapped(base, shown, narrow.matches) : { pairs: 0, ids: new Set() };
    stage.show(shown, { hot: ids, fresh: new Set(added ? [added] : []) });
    $("#swapped").textContent = pairs;
    $("#swapped-label").textContent = pairs === 1 ? "pair swapped places" : "pairs swapped places";
    status.textContent = !added ? hint()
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
    if (full()) { status.textContent = "That is enough steps. Start over to add more."; return; }
    if (from && from !== id) { const a = from; choose(null); insert(a, id); return; }
    choose(from === id ? null : id);
    status.textContent = from ? `From ${from}. Now click the box it leads to.` : hint();
  }
  // Puts a step on an edge: a > b becomes a > step > b.
  function split(id) {
    choose(null);
    const [a, b] = id.split(">");
    graph = { ...graph, edges: graph.edges.filter(([s, t]) => s !== a || t !== b) };
    insert(a, b);
    stage.tags.get(added)?.focus({ preventScroll: true });
  }
  function reset() {
    graph = start; base = added = null; edits = 0; choose(null);
    draw();
  }
  $("#add").addEventListener("click", () => { choose(null); insert(...ideas[edits % ideas.length]); });
  $("#reset").addEventListener("click", reset);
  remember.addEventListener("change", draw);
  $("#plus").addEventListener("change", () => { stage.setAdding($("#plus").checked && !full()); if (!from) status.textContent = hint(); });
  narrow.addEventListener("change", reset);
  stage.root.addEventListener("keydown", (e) => { if (e.key === "Escape" && from) { choose(null); draw(); } });
  reset();
}

// 2. The same shop, laid out by both versions.
async function wires() {
  const stage = new Stage($("#wires"), { wire: 1.7 });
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
/** 10,000 nodes in layers of changing width. Every seed gives another graph. */
function tenThousand(seed) {
  const rand = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const layers = [];
  for (let left = 10000, w = 60 + rand(40); left > 0; w = Math.min(Math.max(w + rand(25) - 12, 30), 120)) {
    layers.push(Math.min(w, left));
    left -= w;
  }
  const nodes = Array.from({ length: 10000 }, (_, i) => ({ id: String(i + 1), width: 60, height: 30 }));
  const edges = new Map();
  let above = 0;
  for (let l = 1; l < layers.length; l++) {
    const [p, w] = [layers[l - 1], layers[l]];
    for (let i = 0; i < w; i++) {
      const at = Math.floor((i * p) / w);
      for (const d of [0, rand(3) - 1]) {
        const [s, t] = [above + Math.min(Math.max(at + d, 0), p - 1), above + p + i];
        edges.set(`${s}>${t}`, { id: `${s}>${t}`, source: String(s + 1), target: String(t + 1) });
      }
    }
    above += p;
  }
  return { nodes, edges: [...edges.values()] };
}
/** Zoom and drag with a mouse, a finger, or the keyboard. */
function explore(stage) {
  const { root } = stage;
  const points = new Map();
  let active = false; // the wheel scrolls the page until the graph has been used
  const at = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  root.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".tools")) { active = true; return; }
    active = true;
    root.setPointerCapture(e.pointerId);
    points.set(e.pointerId, at(e));
    root.classList.add("dragging");
  });
  root.addEventListener("pointermove", (e) => {
    const old = points.get(e.pointerId);
    if (!old) return;
    const now = at(e);
    const other = [...points].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      const far = (p) => Math.hypot(p[0] - other[0], p[1] - other[1]) || 1;
      stage.zoom(far(now) / far(old), (now[0] + other[0]) / 2, (now[1] + other[1]) / 2);
    } else stage.pan(now[0] - old[0], now[1] - old[1]);
    points.set(e.pointerId, now);
  });
  for (const type of ["pointerup", "pointercancel"]) {
    root.addEventListener(type, (e) => { points.delete(e.pointerId); if (!points.size) root.classList.remove("dragging"); });
  }
  root.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !points.size) active = false; });
  root.addEventListener("wheel", (e) => {
    const out = e.deltaY > 0;
    if (!(active || e.ctrlKey || e.metaKey) || (out && stage.view.z === 1 && !e.ctrlKey)) return;
    e.preventDefault();
    const step = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    stage.zoom(Math.exp(-Math.min(Math.max(step, -120), 120) * (e.ctrlKey ? 0.01 : 0.0025)), ...at(e));
  }, { passive: false });
  root.addEventListener("dblclick", (e) => { if (!e.target.closest(".tools")) stage.zoom(2.5, ...at(e)); });
  root.addEventListener("keydown", (e) => {
    const move = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[e.key];
    if (e.target !== root || e.ctrlKey || e.metaKey) return;
    if (move && stage.view.z > 1) stage.pan(...move);
    else if (e.key === "+" || e.key === "=") stage.zoom(1.5);
    else if (e.key === "-") stage.zoom(1 / 1.5);
    else if (e.key === "0") stage.look(1, 0, 0);
    else return;
    e.preventDefault();
  });
  $("#zoom-in").addEventListener("click", () => stage.zoom(1.8));
  $("#zoom-out").addEventListener("click", () => stage.zoom(1 / 1.8));
  $("#fit").addEventListener("click", () => { stage.look(1, 0, 0); root.focus({ preventScroll: true }); });
}
function own() {
  const stage = new Stage($("#own"), {
    onview: ({ z }) => {
      $("#fit").hidden = z === 1;
      stage?.root.classList.toggle("zoomed", z > 1);
    },
  });
  explore(stage);
  const text = $("#graph");
  const message = $("#own-status");
  const big = () => { show(tenThousand(1 + Math.floor(Math.random() * 1e9))); $("#refresh").hidden = false; };
  $("#refresh").addEventListener("click", big);
  const show = (g) => {
    $("#refresh").hidden = true;
    const options = { ...OPTIONS, direction: narrow.matches ? "DOWN" : "RIGHT" };
    let r = layout(g.nodes, g.edges, options);
    // Browsers round their clocks, so time many runs together.
    let runs = 0;
    const t0 = performance.now();
    let t1 = t0;
    while (runs < 5 || (t1 - t0 < 60 && runs < 5000)) { r = layout(g.nodes, g.edges, options); runs++; t1 = performance.now(); }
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
      if (b.dataset.sample === "10k") { text.value = ""; big(); return; }
      text.value = SAMPLES[b.dataset.sample];
      update();
    });
  }
  narrow.addEventListener("change", () => { if (text.value) update(); });
  text.value = SAMPLES.attention;
  update();
}

try {
  await initStratum({ variant: "fast" });
  memory();
  own();
  await wires();
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  $("#problem").hidden = false;
}
