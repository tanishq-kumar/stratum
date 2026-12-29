// The page with every option: click a value, and the graph and the code change.
import { fold } from "./install.js";
import { drip } from "./logo.js";
import { draw, ends } from "./notes.js";
import { initStratum, layout, layoutCompound } from "./packages/js/src/index.mjs";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const all = (s) => document.querySelectorAll(s);
const { scene, options } = JSON.parse($("#data").textContent);
const picked = () => options.map((o) => ({ ...o, at: Number($(`[name="${o.js}"]:checked`).value) }));
const lines = scene.lines.map((l) => l.split(">"));
const parent = Object.fromEntries(Object.entries(scene.groups).flatMap(([g, ids]) => ids.map((id) => [id, g])));
let lang = "js";
let grouped = false;
let stage;
let before = ""; // the last places and routes

/** The call with only the options that are not at their default. */
function code() {
  const set = picked().filter((o) => o.at);
  if (lang === "js") {
    const call = grouped ? "layoutCompound" : "layout";
    return set.length ? `${call}(nodes, edges, {\n${set.map((o) => `  ${o.js}: ${o.values[o.at][0]},\n`).join("")}});` : `${call}(nodes, edges);`;
  }
  if (lang === "py") {
    const call = grouped ? "stratum.layout_compound" : "stratum.layout";
    return set.length ? `${call}(\n    nodes,\n    edges,\n${set.map((o) => `    ${o.py}=${o.values[o.at][1]},\n`).join("")})` : `${call}(nodes, edges)`;
  }
  const number = (name) => { const o = picked().find((v) => v.blood === name); return o.values[o.at][2]; };
  const fields = set.filter((o) => !o.groups).map((o) => `options.${o.blood} = ${o.values[o.at][2].split(" ")[0]}\n`).join("");
  const out = "mut x, mut y, MOREmut bend_start, mut bend_len, mut bend_x, mut bend_y,\n)";
  return `let options = stratum_core.default_options()\n${fields}${grouped
    ? `stratum_core.layout_compound_routed(\n    widths, heights, parents, from, to, options,\n    ${number("group_padding")}, ${number("group_header_height")},\n    ${out.replace("MORE", "mut w, mut h, ")}`
    : `stratum_core.layout_flat(\n    widths, heights, from, to, options,\n    ${out.replace("MORE", "")}`}`;
}

function show() {
  const chosen = Object.fromEntries(picked().map((o) => [o.js, JSON.parse(o.values[o.at][0])]));
  const boxes = scene.boxes.map((id) => ({ id, width: id.length * 8 + 28, height: 32, parentId: grouped ? parent[id] : undefined }));
  const nodes = grouped ? [...Object.keys(scene.groups).map((id) => ({ id })), ...boxes] : boxes;
  const edges = lines.map(([source, target]) => ({ source, target }));
  const start = performance.now();
  const r = (grouped ? layoutCompound : layout)(nodes, edges, chosen);
  const ms = performance.now() - start;
  r.nodes.forEach((n, i) => { n.parentId = nodes[i].parentId; });
  if (chosen.edgeRouting === "ORTHOGONAL") ends(r);
  if (chosen.edgeRouting === "SPLINES") curves(r);
  // The empty space around the graph is part of the picture, so padding can be seen.
  draw(stage, r, { down: ["DOWN", "UP"].includes(chosen.direction) });
  const now = JSON.stringify([r.nodes, r.edges.map((e) => e.bends), r.width]);
  const same = now === before ? ". this graph stays the same" : "";
  before = now;
  $("#status").textContent = `${Math.round(r.width)} by ${Math.round(r.height)} pixels${grouped ? ", with groups" : ""}, laid out in ${ms < 0.1 ? "under 0.1" : ms.toFixed(1)} ms${same}`;
  words();
}

/** Two bends pull a curve from the middle of one box to the middle of the other. */
function curves(r) {
  const at = new Map(r.nodes.map((n) => [n.id, [n.x + n.width / 2, n.y + n.height / 2]]));
  for (const e of r.edges) {
    if (e.bends.length !== 2 || e.sourcePoint) continue;
    const p = [at.get(e.source), ...e.bends, at.get(e.target)];
    e.bends = Array.from({ length: 23 }, (_, i) => {
      const t = (i + 1) / 24;
      const u = 1 - t;
      return [0, 1].map((k) => u ** 3 * p[0][k] + 3 * u * u * t * p[1][k] + 3 * u * t * t * p[2][k] + t ** 3 * p[3][k]);
    });
  }
}

function words() {
  $("#made code").textContent = code();
  $("#reset").disabled = picked().every((o) => !o.at);
}

function speak(to) {
  lang = to;
  for (const el of all("[data-lang]")) el.hidden = el.dataset.lang !== lang;
  for (const el of all("[data-in]")) el.hidden = !el.dataset.in.split(" ").includes(lang);
  words();
}

fold();
for (const input of all("[name=lang]")) input.addEventListener("change", () => { speak(input.value); try { localStorage.setItem("lang", lang); } catch {} });
for (const o of options) for (const input of all(`[name="${o.js}"]`)) input.addEventListener("change", () => { grouped = picked().some((v) => v.groups && v.at); show(); });
$("#reset").addEventListener("click", () => {
  for (const o of options) $(`[name="${o.js}"][value="0"]`).checked = true;
  grouped = false;
  before = "";
  show();
});
$("#copy").addEventListener("click", async () => {
  const note = $("#copy span");
  try { await navigator.clipboard.writeText(code()); note.textContent = "copied"; } catch { note.textContent = "could not copy"; }
  setTimeout(() => { note.textContent = "copy"; }, 1600);
});

let want = null;
try { want = localStorage.getItem("lang"); } catch {}
const tab = $(`[name=lang][value="${CSS.escape(want ?? "js")}"]`) ?? $("[name=lang]");
tab.checked = true;
speak(tab.value);
try {
  await initStratum({ variant: "fast" });
  // The first calls are slower, because the browser still compiles the engine.
  for (let i = 0; i < 30; i++) for (const f of [layout, layoutCompound]) f(scene.boxes.map((id) => ({ id, width: 60, height: 32 })), lines.map(([source, target]) => ({ source, target })));
  stage = new Stage($("#lab"));
  show();
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  $("#lab").hidden = true;
  $("#problem").textContent = "the graph on this page could not start. it needs WebGL 2 and WebAssembly, which this browser or device does not offer.";
  $("#problem").hidden = false;
}
drip();
