import { layout } from "./packages/js/src/index.mjs";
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

/** The graph as text. Lines of `was`, the text so far, stay as they are. Only what changed is written again. */
function write({ nodes, edges }, was = "") {
  const key = (a, b) => `${a}>${b}`;
  const now = new Set(edges.map((e) => key(...e)));
  const split = (line) => line.split("->").map((n) => n.trim());
  const pairs = (line) => line.slice(1).map((b, i) => key(line[i], b));
  const old = new Set(was.split("\n").flatMap((line) => pairs(split(line))));
  const lines = [];
  for (const raw of was.split("\n")) {
    const names = split(raw);
    if (names.every((n) => nodes.includes(n)) && pairs(names).every((k) => now.has(k))) { lines.push(raw); continue; }
    let line = [];
    const end = () => { if (line.length > 1) lines.push(line.join(" -> ")); };
    for (const n of names.filter((n) => nodes.includes(n))) {
      const last = line.at(-1);
      // A new box on this wire goes in here.
      const mid = line.length && !now.has(key(last, n)) && nodes.find((m) => [key(last, m), key(m, n)].every((k) => now.has(k) && !old.has(k)));
      if (mid) {
        line.push(mid);
        if ([...line, n].join(" -> ").length > 25) { end(); line = [mid]; }
        line.push(n);
      } else if (!line.length || now.has(key(last, n))) line.push(n);
      else { end(); line = [n]; }
    }
    end();
  }
  const written = new Set(lines.flatMap((line) => pairs(split(line))));
  const left = edges.filter((e) => !written.has(key(...e)));
  // A new edge continues a line that ends where it starts, if it fits.
  for (let i = 0; i < left.length; i++) {
    const at = lines.findIndex((line) => split(line).at(-1) === left[i][0] && `${line} -> ${left[i][1]}`.length <= 25);
    if (at >= 0) { lines[at] += ` -> ${left[i][1]}`; left.splice(i, 1); i = -1; }
  }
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
  const used = new Set(lines.flatMap(split));
  return [...lines, ...nodes.filter((n) => !used.has(n))].join("\n").trim();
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
/** Keeps every box where it is, or where `at` puts it, and draws the wires again only where a box moved. */
function hold({ nodes, edges }, last, at, down, view) {
  const old = new Map(last.nodes.map((n) => [n.id, n]));
  const put = new Map();
  let box = last.box;
  for (const id of nodes) {
    const size = { width: Math.max(56, id.length * 8 + 24), height: 32 };
    if (old.has(id)) put.set(id, { ...old.get(id), ...size, ...at[id] });
    else if (at[id]) put.set(id, { id, ...size, ...at[id] });
  }
  for (const id of nodes) {
    if (put.has(id)) continue;
    // A new box without a place goes after the box that leads to it, where there is room.
    const n = { id, width: Math.max(56, id.length * 8 + 24), height: 32 };
    const from = put.get(edges.find((e) => e[1] === id && put.has(e[0]))?.[0]);
    const to = put.get(edges.find((e) => e[0] === id && put.has(e[1]))?.[1]);
    const near = from ?? to;
    const side = from ? 1 : -1;
    [n.x, n.y] = !near ? [box[0], box[3] + 24]
      : down ? [near.x + (near.width - n.width) / 2, near.y + side * 64] : [side > 0 ? near.x + near.width + 44 : near.x - n.width - 44, near.y];
    const hit = () => [...put.values()].some((o) => n.x < o.x + o.width + 10 && o.x < n.x + n.width + 10 && n.y < o.y + o.height + 10 && o.y < n.y + n.height + 10);
    while (hit()) n[down ? "x" : "y"] += 12;
    put.set(id, n);
    // Out of sight: fit everything again.
    if (n.x < view[0] || n.y < view[1] || n.x + n.width > view[2] || n.y + n.height > view[3]) {
      const all = [...put.values()];
      const most = (f) => Math.max(...all.map(f));
      box = [-most((o) => -o.x), -most((o) => -o.y), most((o) => o.x + o.width), most((o) => o.y + o.height)];
    }
  }
  const same = (id) => { const [a, b] = [old.get(id), put.get(id)]; return a && a.x === b.x && a.y === b.y && a.width === b.width; };
  const wires = new Map(last.edges.map((e) => [e.id, e]));
  return {
    byHand: true, box, nodes: [...put.values()],
    edges: edges.map(([a, b]) => {
      const kept = wires.get(`${a}>${b}`);
      return kept && same(a) && same(b) ? kept : { id: `${a}>${b}`, source: a, target: b, ...elbow(put.get(a), put.get(b), down) };
    }),
  };
}
/** A wire with square corners from one box to another. It goes around both when the second is behind the first. */
function elbow(a, b, down) {
  const turn = (n) => (down ? { x: n.y, y: n.x, w: n.height, h: n.width } : { x: n.x, y: n.y, w: n.width, h: n.height });
  const [s, t] = [turn(a), turn(b)];
  const [x0, y0, x1, y1] = [s.x + s.w, s.y + s.h / 2, t.x, t.y + t.h / 2];
  let bends;
  if (x1 - x0 >= 20) bends = Math.abs(y1 - y0) < 1 ? [] : [[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]];
  else {
    const apart = t.y > s.y + s.h + 12 ? (s.y + s.h + t.y) / 2 : s.y > t.y + t.h + 12 ? (t.y + t.h + s.y) / 2 : Math.max(s.y + s.h, t.y + t.h) + 14;
    bends = [[x0 + 14, y0], [x0 + 14, apart], [x1 - 14, apart], [x1 - 14, y1]];
  }
  const back = ([x, y]) => (down ? [y, x] : [x, y]);
  return { sourcePoint: back([x0, y0]), bends: bends.map(back), targetPoint: back([x1, y1]) };
}

/** The next box from `n` when an arrow key is pressed: first one in line with it, then the closest. */
function beside(n, key, nodes) {
  const flat = key === "ArrowLeft" || key === "ArrowRight";
  const side = key === "ArrowRight" || key === "ArrowDown" ? 1 : -1;
  const span = (o, x) => (x ? [o.x, o.x + o.width] : [o.y, o.y + o.height]);
  const [[a, b], [c, d]] = [span(n, flat), span(n, !flat)];
  let [best, least] = [null, Infinity];
  for (const o of nodes) {
    const [[e, f], [g, h]] = [span(o, flat), span(o, !flat)];
    const gap = side > 0 ? e - b : a - f;
    if (o === n || gap < -1) continue;
    const off = Math.abs(g + h - c - d) / 2;
    const cost = g < d && h > c ? gap + off / 1e3 : 1e6 + gap + 2 * off;
    if (cost < least) [best, least] = [o, cost];
  }
  return best;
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
  const menu = $("#menu");
  const ink = $("#ink-text");
  const free = $("#free"); // on: boxes stay where they are put
  const tidy = $("#tidy");
  let graph = null; // null while the 10,000 nodes are on show
  let shown = null;
  let picked = null;
  let over = null;
  let linking = null; // the box a new wire starts from, after a click on its dot
  let active = null; // the box that the Tab key goes to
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
    message.textContent = `${plural(nodes.length, "node")}, ${plural(edges.length, "edge")}. layout only, average of ${plural(runs, "run")} in this browser.`;
    return r;
  }
  /** Shows a graph. Boxes keep their order from `previous`, the last layout. In free mode they keep their places. */
  function show(next, previous, say, { at = {}, relayout = !free.checked } = {}) {
    const focused = stage.labels.contains(document.activeElement);
    graph = next;
    picked = next.nodes.includes(picked) ? picked : null;
    over = linking = stage.hover = null;
    stage.down = narrow.matches;
    if (previous && !relayout) {
      shown = hold(next, previous, at, stage.down, [...stage.spot(0, 0), ...stage.spot(stage.w, stage.h)]);
      $("#ms").textContent = "by hand";
      message.textContent = `${plural(next.nodes.length, "node")}, ${plural(next.edges.length, "edge")}. press auto layout to tidy up.`;
    } else shown = run(
      next.nodes.map((n) => ({ id: n, width: Math.max(56, n.length * 8 + 24), height: 32 })),
      next.edges.map((e) => ({ id: id(e), source: e[0], target: e[1] })),
      previous,
    );
    stage.show(shown, { box: shown.box });
    shown.box = stage.next.box;
    mark();
    if (say) message.textContent = `${say} ${message.textContent}`;
    text.removeAttribute("aria-invalid");
    controls();
    if (focused) focus();
  }
  function big() {
    remember();
    const g = tenThousand(1 + Math.floor(Math.random() * 1e9));
    graph = shown = picked = over = linking = stage.hover = null;
    text.value = "";
    text.removeAttribute("aria-invalid");
    stage.show(run(g.nodes, g.edges));
    controls();
  }
  function controls() {
    $("#refresh").hidden = !!graph;
    $("#undo").disabled = !past.length;
    free.disabled = !graph;
    tidy.hidden = !free.checked || !graph;
    tidy.disabled = !shown?.byHand;
    $("#own-hint").textContent = !graph ? "drag to move, zoom in to read the numbers."
      : linking ? `click a smoking box to connect ${linking}.`
      : picked ? `drag the dot on ${picked} to connect it.` : free.checked ? "boxes stay where you put them." : "drag a box in, or drop it on a wire.";
    $(".tray").classList.toggle("off", !graph);
    $("#own-note").textContent = graph ? "double-click a box to rename it." : "to edit again, press undo or pick another example.";
    text.placeholder = graph ? "build -> test" : "type to start your own:\nbuild -> test";
    for (const [k, v] of [["role", "listbox"], ["aria-label", "Boxes"]]) if (graph) stage.labels.setAttribute(k, v); else stage.labels.removeAttribute(k);
    root.classList.toggle("editing", !!graph);
    paint();
    ports();
  }
  /** Colours the text: arrows in red, and the selected box as a stamp. */
  function paint() {
    ink.replaceChildren(...text.value.split(/(->|\n)/).flatMap((part) => {
      if (part === "->") return Object.assign(document.createElement("i"), { textContent: part });
      const name = part.trim();
      if (!picked || name !== picked) return part;
      const at = part.indexOf(name);
      return [part.slice(0, at), Object.assign(document.createElement("mark"), { textContent: name }), part.slice(at + name.length)];
    }), "\n");
    ink.scrollTo(text.scrollLeft, text.scrollTop);
  }
  /** Stamps the selected box and lights its wires. */
  function mark(target = null) {
    if (!graph) return;
    stage.point({ node: picked, target, edges: graph.edges.filter((e) => e.includes(picked)).map(id) });
    active = picked ?? (graph.nodes.includes(active) ? active : graph.nodes[0]);
    for (const [name, el] of stage.tags) {
      const to = graph.edges.filter((e) => e[0] === name).map((e) => e[1]);
      el.setAttribute("role", "option");
      el.tabIndex = name === active ? 0 : -1;
      el.setAttribute("aria-selected", String(name === picked));
      el.setAttribute("aria-label", to.length ? `${name}, leads to ${to.join(", ")}` : name);
    }
  }
  const focus = (name = active) => stage.tags.get(name)?.focus({ preventScroll: true });

  // Editing.

  const remember = () => { if (graph) past = [...past.slice(-49), { graph, shown, text: text.value }]; };
  function edit(next, { previous = shown, say, at, relayout, was = text.value } = {}) {
    remember();
    for (const s of samples) s.checked = false;
    text.value = write(next, was);
    show(next, previous, say, { at, relayout });
  }
  function fresh(name) {
    let out = name;
    for (let i = 2; graph.nodes.includes(out); i++) out = `${name} ${i}`;
    return out;
  }
  const has = (e) => graph.edges.some((o) => id(o) === id(e));
  const link = (edges, ...more) => [...edges, ...more.filter((e) => e[0] !== e[1] && !edges.some((o) => id(o) === id(e)))];
  /** Adds a new box on an edge, after a box, or on its own. */
  function add(kind, { edge, after, at: spot }) {
    const name = fresh(kind);
    const at = spot ? { [name]: { x: spot[0], y: spot[1] } } : {};
    const nodes = [...graph.nodes, name];
    picked = name;
    if (edge) {
      const [a, b] = graph.edges.find((e) => id(e) === edge);
      edit({ nodes, edges: link(graph.edges.filter((e) => id(e) !== edge), [a, name], [name, b]) }, { at, say: `${name} is between ${a} and ${b}.` });
    } else edit({ nodes, edges: after ? link(graph.edges, [after, name]) : graph.edges }, { at, say: after ? `${name} is after ${after}.` : `${name} is in.` });
  }
  function connect(a, b) {
    if (a === b) return;
    if (has([a, b])) { // nothing to add, so everything goes back to where it was
      stage.show(shown, { box: shown.box });
      mark();
      controls();
      message.textContent = `${a} already leads to ${b}.`;
      return;
    }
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
    const close = (keep, back) => {
      if (!open) return;
      open = false;
      const to = input.value.replaceAll("->", " ").replace(/\s+/g, " ").trim();
      input.remove();
      if (back) focus(from);
      if (!keep || !to || to === from) return;
      if (graph.nodes.includes(to)) { message.textContent = `there is already a box called ${to}.`; return; }
      const swap = (s) => (s === from ? to : s);
      picked = to;
      edit({ nodes: graph.nodes.map(swap), edges: graph.edges.map((e) => e.map(swap)) }, { previous: { ...shown, nodes: shown.nodes.map((o) => ({ ...o, id: swap(o.id) })), edges: shown.edges.map((o) => ({ ...o, id: id([swap(o.source), swap(o.target)]), source: swap(o.source), target: swap(o.target) })) }, was: text.value.split("\n").map((line) => line.split("->").map((n) => (n.trim() === from ? n.replace(from, () => to) : n)).join("->")).join("\n"), say: `${from} is now ${to}.` });
    };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") close(true, true); if (e.key === "Escape") close(false, true); });
    input.addEventListener("blur", () => close(true));
    root.append(input);
    input.select();
  }
  function pick(name) { picked = name; linking = null; stage.drag(); mark(); controls(); }
  /** Ends the wire that was started, on a box. */
  function finish(to) {
    picked = linking;
    linking = null;
    stage.drag();
    connect(picked, to);
  }

  // Dragging.

  const node = (name) => stage.next.nodes.get(name);
  /** The box at a place of the stage, or the closest one just beside it. */
  const nearby = (p) => {
    const [x, y] = stage.spot(...p);
    let [best, least] = [null, Math.min(14 / stage.s, 9)]; // less than half of the space between layers
    for (const n of stage.next.nodes.values()) {
      const d = Math.hypot(Math.max(n.x - x, 0, x - n.x - n.width), Math.max(n.y - y, 0, y - n.y - n.height));
      if (d <= 0) return n.id;
      if (d < least) [best, least] = [n.id, d];
    }
    return best;
  };
  /** The boxes a wire from `from` can go to, smoking. */
  const targets = (from, hot) => new Map(graph.nodes.filter((n) => n !== from && !has([from, n])).map((n) => [n, n === hot ? 2 : 1]));

  /** A box on its way to a new place: a new one from the tray, or one of the graph. */
  function carry(e, name, { self, drop, tap }) {
    const from = [e.clientX, e.clientY];
    const box = self ? node(self) : { width: Math.max(56, name.length * 8 + 24), height: 32 };
    const start = self ? stage.spot(...place(e)) : null;
    const grip = self ? [start[0] - box.x, start[1] - box.y] : [box.width / 2, box.height / 2];
    let ghost = null;
    let moving = false;
    const aim = (ev) => {
      const p = place(ev);
      if (!within(p)) return null;
      if (self && free.checked) return { p, node: null, edge: null }; // here a drag only moves
      const to = stage.at(...p)?.id;
      const edge = to ? null : stage.wireAt(...p);
      const ends = edge && graph.edges.find((o) => id(o) === edge);
      // Just beside a box is meant for the box, not for one of its wires.
      const close = self && ends ? nearby(p) : null;
      if (close && close !== self && ends.includes(close)) return { p, node: close, edge: null };
      return { p, node: to === self ? null : to, edge: ends?.includes(self) ? null : edge };
    };
    follow(e, {
      move(ev) {
        if (!moving) {
          if (Math.hypot(ev.clientX - from[0], ev.clientY - from[1]) < 5) return;
          moving = true;
          root.classList.add("carrying");
          if (self) { picked = self; paint(); }
          else {
            ghost = Object.assign(document.createElement("div"), { className: "ghost", textContent: name });
            document.body.append(ghost);
          }
        }
        const [x, y] = stage.spot(...place(ev));
        const here = { ...box, id: self, x: x - grip[0], y: y - grip[1] };
        const goal = aim(ev);
        if (!self && goal?.node) {
          // A new box waits next to the one it will follow, so both can be read.
          const t = node(goal.node);
          Object.assign(here, stage.down ? { x: t.x + t.width / 2 - box.width / 2 + 24, y: t.y + t.height + 26 } : { x: t.x + t.width + 34, y: t.y + t.height / 2 - box.height / 2 + 26 });
        }
        const { from: out, to: into } = stage.ends(here);
        const at = stage.root.getBoundingClientRect();
        const [gx, gy] = goal?.node ? [at.left + (here.x + box.width / 2) * stage.s + stage.ox, at.top + (here.y + box.height / 2) * stage.s + stage.oy] : [ev.clientX, ev.clientY];
        if (ghost) ghost.style.transform = `translate(${gx}px, ${gy}px) translate(-50%, -50%) scale(${goal ? stage.s : 1})`;
        const live = { hold: self ? here : null, links: [] };
        const smoke = new Map();
        if (goal?.edge) {
          const [a, b] = graph.edges.find((o) => id(o) === goal.edge).map(node);
          live.mute = goal.edge;
          live.links = [[stage.ends(a).from, into], [out, stage.ends(b).to]];
        } else if (goal?.node) {
          smoke.set(goal.node, 2);
          live.links = self ? [[out, stage.ends(node(goal.node)).to]] : [[stage.ends(node(goal.node)).from, into]];
        }
        stage.point({ node: self, target: goal?.node });
        stage.drag(live, smoke);
        const hint = goal?.edge ? "let go to put it on this wire." : goal?.node ? (self ? (has([self, goal.node]) ? `${self} already leads to ${goal.node}.` : `let go to connect ${self} to ${goal.node}.`) : `let go to add it after ${goal.node}.`) : self ? (free.checked ? "let go to leave it here." : "let go to move it here.") : goal ? "let go to add it on its own." : "drag it over the graph.";
        $("#own-hint").textContent = hint;
        ports();
      },
      drop(ev) {
        if (!moving) { tap(); return; }
        const goal = aim(ev);
        if (goal) drop({ ...goal, at: [stage.spot(...goal.p)[0] - grip[0], stage.spot(...goal.p)[1] - grip[1]] });
        else if (self) stage.show(shown, { box: shown.box });
      },
      end() {
        ghost?.remove();
        root.classList.remove("carrying");
        stage.drag();
        mark();
        controls();
      },
    });
  }
  for (const c of chips) {
    const kind = c.dataset.chip;
    c.addEventListener("pointerdown", (e) => {
      if (e.button || c.disabled) return;
      c.releasePointerCapture?.(e.pointerId);
      carry(e, kind, { drop: ({ node: after, edge, at }) => add(kind, { edge, after, at: after ? null : at }), tap: () => {} });
    });
    // A click, or Enter on the keyboard, adds the box after the selected one.
    let dragged = false;
    c.addEventListener("pointerdown", (e) => { dragged = false; follow(e, { move: (m) => { dragged ||= Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) >= 6; }, drop() {}, end() { setTimeout(() => { dragged = false; }); } }); });
    c.addEventListener("click", () => { if (!dragged) add(kind, { after: picked }); });
  }
  const grab = (e, x, y) => {
    if (e.target === port || e.target.closest(".menu, .rename")) return true;
    if (!graph || e.button) return false;
    const n = stage.at(x, y);
    if (!n) return false;
    if (linking && linking !== n.id) { finish(n.id); return true; }
    carry(e, n.id, {
      self: n.id,
      tap: () => pick(picked === n.id ? null : n.id),
      drop({ at, node: to, edge }) {
        if (to) { picked = n.id; connect(n.id, to); return; }
        if (edge) {
          const [a, b] = graph.edges.find((o) => id(o) === edge);
          picked = n.id;
          edit({ ...graph, edges: link(graph.edges.filter((o) => id(o) !== edge), [a, n.id], [n.id, b]) }, { say: `${n.id} is between ${a} and ${b}.` });
          return;
        }
        // The layout takes the new place from `previous`, and moves the rest around it.
        picked = n.id;
        if (free.checked) { edit(graph, { at: { [n.id]: { x: at[0], y: at[1] } }, say: `${n.id} stays there.` }); return; }
        edit(graph, { previous: { ...shown, nodes: shown.nodes.map((o) => (o.id === n.id ? { ...o, x: at[0], y: at[1] } : o)) }, say: `${n.id} moved.` });
      },
    });
    return true;
  };

  /** Puts the dot and the menu on the selected box. The dot also shows on the box under the mouse. */
  function ports() {
    const busy = stage.moving || root.classList.contains("carrying");
    const n = graph && !busy && stage.next?.nodes.get(linking ?? over ?? picked);
    port.hidden = !n;
    if (n) {
      const [x, y] = stage.ends(n).from;
      port.dataset.of = n.id;
      port.style.transform = `translate(${x * stage.s + stage.ox}px, ${y * stage.s + stage.oy}px) translate(-50%, -50%)`;
    }
    const m = graph && !busy && !linking && picked && stage.next?.nodes.get(picked);
    menu.hidden = !m;
    if (!m) return;
    // A phone has no room around the boxes, so there the menu sits at the top.
    if (narrow.matches && m.y * stage.s + stage.oy > 44) { menu.style.transform = "translate(8px, 8px)"; return; }
    const [w, h] = [menu.offsetWidth, menu.offsetHeight];
    // Above or below the box, on the side where it covers fewer boxes.
    const covers = (x, y) => [...stage.next.nodes.values()].filter((n) => {
      const [l, t] = [n.x * stage.s + stage.ox, n.y * stage.s + stage.oy];
      return l < x + w && l + n.width * stage.s > x && t < y + h && t + n.height * stage.s > y;
    }).length + (y < 6 || y + h > stage.h - 6 ? 100 : 0);
    const above = m.y * stage.s + stage.oy - h - 10;
    const below = (m.y + m.height) * stage.s + stage.oy + 14;
    const x = Math.min(Math.max((m.x + m.width / 2) * stage.s + stage.ox - w / 2, 6), stage.w - w - 6);
    menu.style.transform = `translate(${x}px, ${covers(x, above) <= covers(x, below) ? above : below}px)`;
  }
  stage.onbuild = ports;
  root.addEventListener("pointermove", (e) => {
    if (!graph || e.buttons || e.pointerType !== "mouse" || e.target === port || e.target.closest(".menu")) return;
    const p = place(e);
    const n = stage.at(...p)?.id ?? null;
    if (n !== over) { over = stage.hover = n; stage.dirty = true; stage.kick(); ports(); }
    if (linking) loose(linking, p, n);
  });
  root.addEventListener("pointerleave", () => { over = stage.hover = null; stage.dirty = true; stage.kick(); ports(); });
  /** A wire from a box to the pointer, or to the box under it. */
  function loose(from, p, to) {
    const goal = to && to !== from ? to : null;
    stage.drag({ links: [[stage.ends(node(from)).from, goal ? stage.ends(node(goal)).to : stage.spot(...p)]] }, targets(from, goal));
    stage.point({ node: from, target: goal });
  }
  port.addEventListener("pointerdown", (e) => {
    const from = port.dataset.of;
    const p0 = place(e);
    let moving = false;
    const goal = (ev) => { const p = place(ev); const n = within(p) ? stage.at(...p)?.id ?? nearby(p) : null; return n === from ? null : n; };
    follow(e, {
      move(ev) {
        const p = place(ev);
        moving ||= Math.hypot(p[0] - p0[0], p[1] - p0[1]) > 5;
        if (!moving) return;
        root.classList.add("carrying");
        const to = goal(ev);
        loose(from, p, to);
        $("#own-hint").textContent = !to ? "drop it on a box, or on empty space for a new step." : has([from, to]) ? `${from} already leads to ${to}.` : `let go to connect ${from} to ${to}.`;
        ports();
      },
      drop(ev) {
        picked = from;
        if (!moving) {
          // A click starts a wire too. The next click on a box ends it.
          linking = linking === from ? null : from;
          return;
        }
        const to = goal(ev);
        const p = place(ev);
        if (to) connect(from, to);
        else if (within(p) && stage.at(...p)?.id !== from) add("step", { after: from, at: stage.spot(p[0] - (stage.down ? 28 * stage.s : 0), p[1] - (stage.down ? 0 : 16 * stage.s)) });
      },
      end() {
        root.classList.remove("carrying");
        stage.drag({}, linking ? targets(linking) : undefined);
        mark();
        controls();
      },
    });
  });

  explore(stage, { grab, ontap: () => { if (graph) pick(null); } });
  root.addEventListener("dblclick", (e) => {
    const n = graph && stage.at(...place(e));
    if (n) { pick(n.id); rename(); }
  });
  // The keyboard: arrows go from box to box, Enter selects, and Enter again renames.
  stage.labels.addEventListener("focusin", (e) => {
    const n = node(e.target.textContent);
    if (!graph || !n) return;
    active = n.id;
    for (const [name, el] of stage.tags) el.tabIndex = name === active ? 0 : -1;
    const [x, y] = [n.x * stage.s + stage.ox, n.y * stage.s + stage.oy];
    if (x < 0 || y < 0 || x + n.width * stage.s > stage.w || y + n.height * stage.s > stage.h) stage.center(n);
  });
  stage.labels.addEventListener("keydown", (e) => {
    const n = graph && node(e.target.textContent);
    if (!n || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.startsWith("Arrow")) {
      const next = beside(n, e.key, stage.next.nodes.values());
      if (!next) return;
      focus(next.id);
      if (linking) { if (next.id === linking) stage.drag({}, targets(linking)); else loose(linking, null, next.id); }
      else if (picked) pick(next.id);
    } else if (e.key === "Enter" || e.key === " ") {
      if (linking) { if (n.id === linking) pick(linking); else finish(n.id); }
      else if (picked !== n.id) pick(n.id);
      else if (e.key === " ") pick(null);
      else rename();
    } else if (e.key === "F2") { pick(n.id); rename(); }
    else if ((e.key === "Delete" || e.key === "Backspace") && picked) { remove(); focus(); }
    else if (e.key === "Escape") pick(linking);
    else return;
    e.preventDefault();
  });
  root.addEventListener("keydown", (e) => {
    if (e.target !== root || !graph) return;
    if (e.key === "Delete" || e.key === "Backspace") remove();
    else if (e.key === "Enter" && picked) rename();
    else if (e.key === "Escape") pick(null);
    else return;
    e.preventDefault();
  });

  $("#remove").addEventListener("click", () => { remove(); focus(); });
  $("#connect").addEventListener("click", () => {
    linking = picked;
    stage.drag({}, targets(linking));
    controls();
    focus(linking);
    message.textContent = `choose the box that comes after ${linking}.`;
  });
  $("#rename").addEventListener("click", rename);
  $("#after").addEventListener("click", () => { add("step", { after: picked }); focus(); });
  text.addEventListener("scroll", () => ink.scrollTo(text.scrollLeft, text.scrollTop));
  $("#clear").addEventListener("click", () => { if (!graph) { graph = { nodes: [], edges: [] }; } picked = null; edit({ nodes: ["start"], edges: [] }, { previous: undefined }); });
  $("#undo").addEventListener("click", () => {
    const last = past.pop();
    if (!last) return;
    text.value = last.text;
    for (const s of samples) s.checked = false;
    show(last.graph, last.shown);
  });
  $("#refresh").addEventListener("click", big);
  tidy.addEventListener("click", () => edit(graph, { relayout: true, say: "tidied up." }));
  free.addEventListener("change", () => {
    // Leaving free mode puts every box back in the layout.
    if (!free.checked && shown?.byHand) edit(graph, { say: "tidied up." });
    else controls();
  });
  const update = () => {
    let next;
    try { next = read(text.value); }
    catch (e) { message.textContent = e.message; text.setAttribute("aria-invalid", "true"); return; }
    remember();
    show(next, shown ?? undefined);
  };
  text.addEventListener("input", () => {
    for (const s of samples) s.checked = false;
    paint();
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
