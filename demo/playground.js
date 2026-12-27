import { layout } from "../packages/js/src/index.mjs";
import { explore } from "./explore.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
const SAMPLES = {
  attention: "embed -> query -> attend\nembed -> key -> attend\nembed -> value -> attend\nembed -> mask -> attend\nattend -> add\nembed -> add\nadd -> mlp -> logits\nadd -> logits",
  release: "commit -> build -> test -> publish\ncommit -> lint -> publish\nbuild -> sign -> publish\npublish -> npm\npublish -> pypi\npublish -> notes\ncommit -> notes",
};

/** A graph here is { nodes: [name], edges: [[from, to]] }. */
function read(text) {
  const nodes = new Set();
  const edges = new Map();
  text.split("\n").forEach((line, i) => {
    if (!line.trim()) return;
    const names = line.split("->").map((s) => s.trim());
    if (names.some((s) => !s)) throw new Error(`line ${i + 1} needs a name on both sides of each arrow.`);
    names.forEach((s) => nodes.add(s));
    for (let k = 1; k < names.length; k++) edges.set(`${names[k - 1]}>${names[k]}`, [names[k - 1], names[k]]);
  });
  if (!nodes.size) throw new Error("type a line like: build -> test");
  return { nodes: [...nodes], edges: [...edges.values()] };
}

