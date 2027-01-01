import { initStratum, layout, layoutCompound } from "./packages/js/src/index.mjs";
import { dragging } from "./drag.js";
import { swapped } from "./geometry.js";
import { drip } from "./logo.js";
import { draw, ends } from "./notes.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const narrow = matchMedia("(max-width: 700px)");
const box = (id, more) => ({ id, width: Math.max(56, id.length * 8 + 24), height: 32, ...more });
const options = () => ({ direction: narrow.matches ? "DOWN" : "RIGHT", spacingNodeNode: narrow.matches ? 16 : 24, spacingBetweenLayers: 32 });

const named = (r, edges) => ({ ...r, edges: r.edges.map((e, i) => ({ ...e, label: edges[i].label })) });

// v0.3.0: a movie. Its boxes can be dragged.
function movie(stage) {
  const edges = "idea>script script>money script>actors script>poster money>film_it actors>film_it film_it>cut film_it>music cut>cinema music>cinema poster>cinema"
    .split(" ").map((e) => e.replaceAll("_", " ")).map((id) => { const [source, target] = id.split(">"); return { id, source, target }; });
  const names = ["idea", "script", "money", "actors", "film it", "cut", "music", "poster", "cinema"];
  const demo = dragging(stage, {
    narrow,
    graph: (small) => ({ edges, nodes: names.map((id) => ({ id, width: small ? 80 : 88, height: 34 })), options: { direction: small ? "DOWN" : "RIGHT", spacingNodeNode: 34, spacingBetweenLayers: small ? 44 : 60 } }),
    tour: (small) => (small ? { id: "cinema", to: [[90, -120], [-100, -330]] } : { id: "cinema", to: [[-120, 110], [-400, 120]] }),
    tell({ moved, changed, count, ms, held }) {
      $("#shift-back").disabled = !moved;
      if (!held) $("#shift-said").textContent = moved ? `${changed} of ${count} lines took a new path.${ms === null ? "" : ` ${ms < 0.1 ? "under 0.1" : ms.toFixed(1)} ms for each step.`}` : "nothing moved yet.";
    },
  });
  $("#shift-tour").addEventListener("click", demo.play);
  $("#shift-back").addEventListener("click", () => demo.reset());
}

// v0.2.4: a parcel.
function parcel(stage) {
  const edges = [
    { source: "order", target: "packed", label: "paid" },
    { source: "packed", target: "on the way", label: "picked up" },
    { source: "on the way", target: "delivered", label: "signed" },
    { source: "delivered", target: "refund", label: "sent back" },
    { source: "on the way", target: "packed", label: "wrong address" },
  ];
  draw(stage, named(ends(layout(["order", "packed", "on the way", "delivered", "refund"].map((id) => box(id)), edges, options())), edges), { down: narrow.matches });
}

// v0.2.2: a support agent.
function agent(stage) {
  const down = narrow.matches;
  const ports = down ? [{ id: "ask", side: "SOUTH", offset: 20 }, { id: "pay", side: "SOUTH", offset: 52 }] : [{ id: "ask", side: "EAST", offset: 9 }, { id: "pay", side: "EAST", offset: 23 }];
  const nodes = [box("message"), box("triage", { ports }), { id: "tools" }, box("search docs", { parentId: "tools" }), box("refund", { parentId: "tools" }), box("reply")];
  const edges = [
    { source: "message", target: "triage" },
    { source: "triage", target: "search docs", sourcePort: "ask", label: "question" },
    { source: "triage", target: "refund", sourcePort: "pay", label: "money back" },
    { source: "search docs", target: "search docs", label: "try again" },
    { source: "search docs", target: "reply", label: "answer" },
    { source: "refund", target: "reply", label: "receipt" },
  ];
  const r = named(layoutCompound(nodes, edges, options()), edges);
  r.nodes.forEach((n, i) => { n.parentId = nodes[i].parentId; });
  draw(stage, r, { down });
}

// v0.2.1: a pull request.
function pull(stage) {
  const edges = [
    { source: "branch", target: "draft" },
    { source: "draft", target: "review", label: "ready" },
    { source: "review", target: "draft", label: "needs work" },
    { source: "review", target: "merged", label: "approved" },
  ];
  draw(stage, named(ends(layout(["branch", "draft", "review", "merged"].map((id) => box(id, { height: 48 })), edges, options())), edges), { down: narrow.matches });
}

// v0.2.0: a new step in a sales pipeline.
function pipeline(stage) {
  const nodes = "orders customers products clean match prices sales churn stock report email".split(" ");
  const edges = "orders>clean customers>match products>prices products>stock clean>sales clean>stock match>churn match>sales prices>sales sales>report churn>email stock>report churn>report".split(" ").map((e) => e.split(">"));
  const run = (n, e, previous) => layout(
    n.map((id) => box(id)),
    e.map(([source, target]) => ({ id: `${source}>${target}`, source, target })),
    { ...options(), ...(narrow.matches ? { spacingNodeNode: 10 } : {}), layering: "network_simplex", nodePlacement: "brandes_koepf", previous },
  );
  const last = run(nodes, edges);
  const after = [[...nodes, "review"], [...edges.filter((e) => e.join() !== "sales,report"), ["sales", "review"], ["review", "report"]]];
  const way = $("[name=step]:checked").value;
  const r = way === "before" ? last : run(...after, way === "previous" ? last : undefined);
  const { pairs, ids } = swapped(last, r, narrow.matches);
  stage.down = narrow.matches;
  stage.show(r, { hot: ids, fresh: new Set(way === "before" ? [] : ["review"]) });
  $("#step-pairs").textContent = `${pairs} swapped`;
  $("#step-pairs").classList.toggle("stamp", pairs > 0);
  $("#step-text").textContent = way === "before" ? "the pipeline before the change." : pairs ? `adding review made ${pairs === 1 ? "a pair" : `${pairs} pairs`} of boxes trade places.` : "review is in. every box kept its order.";
}

/** All versions show their code in the same language. */
function speak(lang) {
  for (const pre of document.querySelectorAll("[data-lang]")) pre.hidden = pre.dataset.lang !== lang;
  for (const input of document.querySelectorAll("[name^=lang-]")) input.checked = input.value === lang;
}
let want = null;
try { want = localStorage.getItem("lang"); } catch {}
if (["js", "py", "blood"].includes(want)) speak(want);
for (const input of document.querySelectorAll("[name^=lang-]")) {
  input.addEventListener("change", () => {
    const top = input.getBoundingClientRect().top;
    speak(input.value);
    // The code above may have become longer or shorter. Keep the tab under the pointer.
    scrollBy({ top: input.getBoundingClientRect().top - top, behavior: "instant" });
    try { localStorage.setItem("lang", input.value); } catch {}
  });
}

try {
  await initStratum({ variant: "fast" });
  movie(new Stage($("#shift"), { onpick() {} }));
  const show = [["#parcel", parcel], ["#agent", agent], ["#pull", pull], ["#pipeline", pipeline]].map(([id, f]) => { const stage = new Stage($(id)); return () => f(stage); });
  for (const f of show) f();
  narrow.addEventListener("change", () => { for (const f of show) f(); });
  for (const input of document.querySelectorAll("[name=step]")) input.addEventListener("change", show[3]);
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  $("#problem").textContent = "the graphs on this page could not start. they need WebGL 2 and WebAssembly, which this browser or device does not offer.";
  $("#problem").hidden = false;
}
drip();
