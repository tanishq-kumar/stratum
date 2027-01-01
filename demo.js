import { initStratum, layout, layoutCompound } from "./packages/js/src/index.mjs";
import { cutEdges, swapped } from "./geometry.js";
import { dragging, podcast } from "./drag.js";
import { playground } from "./playground.js";
import { install } from "./install.js";
import { drip } from "./logo.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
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
  const used = new Set();
  const remember = $("#remember");
  const status = $("#memory-status");
  let graph, base, shown, added, from, change;

  const run = (g, previous) => {
    const small = narrow.matches;
    return layout(
      g.nodes.map((id) => ({ id, width: small ? 70 : 88, height: 32 })),
      g.edges.map(([source, target]) => ({ id: `${source}>${target}`, source, target })),
      { ...OPTIONS, direction: small ? "DOWN" : "RIGHT", spacingNodeNode: small ? 10 : 20, previous },
    );
  };
  const stage = new Stage($("#memory"), { onpick: pick, onadd: split });

  const full = () => graph.nodes.length >= start.nodes.length + names.length;
  const hint = (swaps) => { $("#memory-hint").textContent = swaps ? "now click with previous for the same step without the swaps." : $("#plus").checked ? "click a + to add a step on that wire." : "click two boxes to add a step between them."; };
  function draw() {
    $("#add").disabled = full();
    $("#reset").disabled = !change;
    stage.adding = $("#plus").checked && !full();
    // Both ways, so the page can say what the other one would do with the same step.
    const ways = [undefined, base].map((previous) => run(graph, previous));
    const swaps = ways.map((r) => (base ? swapped(base, r, narrow.matches) : { pairs: 0, ids: new Set() }));
    const way = remember.checked ? 1 : 0;
    shown = ways[way];
    const { pairs, ids } = swaps[way];
    const other = swaps[1 - way].pairs;
    ["#n-scratch", "#n-previous"].forEach((id, i) => {
      $(id).hidden = !base;
      $(id).textContent = swaps[i].pairs;
      $(id).classList.toggle("some", swaps[i].pairs > 0);
    });
    stage.down = narrow.matches;
    stage.show(shown, { hot: ids, fresh: new Set(added ? [added] : []) });
    hint(!way && pairs > other);
    $("#swapped").textContent = `${pairs} swapped`;
    $("#swapped").classList.toggle("stamp", pairs > 0);
    status.textContent = !added ? "nothing added yet."
      : pairs ? `adding ${added} made ${pairs === 1 ? "a pair" : `${pairs} pairs`} of boxes trade places. with previous: ${other}.`
      : other ? `${added} is in. every box kept its order. from scratch: ${other} swapped.`
      : `${added} is in. this one swaps nothing either way.`;
    code();
  }
  /** The code for what was just done, in the colours of this page. */
  function code() {
    const small = narrow.matches;
    const lines = [];
    if (change) {
      const { a, b, cut } = change;
      const add = (...rows) => lines.push(...rows.map((row) => ["+", row]));
      // Phones get shorter lines, so nobody has to scroll sideways.
      if (small) {
        const edge = (s, t) => [`  { id: "${s}>${t}",`, `    source: "${s}",`, `    target: "${t}" },`];
        add("nodes.push({", `  id: "${added}",`, "  width: 70, height: 32,", "});");
        if (cut) add("edges = edges.filter(", `  (e) => e.id !== "${cut}",`, ");");
        add("edges.push(", ...edge(a, added), ...edge(added, b), ");");
      } else {
        const edge = (s, t) => `  { id: "${s}>${t}", source: "${s}", target: "${t}" },`;
        add(`nodes.push({ id: "${added}", width: 88, height: 32 });`);
        if (cut) add(`edges = edges.filter((e) => e.id !== "${cut}");`);
        add("edges.push(", edge(a, added), edge(added, b), ");");
      }
      lines.push(["", ""]);
    }
    lines.push(["", "const next = layout(nodes, edges, {"], ["", `  direction: "${small ? "DOWN" : "RIGHT"}",`]);
    if (remember.checked) lines.push(["", "  previous: last,"]);
    lines.push(["", "});"]);
    const token = /("[^"]*")|\b(const|previous: last)\b|\b(layout|push|filter)(?=\()|\b(\d+)\b|([{}()[\],;.:]|=>|!==|=)/g;
    $("#code").replaceChildren(...lines.map(([mark, line]) => {
      const row = document.createElement("span");
      row.className = mark ? "line new" : "line";
      let at = 0;
      for (const m of line.matchAll(token)) {
        const kind = m[1] ? "str" : m[2] === "const" ? "word" : m[2] ? "stamp plain" : m[3] ? "call" : m[4] ? "str" : "dim";
        row.append(line.slice(at, m.index), Object.assign(document.createElement("span"), { className: kind, textContent: m[0] }));
        at = m.index + m[0].length;
      }
      row.append(line.slice(at), "\n");
      return row;
    }));
  }
  function insert(a, b, cut) {
    change = { a, b, cut };
    base = shown;
    added = names[graph.nodes.length - start.nodes.length];
    graph = { nodes: [...graph.nodes, added], edges: [...graph.edges, [a, added], [added, b]] };
    used.add(`${a}>${b}`);
    draw();
  }
  /** Boxes that can come after `a`: all but the ones that lead to it. They smoke until one is clicked. */
  function after(a) {
    const before = new Set([a]);
    for (const n of before) for (const [s, t] of graph.edges) if (t === n) before.add(s);
    return graph.nodes.filter((n) => !before.has(n));
  }
  function choose(id) {
    from = id;
    stage.pick(id);
    aim(null);
  }
  /** Makes the boxes to click next smoke, and the one under the pointer more. No wire until the click. */
  function aim(p) {
    if (!from) { stage.drag(); return; }
    const over = p && stage.at(...p)?.id;
    const smoke = new Map(after(from).map((id) => [id, id === over ? 2 : 1]));
    stage.drag({}, smoke);
  }
  function pick(id) {
    if (full()) { status.textContent = "that is enough steps. start over to add more."; return; }
    if (from && from !== id) { const a = from; choose(null); insert(a, id); return; }
    choose(from === id ? null : id);
    if (from) $("#memory-hint").textContent = `from ${from}. now click one of the smoking boxes.`;
    else hint();
  }
  // Puts a step on an edge: a > b becomes a > step > b.
  function split(id) {
    choose(null);
    const [a, b] = id.split(">");
    graph = { ...graph, edges: graph.edges.filter(([s, t]) => s !== a || t !== b) };
    insert(a, b, id);
    stage.tags.get(added)?.focus({ preventScroll: true });
  }
  function reset() {
    graph = start; base = added = change = null; used.clear(); choose(null);
    draw();
  }
  /** A step that shows the difference: the next one that swaps boxes when laid out from scratch. */
  function idea() {
    const pairs = [...ideas, ...start.nodes.flatMap((a) => after(a).filter((b) => start.nodes.includes(b)).map((b) => [a, b]))];
    const fresh = pairs.filter(([a, b]) => !used.has(`${a}>${b}`));
    const name = names[graph.nodes.length - start.nodes.length];
    const swaps = ([a, b]) => swapped(shown, run({ nodes: [...graph.nodes, name], edges: [...graph.edges, [a, name], [name, b]] }), narrow.matches).pairs;
    return fresh.find((p) => swaps(p) > 0) ?? fresh[0];
  }
  $("#add").addEventListener("click", () => { choose(null); insert(...idea()); });
  $("#reset").addEventListener("click", reset);
  for (const input of document.querySelectorAll("[name=mode]")) input.addEventListener("change", draw);
  $("#plus").addEventListener("change", () => { stage.setAdding($("#plus").checked && !full()); if (!from) hint(); });
  narrow.addEventListener("change", reset);
  stage.root.addEventListener("pointermove", (e) => {
    if (!from || e.pointerType !== "mouse") return;
    const r = stage.root.getBoundingClientRect();
    aim([e.clientX - r.left, e.clientY - r.top]);
  });
  stage.root.addEventListener("pointerleave", () => { if (from) aim(null); });
  stage.root.addEventListener("keydown", (e) => { if (e.key === "Escape" && from) { choose(null); draw(); } });
  reset();
}