/** The graph as text. Each line follows a path, as far as fits next to the graph. */
function write({ nodes, edges }) {
  const left = [...edges];
  const lines = [];
  while (left.length) {
    const start = left.findIndex(([a]) => !left.some(([, b]) => b === a));
    let [edge] = left.splice(Math.max(start, 0), 1);
    const line = [...edge];
    for (;;) {
      const next = left.findIndex(([a]) => a === line.at(-1));
      if (next < 0 || [...line, left[next][1]].join(" -> ").length > 25) break;
      [edge] = left.splice(next, 1);
      line.push(edge[1]);
    }
    lines.push(line.join(" -> "));
  }
  const used = new Set(edges.flat());
  return [...lines, ...nodes.filter((n) => !used.has(n))].join("\n");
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
/** Follows one pointer until it is let go. */
function follow(e, { move, drop, end }) {
  const mine = (f) => (ev) => { if (ev.pointerId === e.pointerId) f(ev); };
  const stop = new AbortController();
  const options = { signal: stop.signal };
  const done = (ev) => { stop.abort(); if (ev) drop(ev); end(); };
  addEventListener("pointermove", mine(move), options);
  addEventListener("pointerup", mine(done), options);
  addEventListener("pointercancel", mine(() => done()), options);
  addEventListener("keydown", (ev) => { if (ev.key === "Escape") done(); }, options);
}

export function playground(narrow, OPTIONS) {
  const stage = new Stage($("#own"), { grid: 24, foot: 48 });
  const { root } = stage;
  const text = $("#graph");
  const message = $("#own-status");
  const samples = document.querySelectorAll("[data-sample]");
  const chips = document.querySelectorAll("[data-chip]");
  const port = $("#port");
  const line = $("#link");
  let graph = null; // null while the 10,000 nodes are on show
  let shown = null;
  let picked = null;
  let over = null;
  let past = [];
  let wait;

  const place = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const within = ([x, y]) => x >= 0 && y >= 0 && x <= stage.w && y <= stage.h;
  const id = ([a, b]) => `${a}>${b}`;

  // Laying out and showing.

  function run(nodes, edges, previous) {
    const options = { ...OPTIONS, direction: narrow.matches ? "DOWN" : "RIGHT", previous };
    let r = layout(nodes, edges, options);
    // Browsers round their clocks, so time many runs together.
    let runs = 0;
    const t0 = performance.now();
    let t1 = t0;
    while (runs < 5 || (t1 - t0 < 40 && runs < 5000)) { r = layout(nodes, edges, options); runs++; t1 = performance.now(); }
    const ms = (t1 - t0) / runs;
    $("#ms").textContent = `${ms < 0.01 ? "<0.01" : ms < 10 ? ms.toFixed(2) : ms.toFixed(0)} ms`;
    message.textContent = `${plural(nodes.length, "node")}, ${plural(edges.length, "edge")}. average of ${plural(runs, "run")} in this browser.`;
    return r;
  }
  /** Shows a graph. Boxes keep their order from `previous`, the last layout. */
  function show(next, previous, say) {
    graph = next;
    picked = next.nodes.includes(picked) ? picked : null;
    over = null;
    shown = run(
      next.nodes.map((n) => ({ id: n, width: Math.max(56, n.length * 8 + 24), height: 32 })),
      next.edges.map((e) => ({ id: id(e), source: e[0], target: e[1] })),
      previous,
    );
    stage.show(shown);
    stage.point({ node: picked });
    if (say) message.textContent = `${say} ${message.textContent}`;
    text.removeAttribute("aria-invalid");
    controls();
  }
  function big() {
    remember();
    const g = tenThousand(1 + Math.floor(Math.random() * 1e9));
    graph = shown = picked = over = null;
    text.value = "";
    text.removeAttribute("aria-invalid");
    stage.show(run(g.nodes, g.edges));
    controls();
  }
  function controls() {
    $("#refresh").hidden = !!graph;
    $("#undo").disabled = !past.length;
    $("#rename").hidden = $("#remove").hidden = !picked;
    $("#own-hint").textContent = !graph ? "drag to move, zoom in to read the numbers."
      : picked ? `drag the dot on ${picked} to connect it.` : "drag a box in, or drop it on a wire.";
    for (const c of chips) c.disabled = !graph;
    root.classList.toggle("editing", !!graph);
    ports();
  }

  // Editing.

  const remember = () => { if (graph) past = [...past.slice(-49), { graph, shown, text: text.value }]; };
  function edit(next, { previous = shown, say } = {}) {
    remember();
    for (const s of samples) s.checked = false;
    text.value = write(next);
    show(next, previous, say);
  }
  function fresh(name) {
    let out = name;
    for (let i = 2; graph.nodes.includes(out); i++) out = `${name} ${i}`;
    return out;
  }
  const has = (e) => graph.edges.some((o) => id(o) === id(e));
  const link = (edges, ...more) => [...edges, ...more.filter((e) => e[0] !== e[1] && !edges.some((o) => id(o) === id(e)))];
  /** Adds a new box on an edge, after a box, or on its own. */
  function add(kind, { edge, after }) {
    const name = fresh(kind);
    const nodes = [...graph.nodes, name];
    picked = name;
    if (edge) {
      const [a, b] = graph.edges.find((e) => id(e) === edge);
      edit({ nodes, edges: link(graph.edges.filter((e) => id(e) !== edge), [a, name], [name, b]) }, { say: `${name} is between ${a} and ${b}.` });
    } else edit({ nodes, edges: after ? link(graph.edges, [after, name]) : graph.edges }, { say: after ? `${name} is after ${after}.` : `${name} is in.` });
  }
  function connect(a, b) {
    if (a === b) return;
    if (has([a, b])) { edit({ ...graph, edges: graph.edges.filter((e) => id(e) !== id([a, b])) }, { say: `${a} no longer leads to ${b}.` }); return; }
    edit({ ...graph, edges: link(graph.edges, [a, b]) }, { say: `${a} leads to ${b}.` });
  }
  function remove() {
    if (!picked) return;
    if (graph.nodes.length === 1) { message.textContent = "keep at least one box."; return; }
    const name = picked;
    // What led to the box now leads to what came after it.
    const into = graph.edges.filter((e) => e[1] === name).map((e) => e[0]);
    const out = graph.edges.filter((e) => e[0] === name).map((e) => e[1]);
    const joined = into.length === 1 || out.length === 1 ? into.flatMap((a) => out.map((b) => [a, b])) : [];
    edit({ nodes: graph.nodes.filter((n) => n !== name), edges: link(graph.edges.filter((e) => !e.includes(name)), ...joined) }, { say: `${name} is out.` });
  }
  function rename() {
    const n = picked && stage.next.nodes.get(picked);
    if (!n) return;
    const from = picked;
    const input = document.createElement("input");
    input.className = "rename";
    input.value = from;
    input.setAttribute("aria-label", `New name for ${from}`);
    Object.assign(input.style, { left: `${n.x * stage.s + stage.ox - 6}px`, top: `${n.y * stage.s + stage.oy}px`, width: `${Math.max(n.width * stage.s + 12, 120)}px`, height: `${n.height * stage.s}px` });
    let open = true;
    const close = (keep) => {
      if (!open) return;
      open = false;
      const to = input.value.replaceAll("->", " ").replace(/\s+/g, " ").trim();
      input.remove();
      if (!keep || !to || to === from) return;
      if (graph.nodes.includes(to)) { message.textContent = `there is already a box called ${to}.`; return; }
      const swap = (s) => (s === from ? to : s);
      picked = to;
      edit({ nodes: graph.nodes.map(swap), edges: graph.edges.map((e) => e.map(swap)) }, { previous: { ...shown, nodes: shown.nodes.map((o) => ({ ...o, id: swap(o.id) })) }, say: `${from} is now ${to}.` });
    };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") close(true); if (e.key === "Escape") close(false); });
    input.addEventListener("blur", () => close(true));
    root.append(input);
    input.select();
  }
  function pick(name) { picked = name; stage.point({ node: name }); controls(); }

  // Dragging.

  /** A box under the pointer, on its way to a new place. */
  function carry(e, name, { self, drop, tap }) {
    const from = [e.clientX, e.clientY];
    let ghost = null;
    let goal = {};
    const aim = (ev) => {
      const p = place(ev);
      if (!within(p)) return null;
      const node = stage.at(...p)?.id;
      const edge = node ? null : stage.wireAt(...p);
      const ends = edge && graph.edges.find((o) => id(o) === edge);
      return { p, node: node === self ? null : node, edge: ends?.includes(self) ? null : edge };
    };
    follow(e, {
      move(ev) {
        if (!ghost) {
          if (Math.hypot(ev.clientX - from[0], ev.clientY - from[1]) < 6) return;
          ghost = Object.assign(document.createElement("div"), { className: "ghost", textContent: name });
          document.body.append(ghost);
          root.classList.add("carrying");
        }
        ghost.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -50%)`;
        goal = aim(ev) ?? {};
        stage.point({ node: self, target: goal.node, edge: goal.edge });
      },
      drop(ev) {
        if (!ghost) { tap(); return; }
        const g = aim(ev);
        if (g) drop(g);
      },
      end() {
        ghost?.remove();
        root.classList.remove("carrying");
        if (graph) stage.point({ node: picked });
      },
    });
  }
  for (const c of chips) {
    const kind = c.dataset.chip;
    c.addEventListener("pointerdown", (e) => {
      if (e.button || c.disabled) return;
      c.releasePointerCapture?.(e.pointerId);
      carry(e, kind, { drop: ({ node, edge }) => add(kind, { edge, after: node }), tap: () => {} });
    });
    // A click, or Enter on the keyboard, adds the box after the selected one.
    let dragged = false;
    c.addEventListener("pointerdown", (e) => { dragged = false; follow(e, { move: (m) => { dragged ||= Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) >= 6; }, drop() {}, end() { setTimeout(() => { dragged = false; }); } }); });
    c.addEventListener("click", () => { if (!dragged) add(kind, { after: picked }); });
  }
  const grab = (e, x, y) => {
    if (e.target === port) return true;
    if (!graph || e.button || e.target.closest(".rename")) return !!e.target.closest(".rename");
    const n = stage.at(x, y);
    if (!n) return false;
    carry(e, n.id, {
      self: n.id,
      tap: () => pick(picked === n.id ? null : n.id),
      drop({ p, node, edge }) {
        if (node) { picked = node; connect(n.id, node); return; }
        if (edge) {
          const [a, b] = graph.edges.find((o) => id(o) === edge);
          picked = n.id;
          edit({ ...graph, edges: link(graph.edges.filter((o) => id(o) !== edge), [a, n.id], [n.id, b]) }, { say: `${n.id} is between ${a} and ${b}.` });
          return;
        }
        // The layout takes the new place from `previous`, and moves the rest around it.
        const [cx, cy] = [(p[0] - stage.ox) / stage.s, (p[1] - stage.oy) / stage.s];
        picked = n.id;
        edit(graph, { previous: { ...shown, nodes: shown.nodes.map((o) => (o.id === n.id ? { ...o, x: cx - o.width / 2, y: cy - o.height / 2 } : o)) }, say: `${n.id} moved.` });
      },
    });
    return true;
  };

  /** The dot on the selected box, or the one under the mouse. Drag it to connect. */
  function ports() {
    const n = graph && stage.next?.nodes.get(over ?? picked);
    port.hidden = !n || stage.moving;
    if (!n) return;
    const down = narrow.matches;
    const [x, y] = [n.x + n.width * (down ? 0.5 : 1), n.y + n.height * (down ? 1 : 0.5)];
    port.dataset.of = n.id;
    port.style.transform = `translate(${x * stage.s + stage.ox}px, ${y * stage.s + stage.oy}px) translate(-50%, -50%)`;
  }
  stage.onbuild = ports;
  root.addEventListener("pointermove", (e) => {
    if (!graph || e.buttons || e.pointerType !== "mouse" || e.target === port) return;
    const n = stage.at(...place(e))?.id ?? null;
    if (n !== over) { over = n; ports(); }
  });
  root.addEventListener("pointerleave", () => { over = null; ports(); });
  port.addEventListener("pointerdown", (e) => {
    const from = port.dataset.of;
    const r = port.getBoundingClientRect();
    const [x0, y0] = place({ clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 });
    const goal = (ev) => { const p = place(ev); const n = within(p) ? stage.at(...p)?.id : null; return n === from ? null : n; };
    follow(e, {
      move(ev) {
        const [x, y] = place(ev);
        line.hidden = false;
        line.firstElementChild.setAttribute("d", `M${x0} ${y0}L${x} ${y}`);
        stage.point({ node: from, target: goal(ev) });
      },
      drop(ev) {
        const to = goal(ev);
        const p = place(ev);
        if (to) { picked = from; connect(from, to); }
        else if (within(p) && Math.hypot(p[0] - x0, p[1] - y0) > 30 && stage.at(...p)?.id !== from) add("step", { after: from });
        else pick(from);
      },
      end() { line.hidden = true; if (graph) stage.point({ node: picked }); },
    });
  });

  explore(stage, { grab, ontap: () => { if (graph) pick(null); } });
  root.addEventListener("dblclick", (e) => {
    const n = graph && stage.at(...place(e));
    if (n) { pick(n.id); rename(); }
  });
  root.addEventListener("keydown", (e) => {
    if (e.target !== root || !graph) return;
    if (e.key === "Delete" || e.key === "Backspace") remove();
    else if (e.key === "Enter" && picked) rename();
    else if (e.key === "Escape") pick(null);
    else return;
    e.preventDefault();
  });

  $("#remove").addEventListener("click", () => { remove(); root.focus({ preventScroll: true }); });
  $("#rename").addEventListener("click", rename);
  $("#clear").addEventListener("click", () => { if (!graph) { graph = { nodes: [], edges: [] }; } picked = null; edit({ nodes: ["start"], edges: [] }, { previous: undefined }); });
  $("#undo").addEventListener("click", () => {
    const last = past.pop();
    if (!last) return;
    text.value = last.text;
    for (const s of samples) s.checked = false;
    show(last.graph, last.shown);
  });
  $("#refresh").addEventListener("click", big);
  const update = () => {
    let next;
    try { next = read(text.value); }
    catch (e) { message.textContent = e.message; text.setAttribute("aria-invalid", "true"); return; }
    remember();
    show(next, shown ?? undefined);
  };
  text.addEventListener("input", () => {
    for (const s of samples) s.checked = false;
    clearTimeout(wait);
    wait = setTimeout(update, 250);
  });
  const sample = (name) => { text.value = SAMPLES[name]; picked = null; show(read(text.value)); };
  for (const b of samples) {
    b.addEventListener("change", () => {
      clearTimeout(wait);
      if (b.dataset.sample === "10k") { big(); return; }
      remember();
      sample(b.dataset.sample);
    });
  }
  narrow.addEventListener("change", () => { past = []; if (graph) show(graph); });
  sample("attention");
}
