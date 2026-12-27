import { initStratum, layout, layoutCompound } from "../packages/js/src/index.mjs";
import { explore } from "./explore.js";
import { Stage } from "./stage.js";
import { BENCHMARKS, MODELS, benchmark } from "./zoo.js";

const $ = (s) => document.querySelector(s);
const count = (n) => n.toLocaleString("en");
const narrow = matchMedia("(max-width: 700px)");
const all = [...MODELS, ...BENCHMARKS];
const built = new Map();
const stage = new Stage($("#model"), { onview: moved });
let current, result, links, found;

explore(stage, { ontap: (x, y) => light(stage.at(x, y)) });

const label = (id) => current.graph.names?.get(id) ?? id;
const steps = (g) => g.nodes.filter((n) => n.width).length;

/** Lights up a box with everything it reads and feeds. */
function light(n) {
  if (!n) { stage.trace(new Map(), new Set()); describe(); return; }
  const { reads = [], feeds = [] } = links.get(n.id) ?? {};
  stage.trace(new Map([...[...reads.map((e) => e.source), ...feeds.map((e) => e.target)].map((id) => [id, 0.5]), [n.id, 1]]), new Set([...reads, ...feeds].map((e) => e.id)));
  const list = (ids) => (ids.length > 4 ? `${count(ids.length)} boxes` : ids.map(label).join(", ") || "nothing");
  $("#status").textContent = `${label(n.id)} reads ${list(reads.map((e) => e.source))}. feeds ${list(feeds.map((e) => e.target))}.`;
}

function describe() {
  $("#status").textContent = `${count(steps(current.graph))} nodes, ${count(current.graph.edges.length)} edges. average of ${current.runs} runs in this browser.`;
}

/** Keeps the slider in step with the view. */
function moved() {
  if (!result) return;
  const axis = narrow.matches ? 1 : 0;
  const reach = stage.reach()[axis];
  const at = reach ? (reach - [stage.view.x, stage.view.y][axis]) / (2 * reach) : 0.5;
  $("#along").disabled = !reach;
  $("#along").value = Math.round(at * 1000);
  const [low, high] = [stage.next.box[axis], stage.next.box[axis + 2]];
  const middle = (low + high) / 2 - [stage.view.x, stage.view.y][axis] / (stage.fit * stage.view.z);
  const [start, size] = axis ? ["y", "height"] : ["x", "width"];
  const block = reach && [...stage.next.groups].map((id) => stage.next.nodes.get(id)).find((n) => n[start] <= middle && middle <= n[start] + n[size]);
  $("#where").textContent = !reach ? "all" : block ? label(block.id) : `${Math.round(at * 100)}%`;
}

async function open(id) {
  const model = all.find((m) => m.id === id) ?? all[0];
  current = model;
  $(`#m-${model.id}`).checked = true;
  if (!model.graph) model.graph = model.build ? built.get(model.id) : await benchmark(model.id);
  if (current !== model) return; // another one was picked while this one loaded
  const { nodes, edges, names } = model.graph;
  const options = { layering: "network_simplex", nodePlacement: "brandes_koepf", spacingNodeNode: 20, spacingBetweenLayers: 28, direction: narrow.matches ? "DOWN" : "RIGHT" };
  const run = () => (model.build ? layoutCompound(nodes, edges, options) : layout(nodes, edges, options));
  let r = run();
  let runs = 0;
  const t0 = performance.now();
  let t1 = t0;
  while (runs < 5 || (t1 - t0 < 60 && runs < 500)) { r = run(); runs++; t1 = performance.now(); }
  const ms = (t1 - t0) / runs;
  model.runs = runs;
  const parent = new Map(nodes.map((n) => [n.id, n.parentId]));
  for (const n of r.nodes) n.parentId ??= parent.get(n.id);
  result = r;
  found = null;
  links = new Map();
  const link = (node, kind, e) => { if (!links.has(node)) links.set(node, { reads: [], feeds: [] }); links.get(node)[kind].push(e); };
  for (const e of edges) { link(e.source, "feeds", e); link(e.target, "reads", e); }
  stage.show(r, { names, flat: true });
  // A long, thin graph opens at its start instead of as a thread.
  const [x0, y0, x1, y1] = stage.next.box;
  const across = narrow.matches ? (stage.w - 2 * stage.pad) / (x1 - x0) : (stage.h - 2 * stage.pad) / (y1 - y0);
  const zoom = Math.min(across, 1) / stage.fit;
  if (zoom > 3) stage.look(zoom, ...(narrow.matches ? [0, Infinity] : [Infinity, 0]));
  $("#ms").textContent = `${ms < 10 ? ms.toFixed(2) : ms.toFixed(0)} ms`;
  $("#note").textContent = model.build
    ? `${model.about} drawn from the published design, with one box for each main operation.`
    : "one of the graphs in the README benchmark. it comes from layerd and has no names, so the boxes are numbered.";
  describe();
}

function find(text) {
  const query = text.trim().toLowerCase();
  if (!query) { light(null); return; }
  if (found?.query !== query || found.model !== current) {
    const boxes = result.nodes.filter((n) => !stage.next.groups.has(n.id));
    const hits = boxes.filter((n) => (current.graph.names ? label(n.id).includes(query) || (n.parentId && label(n.parentId) === query) : n.id === query));
    const axis = narrow.matches ? "y" : "x";
    found = { query, model: current, hits: hits.sort((a, b) => a[axis] - b[axis]), at: -1 };
  }
  if (!found.hits.length) { light(null); $("#status").textContent = `no box is called "${text.trim()}".`; return; }
  found.at = (found.at + 1) % found.hits.length;
  const n = found.hits[found.at];
  stage.center(n);
  light(n);
  $("#status").textContent = `${count(found.at + 1)} of ${count(found.hits.length)}. ${$("#status").textContent}`;
}

function choice(model, size) {
  const el = document.createElement("label");
  el.className = "row";
  const input = Object.assign(document.createElement("input"), { type: "radio", name: "model", id: `m-${model.id}`, value: model.id });
  input.addEventListener("change", () => { history.replaceState(null, "", `#${model.id}`); start(model.id); });
  const nodes = document.createElement("small");
  nodes.textContent = count(size);
  const name = document.createElement("span");
  name.textContent = model.name;
  el.append(input, name, nodes);
  return el;
}

const start = (id) => open(id).catch((e) => { console.error(e); $("#status").textContent = e.message; });

try {
  await initStratum({ variant: "fast" });
  for (const m of MODELS) { built.set(m.id, m.build()); $("#named").append(choice(m, steps(built.get(m.id)))); }
  for (const m of BENCHMARKS) $("#bench").append(choice(m, m.size));
  $("#find").addEventListener("submit", (e) => { e.preventDefault(); find($("#query").value); });
  $("#along").addEventListener("input", (e) => {
    const axis = narrow.matches ? 1 : 0;
    const to = stage.reach()[axis] * (1 - e.target.value / 500);
    stage.look(stage.view.z, axis ? stage.view.x : to, axis ? to : stage.view.y);
  });
  narrow.addEventListener("change", () => start(current.id));
  addEventListener("hashchange", () => start(location.hash.slice(1)));
  await start(location.hash.slice(1));
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  $("#problem").hidden = false;
}