// 2. Drag a box, and the wires find new paths.
function moves() {
  const status = $("#drag-status");
  const demo = dragging(new Stage($("#moves"), { onpick() {} }), {
    graph: podcast, narrow,
    routed: () => $("#p-new").checked,
    tour: (small) => (small ? { id: "publish", to: [[60, -130], [-20, -190], [-100, -280]] } : { id: "publish", to: [[-190, 40], [-330, 130], [-570, 118]] }),
    tell({ moved, changed, count, cut, ms, held }) {
      $("#crossed").textContent = `${cut} cut`;
      $("#crossed").classList.toggle("stamp", cut > 0);
      const through = `through a box.`;
      const kept = moved && $("#p-new").checked ? ` ${changed} of ${count} wires took a new path.${ms === null ? "" : ` ${ms < 0.1 ? "under 0.1" : ms.toFixed(1)} ms for each step.`}` : "";
      status.textContent = through + kept;
      $("#put-back").disabled = !moved;
      if (!held) $("#drag-said").textContent = moved ? `${cut} wires cut ${through}${kept}` : "";
    },
  });
  $("#tour").addEventListener("click", demo.play);
  $("#put-back").addEventListener("click", () => demo.reset());
  for (const input of document.querySelectorAll("[name=paths]")) input.addEventListener("change", demo.again);
}

