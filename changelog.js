import { initStratum, layout, layoutCompound } from "./packages/js/src/index.mjs";
import { swapped } from "./geometry.js";
import { drip } from "./logo.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const narrow = matchMedia("(max-width: 700px)");
const box = (id, more) => ({ id, width: Math.max(56, id.length * 8 + 24), height: 32, ...more });
const options = () => ({ direction: narrow.matches ? "DOWN" : "RIGHT", spacingNodeNode: narrow.matches ? 16 : 24, spacingBetweenLayers: 32 });

/** Draws edge labels and ports over a stage, which only knows boxes and wires. */
function draw(stage, r) {
  const layer = stage.root.querySelector(".notes");
  const items = [
    ...r.edges.filter((e) => e.labelPosition).map((e) => [e.label, e.labelPosition.cx, e.labelPosition.cy]),
    ...r.nodes.flatMap((n) => n.ports ?? []).map((p) => ["", p.x, p.y]),
  ];
  const marks = items.map(([text]) => Object.assign(document.createElement("span"), { className: text ? "says" : "dot", textContent: text }));
  layer.replaceChildren(...marks);
  stage.onbuild = () => items.forEach(([, x, y], i) => {
    marks[i].style.transform = `translate(${x * stage.s + stage.ox}px, ${y * stage.s + stage.oy}px) translate(-50%, -50%)`;
    marks[i].style.fontSize = `${12 * Math.min(stage.s, 1.1)}px`;
  });
  stage.down = narrow.matches;
  stage.show(r);
}
/** Flat layouts give only the bends. The wire leaves and enters each box at the height of the bend next to it. */
function ends(r) {
  const nodes = new Map(r.nodes.map((n) => [n.id, n]));
  const down = narrow.matches;
  for (const e of r.edges) {
    if (e.sourcePoint) continue;
    const at = (n, b) => {
      const right = b[down ? 1 : 0] > (down ? n.y : n.x);
      return down ? [b[0], right ? n.y + n.height : n.y] : [right ? n.x + n.width : n.x, b[1]];
    };
    e.sourcePoint = at(nodes.get(e.source), e.bends[0]);
    e.targetPoint = at(nodes.get(e.target), e.bends.at(-1));
  }
  return r;
}
const named = (r, edges) => ({ ...r, edges: r.edges.map((e, i) => ({ ...e, label: edges[i].label })) });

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
  draw(stage, r);
}

// v0.2.1: a pull request.
function pull(stage) {
  const edges = [
    { source: "branch", target: "draft" },
    { source: "draft", target: "review", label: "ready" },
    { source: "review", target: "draft", label: "needs work" },
    { source: "review", target: "merged", label: "approved" },
  ];
  draw(stage, named(ends(layout(["branch", "draft", "review", "merged"].map((id) => box(id, { height: 48 })), edges, options())), edges));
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

try {
  await initStratum({ variant: "fast" });
  const show = [["#agent", agent], ["#pull", pull], ["#pipeline", pipeline]].map(([id, f]) => { const stage = new Stage($(id)); return () => f(stage); });
  for (const f of show) f();
  narrow.addEventListener("change", () => { for (const f of show) f(); });
  for (const input of document.querySelectorAll("[name=step]")) input.addEventListener("change", show[2]);
  document.documentElement.dataset.ready = "1";
} catch (e) {
  console.error(e);
  $("#problem").textContent = "the graphs on this page could not start. they need WebGL 2 and WebAssembly, which this browser or device does not offer.";
  $("#problem").hidden = false;
}
drip();