// 3. The same shop, laid out by both versions.
async function wires() {
  const stage = new Stage($("#wires"));
  // Phones get the shop from top to bottom. Both v0.1.2 layouts are saved results of that version.
  const load = async (small) => {
    const old = await (await fetch(new URL(small ? "shop-v0.1.2-down.json" : "shop-v0.1.2.json", import.meta.url))).json();
    const holds = new Set(old.nodes.map((n) => n.parent_id).filter(Boolean));
    const now = layoutCompound(
      old.nodes.map((n) => ({ id: n.id, parentId: n.parent_id, ...(holds.has(n.id) ? {} : { width: n.width, height: n.height }) })),
      old.edges.map(({ id, source, target }) => ({ id, source, target })),
      { ...OPTIONS, spacingBetweenLayers: 20, ...(small ? { direction: "DOWN", spacingNodeNode: 8 } : {}) },
    );
    now.nodes.forEach((n) => { n.parentId ??= old.nodes.find((o) => o.id === n.id).parent_id; });
    return { old, now };
  };
  const sizes = new Map();
  const draw = async () => {
    const small = narrow.matches;
    if (!sizes.has(small)) sizes.set(small, await load(small));
    if (small !== narrow.matches) return;
    const r = sizes.get(small)[$("#v-old").checked ? "old" : "now"];
    const cut = cutEdges(r);
    stage.type = small ? 14 : 15;
    stage.drops = !cut.size; // with bad wires on show, only those move
    stage.show(r, { cut });
    $("#cut").textContent = `${cut.size} of ${r.edges.length}`;
    $("#cut").classList.toggle("stamp", cut.size > 0);
  };
  narrow.addEventListener("change", draw);
  for (const input of document.querySelectorAll("[name=version]")) input.addEventListener("change", draw);
  await draw();
}

install();
/** The small example, in the language that was picked last, here or in the guide. */
function speak(lang) {
  for (const pre of document.querySelectorAll("#code-example [data-lang]")) pre.hidden = pre.dataset.lang !== lang;
}
const uses = [...document.querySelectorAll("[name=use]")];
let known = null;
try { known = localStorage.getItem("lang"); } catch {}
for (const input of uses) {
  if (input.value === known) { input.checked = true; speak(known); }
  input.addEventListener("change", () => { speak(input.value); try { localStorage.setItem("lang", input.value); } catch {} });
}
try {
  await initStratum({ variant: "fast" });
  memory();
  moves();
  const play = playground(narrow, OPTIONS);
  const full = $("#open-full");
  for (const type of ["pointerdown", "focus"]) full.addEventListener(type, () => { full.href = `playground.html${play.asked() === undefined ? "" : play.pack()}`; });
  await wires();
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  $("#problem").textContent = "this page could not start. it needs WebGL 2 and WebAssembly, which this browser or device does not offer.";
  $("#problem").hidden = false;
}
drip();
