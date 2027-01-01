import { layout, layoutCompound, routeEdges } from "./packages/js/src/index.mjs";
import { bezier, curves } from "./geometry.js";
import { id, read, write } from "./graph-text.js";
import { draw } from "./notes.js";
import { explore } from "./explore.js";
import { Stage } from "./stage.js";

const $ = (s) => document.querySelector(s);
const WIRES = ["ORTHOGONAL", "SPLINES", "POLYLINE"];
const SPACE = { tight: [10, 18], normal: [20, 28], roomy: [40, 56] };
const widthOf = (name) => Math.max(56, name.length * 8 + 24);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
const SAMPLES = {
  attention: "embed -> query -> attend\nembed -> key -> attend\nembed -> value -> attend\nembed -> mask -> attend\nattend -> add\nembed -> add\nadd -> mlp -> logits\nadd -> logits",
  release: "commit -> build -> test -> publish\ncommit -> lint -> publish\nbuild -> sign -> publish\npublish -> npm\npublish -> pypi\npublish -> notes\ncommit -> notes",
  shop: "browser -> api: https\napi -> auth -> redis\napi -> orders -> postgres\norders -> queue -> worker\nworker -> email: receipt\nworker -> worker: retry\nworker -> postgres\nservices: api, auth, orders, worker\ndata: postgres, redis, queue\ncloud: services, data",
  ticket: "new -> in work: pick up\nin work -> testing: try it\ntesting -> in work: still broken\ntesting -> solved: works\nsolved -> new: it is back\nin work -> in work: retry",
};
// Themes that have an example of their own: the name of its tab, and the graph.
const THEMED = {
  blood: ["blood flow", "lungs -> left heart: oxygen\nleft heart -> arteries\narteries -> brain -> veins\narteries -> gut -> liver -> veins\narteries -> liver\narteries -> kidneys -> veins\narteries -> muscles -> veins\nveins -> right heart\nright heart -> lungs: low oxygen"],
  rock: ["rock cycle", "magma -> igneous: cools\nigneous -> sediment: wears down\nsediment -> sedimentary: packs\nsedimentary -> metamorphic: heat\nmetamorphic -> magma: melts\nigneous -> metamorphic: heat\nmetamorphic -> sediment: wears down"],
  ice: ["ice core", "snow -> firn: packs\nfirn -> ice: seals\nice -> core: drill\ncore -> bubbles -> old air\ncore -> isotopes -> warmth\ncore -> ash -> eruptions\ncore -> layers -> age\nold air -> climate\nwarmth -> climate\neruptions -> climate\nage -> climate\nlab: bubbles, isotopes, ash, layers"],
  loom: ["shirt", "cotton -> yarn: spin\nyarn -> warp -> loom\nyarn -> dye -> weft -> loom\nloom -> cloth: weave\ncloth -> cut -> sew -> shirt\nyarn -> sew: thread\nmill: dye, warp, weft, loom"],
  circuit: ["adder", "a -> xor 1\nb -> xor 1\na -> and 1\nb -> and 1\nxor 1 -> xor 2\ncarry in -> xor 2\nxor 1 -> and 2\ncarry in -> and 2\nxor 2 -> sum\nand 1 -> or\nand 2 -> or\nor -> carry out"],
};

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
function hold({ nodes, edges, labels, groups }, last, at, { down, style, redo, view, dragging = false }) {
  const old = new Map(last.nodes.map((n) => [n.id, n]));
  const put = new Map();
  let box = last.box;
  for (const id of nodes) {
    const size = { width: widthOf(id), height: 32 };
    if (old.has(id)) {
      const n = { ...old.get(id), ...size, ...at[id], parentId: undefined };
      if (n.ports) n.ports = redo ? undefined : n.ports.map((p) => ({ ...p, x: p.x + n.x - old.get(id).x, y: p.y + n.y - old.get(id).y }));
      put.set(id, n);
    }
    else if (at[id]) put.set(id, { id, ...size, ...at[id] });
  }
  for (const id of nodes) {
    if (put.has(id)) continue;
    // A new box without a place goes after the box that leads to it, where there is room.
    const n = { id, width: widthOf(id), height: 32 };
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
  // A group goes around what is in it. Groups in groups come first.
  const round = new Map();
  const wrap = (group) => {
    const all = groups.get(group).map((m) => (groups.has(m) ? round.get(m) ?? wrap(m) : put.get(m)));
    const [x, y] = [Math.min(...all.map((o) => o.x)) - 24, Math.min(...all.map((o) => o.y)) - 52];
    const n = { id: group, x, y, width: Math.max(...all.map((o) => o.x + o.width)) + 24 - x, height: Math.max(...all.map((o) => o.y + o.height)) + 24 - y };
    round.set(group, n);
    return n;
  };
  for (const group of groups.keys()) if (!round.has(group)) wrap(group);
  for (const [group, members] of groups) for (const m of members) (round.get(m) ?? put.get(m)).parentId = group;
  const same = (id) => { const [a, b] = [old.get(id), put.get(id)]; return a && a.x === b.x && a.y === b.y && a.width === b.width; };
  const wires = new Map(last.edges.map((e) => [e.id, e]));
  const all = [...[...round.values()].reverse(), ...put.values()];
  // With square corners, the engine finds a path around the boxes for every wire.
  if (style === "ORTHOGONAL") {
    const placed = all.map((n) => (n.ports ? { ...n, ports: n.ports.map((p) => ({ id: p.id, side: p.side, offset: p.side === "EAST" || p.side === "WEST" ? p.y - n.y : p.x - n.x })) } : n));
    const plug = (n, key) => put.get(n).ports?.find((p) => p.id === key)?.id;
    const asked = edges.map(([a, b]) => { const key = `${a}>${b}`; return { id: key, source: a, target: b, label: labels.get(key), sourcePort: plug(a, `${key}/s`), targetPort: plug(b, `${key}/t`) }; });
    const r = routeEdges(placed, asked, { direction: down ? "DOWN" : "RIGHT", previous: redo ? undefined : last, dragging });
    return { byHand: true, box, nodes: all, edges: r.edges.map((e, i) => ({ ...e, label: asked[i].label })) };
  }
  return {
    byHand: true, box, nodes: all,
    edges: edges.map(([a, b]) => {
      const key = `${a}>${b}`;
      const kept = wires.get(key);
      const label = labels.get(key);
      if (!redo && kept && same(a) && same(b) && (kept.label ?? "") === (label ?? "")) return kept;
      const port = (n, end) => { const p = n.ports?.find((p) => p.id === `${key}${end}`); return p && (down ? p.x - n.x : p.y - n.y); };
      const [from, to] = [put.get(a), put.get(b)];
      const e = { id: key, source: a, target: b, label, ...elbow(from, to, down, style, port(from, "/s"), port(to, "/t")) };
      if (label) { const [cx, cy] = half([e.sourcePoint, ...e.bends, e.targetPoint]); e.labelPosition = { cx, cy }; }
      return e;
    }),
  };
}
/** The point in the middle of a path. */
function half(path) {
  const len = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1]));
  let left = len.reduce((a, b) => a + b, 0) / 2;
  for (let i = 0; i < len.length; i++) {
    if (left <= len[i] && len[i]) return [0, 1].map((k) => path[i][k] + ((path[i + 1][k] - path[i][k]) * left) / len[i]);
    left -= len[i];
  }
  return path[0];
}
/** A wire from one box to another. With square corners it goes around both when the second is behind the first. */
function elbow(a, b, down, style, out, into) {
  const turn = (n) => (down ? { x: n.y, y: n.x, w: n.height, h: n.width } : { x: n.x, y: n.y, w: n.width, h: n.height });
  const [s, t] = [turn(a), turn(b)];
  const [x0, y0, x1, y1] = [s.x + s.w, s.y + (out ?? s.h / 2), t.x, t.y + (into ?? t.h / 2)];
  let bends;
  if (style === "POLYLINE" && a !== b) bends = [];
  else if (style === "SPLINES" && a !== b) {
    const k = Math.max(24, Math.abs(x1 - x0) / 2);
    bends = bezier([[x0, y0], [x0 + k, y0], [x1 - k, y1], [x1, y1]]);
  } else if (x1 - x0 >= 20) bends = Math.abs(y1 - y0) < 1 ? [] : [[(x0 + x1) / 2, y0], [(x0 + x1) / 2, y1]];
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

/** Starts the playground. `onchange` is called after every change. */
export function playground(narrow, OPTIONS, onchange) {
  const stage = new Stage($("#own"), { grid: 24, foot: 48 });
  const { root } = stage;
  const text = $("#graph");
  const message = $("#own-status");
  const last = $("[data-sample='10k']").parentElement;
  const own = last.cloneNode(true); // the tab of the theme. it is on the page only when the theme has an example
  own.firstElementChild.dataset.sample = "theme";
  last.before(own);
  const samples = document.querySelectorAll("[data-sample]");
  const chips = document.querySelectorAll("[data-chip]");
  const port = $("#port");
  const menu = $("#menu");
  const ink = $("#ink-text");
  const free = $("#free"); // on: boxes stay where they are put
  const tidy = $("#tidy");
  const wireMenu = $("#wire-menu");
  const zoneMenu = $("#zone-menu");
  const pen = $("#draw"); // on: the next drag draws a group
  const knobs = document.querySelectorAll("[data-knob]"); // only on the page of the playground
  const knob = { direction: null, wires: "ORTHOGONAL", space: "normal", ends: "shared" };
  const down = () => (knob.direction ? knob.direction === "DOWN" : narrow.matches);
  let graph = null; // null while the 10,000 nodes are on show
  let shown = null;
  let picked = null;
  let wire = null; // the selected wire
  let zone = null; // the selected group
  let drawing = false;
  let after = null; // what to do when the graph stands still
  let many = null; // the 10,000 nodes
  let asked = null; // what the layout was called with
  let over = null;
  let linking = null; // the box a new wire starts from, after a click on its dot
  let active = null; // the box that the Tab key goes to
  let past = [];
  let wait;

  const place = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const within = ([x, y]) => x >= 0 && y >= 0 && x <= stage.w && y <= stage.h;

  // Laying out and showing.

  const count = (n, m) => `${plural(n, "node")}, ${plural(m, "edge")}`;
  /** What the layout gets: groups, boxes and wires, with a port for every wire if they are apart. */
  function ask({ nodes, edges, labels, groups }) {
    const owner = new Map([...groups].flatMap(([g, members]) => members.map((m) => [m, g])));
    return {
      nodes: [...[...groups.keys()].map((g) => ({ id: g, parentId: owner.get(g) })), ...nodes.map((n) => ({ id: n, parentId: owner.get(n), width: widthOf(n), height: 32 }))],
      edges: edges.map((e) => { const label = labels.get(id(e)); return { id: id(e), source: e[0], target: e[1], ...(label ? { label } : {}) }; }),
    };
  }
  /** Gives every wire its own place on its boxes, in the order in which the other ends lie. */
  function apart({ nodes, edges }, options) {
    const at = new Map((nodes.some((n) => n.parentId) ? layoutCompound : layout)(nodes, edges, options).nodes.map((n) => [n.id, options.direction === "DOWN" ? n.x + n.width / 2 : n.y + n.height / 2]));
    const [out, into] = options.direction === "DOWN" ? ["SOUTH", "NORTH"] : ["EAST", "WEST"];
    const side = (n, mine, other, end, side) => edges.filter((e) => e[mine] === n.id).sort((a, b) => at.get(a[other]) - at.get(b[other])).map((e) => ({ id: `${e.id}${end}`, side }));
    return {
      nodes: nodes.map((n) => { const ports = [...side(n, "source", "target", "/s", out), ...side(n, "target", "source", "/t", into)]; return ports.length ? { ...n, ports } : n; }),
      edges: edges.map((e) => ({ ...e, sourcePort: `${e.id}/s`, targetPort: `${e.id}/t` })),
    };
  }
  function run(graph, previous) {
    const [spacingNodeNode, spacingBetweenLayers] = SPACE[knob.space];
    const options = { ...OPTIONS, direction: down() ? "DOWN" : "RIGHT", spacingNodeNode, spacingBetweenLayers, edgeRouting: knob.wires };
    if (knob.ends === "apart" && graph.nodes.length < 1000) graph = apart(graph, options);
    const { nodes, edges } = graph;
    const nested = nodes.some((n) => n.parentId);
    asked = { nodes, edges, options };
    // The engine places groups anew every time, so there `previous` has no use.
    const call = nested ? () => layoutCompound(nodes, edges, options) : () => layout(nodes, edges, { ...options, previous });
    let r = call();
    // Browsers round their clocks, so time many runs together.
    let runs = 0;
    const t0 = performance.now();
    let t1 = t0;
    while (runs < 5 || (t1 - t0 < 40 && runs < 5000)) { r = call(); runs++; t1 = performance.now(); }
    const ms = (t1 - t0) / runs;
    $("#ms").textContent = `${ms < 0.01 ? "<0.01" : ms < 10 ? ms.toFixed(2) : ms.toFixed(0)} ms`;
    r.nodes.forEach((n, i) => { n.parentId = nodes[i].parentId; });
    r.edges.forEach((e, i) => { e.label = edges[i].label; });
    if (knob.wires === "SPLINES") curves(r);
    message.textContent = `${count(nodes.length - new Set(nodes.map((n) => n.parentId).filter(Boolean)).size, edges.length)}. layout only, average of ${plural(runs, "run")} in this browser.`;
    return r;
  }
  /** Shows a graph. Boxes keep their order from `previous`, the last layout. In free mode they keep their places. */
  function show(next, previous, say, { at = {}, relayout = !free.checked, redo = false } = {}) {
    const focused = stage.labels.contains(document.activeElement);
    graph = next;
    many = null;
    picked = next.nodes.includes(picked) ? picked : null;
    wire = next.edges.some((e) => id(e) === wire) ? wire : null;
    zone = next.groups.has(zone) ? zone : null;
    over = linking = stage.hover = null;
    stage.down = down();
    if (previous && !relayout) {
      shown = hold(next, previous, at, { down: down(), style: knob.wires, redo, view: [...stage.spot(0, 0), ...stage.spot(stage.w, stage.h)] });
      $("#ms").textContent = "by hand";
      message.textContent = `${count(next.nodes.length, next.edges.length)}. press auto layout to tidy up.`;
    } else shown = run(ask(next), previous);
    paper(shown, { box: shown.box });
    shown.box = stage.next.box;
    mark();
    if (say) message.textContent = `${say} ${message.textContent}`;
    text.removeAttribute("aria-invalid");
    controls();
    if (focused) focus();
  }
  /** A layout on the stage, with its words and ports. */
  function paper(r, more) {
    draw(stage, r, { down: down(), ...more });
    const place = stage.onbuild;
    stage.onbuild = () => { place(); ports(); };
  }
  function big(again) {
    if (!again) {
      remember();
      many = tenThousand(1 + Math.floor(Math.random() * 1e9));
      graph = shown = picked = wire = zone = over = linking = stage.hover = after = null;
      drawing = false;
      text.value = "";
      text.removeAttribute("aria-invalid");
    }
    paper(run(many));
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
      : drawing ? "draw around the boxes that belong together."
      : zone ? `drag boxes into ${zone}, or out of it.`
      : wire ? `${wire.replace(">", " leads to ")}.`
      : picked ? `drag the dot on ${picked} to connect it.` : free.checked ? "boxes stay where you put them." : "drag a box in, or drop it on a wire.";
    $(".tray").classList.toggle("off", !graph);
    $("#own-note").textContent = graph ? (knob.wires === "ORTHOGONAL" ? "double-click a box to rename it." : "curved and straight wires can cross a box. square wires go around.") : "to edit again, press undo or pick another example.";
    text.placeholder = graph ? "build -> test" : "type to start your own:\nbuild -> test";
    for (const [k, v] of [["role", "listbox"], ["aria-label", "Boxes"]]) if (graph) stage.labels.setAttribute(k, v); else stage.labels.removeAttribute(k);
    root.classList.toggle("editing", !!graph);
    root.classList.toggle("drawing", drawing);
    pen.setAttribute("aria-pressed", String(drawing));
    $("#take-out").hidden = !picked || !of(picked);
    paint();
    ports();
    onchange?.();
  }
  /** Colours the text: arrows in red, and the selected box as a stamp. */
  function paint() {
    ink.replaceChildren(...text.value.split(/(->|\n|:(?=\s)|,)/).flatMap((part) => {
      if (part === ":" || part === ",") return Object.assign(document.createElement("s"), { textContent: part });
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
    stage.point({ node: picked ?? zone, target, edges: wire ? [wire] : graph.edges.filter((e) => e.includes(picked)).map(id) });
    active = picked ?? (graph.nodes.includes(active) ? active : graph.nodes[0]);
    for (const [name, el] of stage.tags) {
      if (graph.groups.has(name)) { for (const a of ["role", "tabindex", "aria-selected", "aria-label"]) el.removeAttribute(a); el.setAttribute("aria-hidden", "true"); continue; }
      el.removeAttribute("aria-hidden");
      const to = graph.edges.filter((e) => e[0] === name).map((e) => e[1]);
      el.setAttribute("role", "option");
      el.tabIndex = name === active ? 0 : -1;
      el.setAttribute("aria-selected", String(name === picked));
      el.setAttribute("aria-label", `${name}${of(name) ? `, in ${of(name)}` : ""}${to.length ? `, leads to ${to.join(", ")}` : ""}`);
    }
  }
  /** The group a box is in. */
  const of = (name) => [...graph.groups].find(([, members]) => members.includes(name))?.[0];
  const focus = (name = active) => stage.tags.get(name)?.focus({ preventScroll: true });

  // Editing.

  const remember = () => { if (graph) past = [...past.slice(-49), { graph, shown, text: text.value }]; };
  function edit(next, { previous = shown, say, at, relayout, was = text.value } = {}) {
    remember();
    for (const s of samples) s.checked = false;
    // Words need their wire, and groups need something in them.
    const wires = new Set(next.edges.map(id));
    next = { labels: graph.labels, groups: graph.groups, ...next };
    next.labels = new Map([...next.labels].filter(([k]) => wires.has(k)));
    for (let size = -1; size !== next.groups.size;) {
      size = next.groups.size;
      next.groups = new Map([...next.groups].map(([g, members]) => [g, members.filter((m) => next.nodes.includes(m) || next.groups.has(m))]).filter(([, members]) => members.length));
    }
    text.value = write(next, was, knobs.length ? 34 : 25);
    show(next, previous, say, { at, relayout });
  }
  function fresh(name) {
    let out = name;
    for (let i = 2; graph.nodes.includes(out) || graph.groups.has(out); i++) out = `${name} ${i}`;
    return out;
  }
  const has = (e) => graph.edges.some((o) => id(o) === id(e));
  const link = (edges, ...more) => [...edges, ...more.filter((e) => e[0] !== e[1] && !edges.some((o) => id(o) === id(e)))];
  /** Adds a new box on an edge, after a box, or on its own. */
  function add(kind, { edge, after, at: spot, group }) {
    const name = fresh(kind);
    const at = spot ? { [name]: { x: spot[0], y: spot[1] } } : {};
    const nodes = [...graph.nodes, name];
    const ends = edge && graph.edges.find((e) => id(e) === edge);
    // A box that comes after another one goes in the same group.
    const home = group ?? (after ? of(after) : ends && of(ends[0]) === of(ends[1]) ? of(ends[0]) : undefined);
    const groups = moveTo(graph.groups, name, home);
    picked = name;
    wire = zone = null;
    if (edge) {
      const [a, b] = ends;
      const labels = new Map([...graph.labels].map(([k, v]) => [k === edge ? id([a, name]) : k, v]));
      edit({ nodes, groups, labels, edges: link(graph.edges.filter((e) => id(e) !== edge), [a, name], [name, b]) }, { at, say: `${name} is between ${a} and ${b}.` });
    } else edit({ nodes, groups, edges: after ? link(graph.edges, [after, name]) : graph.edges }, { at, say: after ? `${name} is after ${after}.` : home ? `${name} is in ${home}.` : `${name} is in.` });
  }
  /** The groups after a box moves to another one, or out of all. */
  function moveTo(groups, name, to) {
    const out = new Map([...groups].map(([g, members]) => [g, members.filter((m) => m !== name)]));
    if (to) out.set(to, [...(out.get(to) ?? []), name]);
    return out;
  }
  function connect(a, b) {
    if (a === b) return;
    if (has([a, b])) { // nothing to add, so everything goes back to where it was
      paper(shown, { box: shown.box });
      mark();
      controls();
      message.textContent = `${a} already leads to ${b}.`;
      return;
    }
    edit({ ...graph, edges: link(graph.edges, [a, b]) }, { say: `${a} leads to ${b}.` });
  }
  function remove() {
    if (wire) {
      const [a, b] = graph.edges.find((e) => id(e) === wire);
      edit({ ...graph, edges: graph.edges.filter((e) => id(e) !== wire) }, { say: `${a} no longer leads to ${b}.` });
      return;
    }
    if (zone) {
      // What was in the group goes to the group around it.
      const [name, up] = [zone, of(zone)];
      const inside = graph.groups.get(name);
      const groups = new Map([...graph.groups].filter(([g]) => g !== name).map(([g, members]) => [g, g === up ? members.flatMap((m) => (m === name ? inside : [m])) : members]));
      edit({ ...graph, groups }, { say: `${name} is no longer a group.` });
      return;
    }
    if (!picked) return;
    if (graph.nodes.length === 1) { message.textContent = "keep at least one box."; return; }
    const name = picked;
    // What led to the box now leads to what came after it.
    const into = graph.edges.filter((e) => e[1] === name).map((e) => e[0]);
    const out = graph.edges.filter((e) => e[0] === name).map((e) => e[1]);
    const joined = into.length === 1 || out.length === 1 ? into.flatMap((a) => out.map((b) => [a, b])) : [];
    edit({ ...graph, nodes: graph.nodes.filter((n) => n !== name), edges: link(graph.edges.filter((e) => !e.includes(name)), ...joined) }, { say: `${name} is out.` });
  }
  /** A field on the graph for one name. */
  function field(value, label, [x, y, width, height], done) {
    const input = document.createElement("input");
    const box = picked;
    input.className = "rename";
    root.classList.add("typing");
    input.value = value;
    input.placeholder = label;
    input.setAttribute("aria-label", label);
    const w = Math.max(width * stage.s + 12, 150);
    Object.assign(input.style, { left: `${Math.min(Math.max(x * stage.s + stage.ox - 6, 4), stage.w - w - 4)}px`, top: `${y * stage.s + stage.oy}px`, width: `${w}px`, height: `${Math.max(height * stage.s, 28)}px` });
    if (!width) input.style.textAlign = "left"; // a title starts at the left
    let open = true;
    const close = (keep, back) => {
      if (!open) return;
      open = false;
      const to = input.value.replaceAll("->", " ").replace(/\s+/g, " ").trim();
      input.remove();
      root.classList.remove("typing");
      if (back) if (box) focus(box); else root.focus({ preventScroll: true });
      if (keep && to !== value) done(to);
    };
    input.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") close(true, true); if (e.key === "Escape") close(false, true); });
    input.addEventListener("blur", () => close(true));
    root.append(input);
    input.select();
    input.focus();
  }
  const around = (n) => [n.x, n.y, n.width, n.height];
  /** Names can not have a colon with a space, or a comma, because the text uses them. */
  const plain = (name) => name.replace(/,|:(?=\s|$)/g, " ").replace(/\s+/g, " ").trim();
  function rename() {
    const from = picked;
    if (!from) return;
    field(from, `New name for ${from}`, around(node(from)), (name) => {
      const to = plain(name);
      if (!to || to === from) return;
      if (graph.nodes.includes(to) || graph.groups.has(to)) { message.textContent = `there is already a ${graph.groups.has(to) ? "group" : "box"} called ${to}.`; return; }
      const swap = (s) => (s === from ? to : s);
      const edges = graph.edges.map((e) => e.map(swap));
      const labels = new Map(graph.edges.flatMap((e, i) => (graph.labels.has(id(e)) ? [[id(edges[i]), graph.labels.get(id(e))]] : [])));
      const groups = new Map([...graph.groups].map(([g, members]) => [g, members.map(swap)]));
      const was = text.value.split("\n").map((line) => line.split(/(->|:(?=\s|$)|,)/).map((n, i, all) => (n.trim() === from && !(all[i - 1] === ":" && line.includes("->")) ? n.replace(from, () => to) : n)).join("")).join("\n");
      picked = to;
      edit({ nodes: graph.nodes.map(swap), edges, labels, groups }, { was, previous: { ...shown, nodes: shown.nodes.map((o) => ({ ...o, id: swap(o.id) })), edges: shown.edges.map((o) => ({ ...o, id: id([swap(o.source), swap(o.target)]), source: swap(o.source), target: swap(o.target) })) }, say: `${from} is now ${to}.` });
    });
  }
  /** Puts a new group around boxes and groups, and asks for its name. */
  function enclose(items) {
    if (items.some((m) => m.includes(","))) { message.textContent = "a box in a group can not have a comma in its name."; return; }
    // It goes in the smallest group that holds all of them.
    const above = (m) => { const out = []; for (let g = of(m); g; g = of(g)) out.push(g); return out; };
    const [first, ...rest] = items.map(above);
    const home = first.find((g) => rest.every((list) => list.includes(g)));
    const name = fresh("group");
    let groups = graph.groups;
    for (const m of items) groups = moveTo(groups, m);
    groups = new Map([...groups, [name, items]]);
    picked = wire = null;
    zone = name;
    edit({ ...graph, groups: home ? moveTo(groups, name, home) : groups }, { say: `${plural(items.length, "box", "boxes")} in a group.` });
    after = retitle;
  }
  function retitle() {
    const from = zone;
    const n = node(from);
    field(from, "Name of the group", [n.x + 14 / stage.s, n.y + 3, 0, 24], (name) => {
      const to = plain(name);
      if (!to || to === from) return;
      if (graph.nodes.includes(to) || graph.groups.has(to)) { message.textContent = `there is already a ${graph.groups.has(to) ? "group" : "box"} called ${to}.`; return; }
      const swap = (s) => (s === from ? to : s);
      zone = to;
      edit({ ...graph, groups: new Map([...graph.groups].map(([g, members]) => [swap(g), members.map(swap)])) }, {
        previous: { ...shown, nodes: shown.nodes.map((o) => ({ ...o, id: swap(o.id), parentId: swap(o.parentId) })) },
        was: text.value.split("\n").map((line) => (line.includes("->") ? line : line.split(/(:(?=\s|$)|,)/).map((n) => (n.trim() === from ? n.replace(from, () => to) : n)).join(""))).join("\n"),
        say: `the group is now ${to}.`,
      });
    });
  }
  /** Follows a rectangle around boxes. Groups that fit in it go in as a whole. */
  function lasso(e) {
    const a = place(e);
    const el = Object.assign(document.createElement("div"), { className: "lasso" });
    let items = [];
    follow(e, {
      move(ev) {
        const b = place(ev);
        if (!el.isConnected && Math.hypot(b[0] - a[0], b[1] - a[1]) < 5) return;
        root.append(el);
        const [l, t, right, bottom] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
        Object.assign(el.style, { left: `${l}px`, top: `${t}px`, width: `${right - l}px`, height: `${bottom - t}px` });
        const [[x0, y0], [x1, y1]] = [stage.spot(l, t), stage.spot(right, bottom)];
        const whole = [...graph.groups.keys()].filter((g) => { const n = node(g); return n.x >= x0 && n.y >= y0 && n.x + n.width <= x1 && n.y + n.height <= y1; });
        const middles = graph.nodes.filter((m) => { const n = node(m); const [x, y] = [n.x + n.width / 2, n.y + n.height / 2]; return x >= x0 && y >= y0 && x <= x1 && y <= y1; });
        const held = (m) => { for (let g = of(m); g; g = of(g)) if (whole.includes(g)) return true; return false; };
        items = [...whole, ...middles].filter((m) => !held(m));
        stage.drag({}, new Map(middles.map((m) => [m, 1])));
        $("#own-hint").textContent = items.length ? `let go to group ${middles.length === 1 ? middles[0] : `${middles.length} boxes`}.` : "draw around the boxes that belong together.";
      },
      drop(ev) {
        // A click takes the one box under it.
        if (!el.isConnected) items = [stage.at(...place(ev))?.id].filter(Boolean);
        if (items.length) enclose(items);
        else message.textContent = "there was no box in there.";
      },
      end() { el.remove(); drawing = false; stage.drag(); mark(); controls(); },
    });
  }
  function pencil(on) { pick(null); drawing = on; controls(); }
  function relabel() {
    const key = wire;
    const [cx, cy] = middle(key);
    field(graph.labels.get(key) ?? "", "Word on this wire", [cx - 75 / stage.s, cy - 14 / stage.s, 0, 0], (word) => {
      const labels = new Map(graph.labels);
      if (word) labels.set(key, word); else labels.delete(key);
      wire = key;
      edit({ ...graph, labels }, { say: word ? `the wire says ${word}.` : "the word is gone." });
    });
  }
  function turn() {
    const [a, b] = graph.edges.find((e) => id(e) === wire);
    if (has([b, a])) { message.textContent = `${b} already leads to ${a}.`; return; }
    const labels = new Map([...graph.labels].map(([k, v]) => [k === wire ? id([b, a]) : k, v]));
    const edges = graph.edges.map((e) => (id(e) === wire ? [b, a] : e));
    wire = id([b, a]);
    edit({ ...graph, edges, labels }, { say: `now ${b} leads to ${a}.` });
  }
  /** The group whose title is at a place of the stage. */
  const titleAt = (p) => {
    const y = stage.spot(...p)[1];
    const name = room(p);
    return name && y < node(name).y + 28 ? name : null;
  };
  /** The wire of the word at a place of the stage. */
  const wordAt = (px, py) => {
    const [x, y] = stage.spot(px, py);
    return shown.edges.find(({ label, labelPosition: at }) => at && Math.abs(x - at.cx) < label.length * 3.6 + 8 && Math.abs(y - at.cy) < 11)?.id;
  };
  /** The middle of a wire on the stage. */
  const middle = (key) => { const e = shown.edges.find((e) => e.id === key); return e.labelPosition ? [e.labelPosition.cx, e.labelPosition.cy] : half(stage.next.edges.get(key).path); };
  function pick(name) { picked = name; wire = zone = after = null; drawing = false; linking = null; stage.drag(); mark(); controls(); }
  function pickZone(name) { pick(null); zone = name; mark(); controls(); }
  function pickWire(key) { pick(null); wire = key; mark(); controls(); }
  /** Ends the wire that was started, on a box. */
  function finish(to) {
    picked = linking;
    linking = null;
    stage.drag();
    connect(picked, to);
  }

  // Dragging.

  const node = (name) => stage.next.nodes.get(name);
  const boxes = () => graph.nodes.map(node);
  /** The smallest group at a place of the stage. */
  const room = (p) => {
    const [x, y] = stage.spot(...p);
    return [...graph.groups.keys()].map(node).filter((n) => x >= n.x && y >= n.y && x <= n.x + n.width && y <= n.y + n.height).sort((a, b) => a.width * a.height - b.width * b.height)[0]?.id;
  };
  /** The box at a place of the stage, or the closest one just beside it. */
  const nearby = (p) => {
    const [x, y] = stage.spot(...p);
    let [best, least] = [null, Math.min(14 / stage.s, 9)]; // less than half of the space between layers
    for (const n of boxes()) {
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
    const box = self ? node(self) : { width: widthOf(name), height: 32 };
    const start = self ? stage.spot(...place(e)) : null;
    const grip = self ? [start[0] - box.x, start[1] - box.y] : [box.width / 2, box.height / 2];
    let ghost = null;
    let moving = false;
    let trail = null; // the last step of a box that moves freely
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
      const goal = { p, node: to === self ? null : to, edge: ends?.includes(self) ? null : edge };
      if (goal.node) return goal;
      // In a group, only its own wires come before the group.
      const group = room(p);
      if (goal.edge && group && group !== (self && of(self)) && !ends.every((n) => of(n) === group)) goal.edge = null;
      if (!goal.edge) goal.group = group;
      return goal;
    };
    follow(e, {
      move(ev) {
        if (!moving) {
          if (Math.hypot(ev.clientX - from[0], ev.clientY - from[1]) < 5) return;
          moving = true;
          root.classList.add("carrying");
          if (self) { picked = self; wire = zone = null; paint(); }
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
        if (self && free.checked) {
          // The box moves for real, and its wires find new paths at every step.
          const r = hold(graph, trail ?? shown, { [self]: { x: here.x, y: here.y } }, { down: down(), style: knob.wires, redo: false, view: [-Infinity, -Infinity, Infinity, Infinity], dragging: true });
          r.box = shown.box;
          trail = r;
          paper(r, { box: shown.box, animate: false, glide: true });
          stage.point({ node: self, edges: graph.edges.filter((o) => o.includes(self)).map(id) });
          $("#own-hint").textContent = "let go to leave it here.";
          return;
        }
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
        stage.point({ node: self, target: goal?.node ?? (goal?.group && goal.group !== (self && of(self)) ? goal.group : null) });
        stage.drag(live, smoke);
        const hint = goal?.edge ? "let go to put it on this wire." : goal?.node ? (self ? (has([self, goal.node]) ? `${self} already leads to ${goal.node}.` : `let go to connect ${self} to ${goal.node}.`) : `let go to add it after ${goal.node}.`) : self ? (free.checked ? "let go to leave it here." : goal && goal.group !== of(self) ? (goal.group ? `let go to put it in ${goal.group}.` : `let go to take it out of ${of(self)}.`) : graph.groups.size ? "with groups, the layout picks the place. free move turns that off." : "let go to move it here.") : goal ? (goal.group ? `let go to add it to ${goal.group}.` : "let go to add it on its own.") : "drag it over the graph.";
        $("#own-hint").textContent = hint;
        ports();
      },
      drop(ev) {
        if (!moving) { tap(); return; }
        const goal = aim(ev);
        if (goal) drop({ ...goal, at: [stage.spot(...goal.p)[0] - grip[0], stage.spot(...goal.p)[1] - grip[1]] });
        else if (self) paper(shown, { box: shown.box });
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
      carry(e, kind, { drop: ({ node: after, edge, at, group }) => add(kind, { edge, after, group, at: after ? null : at }), tap: () => {} });
    });
    // A click, or Enter on the keyboard, adds the box after the selected one.
    let dragged = false;
    c.addEventListener("pointerdown", (e) => { dragged = false; follow(e, { move: (m) => { dragged ||= Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) >= 6; }, drop() {}, end() { setTimeout(() => { dragged = false; }); } }); });
    c.addEventListener("click", () => { if (!dragged) add(kind, { after: picked }); });
  }
  const grab = (e, x, y) => {
    if (e.target === port || e.target.closest(".menu, .rename, .tools")) return true;
    if (!graph || e.button) return false;
    if (drawing || (e.shiftKey && !linking)) { lasso(e); return true; }
    const n = stage.at(x, y);
    if (!n) return false;
    if (linking && linking !== n.id) { finish(n.id); return true; }
    carry(e, n.id, {
      self: n.id,
      tap: () => pick(picked === n.id ? null : n.id),
      drop({ at, node: to, edge, group }) {
        if (to) { picked = n.id; connect(n.id, to); return; }
        if (edge) {
          const [a, b] = graph.edges.find((o) => id(o) === edge);
          picked = n.id;
          edit({ ...graph, edges: link(graph.edges.filter((o) => id(o) !== edge), [a, n.id], [n.id, b]) }, { say: `${n.id} is between ${a} and ${b}.` });
          return;
        }
        if (!free.checked && graph.groups.size) {
          const from = of(n.id);
          if (from === group) { paper(shown, { box: shown.box }); return; }
          picked = n.id;
          edit({ ...graph, groups: moveTo(graph.groups, n.id, group) }, { say: group ? `${n.id} is in ${group}.` : `${n.id} is out of ${from}.` });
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
    const n = graph && !busy && !drawing && stage.next?.nodes.get(linking ?? over ?? picked);
    port.hidden = !n;
    if (n) {
      const [x, y] = stage.ends(n).from;
      port.dataset.of = n.id;
      port.classList.toggle("down", stage.down);
      port.style.transform = `translate(${x * stage.s + stage.ox}px, ${y * stage.s + stage.oy}px) translate(-50%, -50%)`;
    }
    $("#own .notes").classList.toggle("away", busy);
    const at = graph && !busy && wire && stage.next?.edges.has(wire) ? middle(wire) : null;
    wireMenu.hidden = !at;
    if (at) {
      const [w, h] = [wireMenu.offsetWidth, wireMenu.offsetHeight];
      const y = at[1] * stage.s + stage.oy;
      wireMenu.style.transform = `translate(${Math.min(Math.max(at[0] * stage.s + stage.ox - w / 2, 6), stage.w - w - 6)}px, ${y - h - 16 < 6 ? y + 16 : y - h - 16}px)`;
    }
    const z = graph && !busy && zone && stage.next?.nodes.get(zone);
    zoneMenu.hidden = !z;
    if (z) {
      const y = z.y * stage.s + stage.oy;
      zoneMenu.style.transform = `translate(${Math.min(Math.max(z.x * stage.s + stage.ox, 6), stage.w - zoneMenu.offsetWidth - 6)}px, ${Math.max(y - zoneMenu.offsetHeight - 8, 6)}px)`;
    }
    if (after && !busy) { const f = after; after = null; f(); }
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

  explore(stage, { grab, still: (x, y) => graph && titleAt([x, y]), ontap: (x, y) => { if (!graph) return; const key = linking ? null : wordAt(x, y) ?? stage.wireAt(x, y, narrow.matches ? 14 : 9); const title = key || linking ? null : titleAt([x, y]); if (key && key !== wire) pickWire(key); else if (title && title !== zone) pickZone(title); else pick(null); } });
  root.addEventListener("dblclick", (e) => {
    const n = graph && stage.at(...place(e));
    if (n) { pick(n.id); rename(); return; }
    const title = graph && titleAt(place(e));
    if (title) { pickZone(title); retitle(); }
  });
  // The keyboard: arrows go from box to box, Enter selects, and Enter again renames.
  stage.labels.addEventListener("focusin", (e) => {
    const n = node(e.target.textContent);
    if (!graph || !n) return;
    active = n.id;
    for (const [name, el] of stage.tags) if (!graph.groups.has(name)) el.tabIndex = name === active ? 0 : -1;
    const [x, y] = [n.x * stage.s + stage.ox, n.y * stage.s + stage.oy];
    if (x < 0 || y < 0 || x + n.width * stage.s > stage.w || y + n.height * stage.s > stage.h) stage.center(n);
  });
  stage.labels.addEventListener("keydown", (e) => {
    const n = graph && node(e.target.textContent);
    if (!n || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key.startsWith("Arrow")) {
      const next = beside(n, e.key, boxes());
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
  $("#take-out").addEventListener("click", () => {
    const [name, from] = [picked, of(picked)];
    edit({ ...graph, groups: moveTo(graph.groups, name, of(from)) }, { say: `${name} is out of ${from}.` });
    focus();
  });
  $("#zone-name").addEventListener("click", retitle);
  $("#ungroup").addEventListener("click", () => { remove(); root.focus({ preventScroll: true }); });
  pen.addEventListener("click", () => pencil(!drawing));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && drawing) pencil(false); });
  $("#say").addEventListener("click", relabel);
  $("#turn").addEventListener("click", () => { turn(); root.focus({ preventScroll: true }); });
  $("#cut-wire").addEventListener("click", () => { remove(); root.focus({ preventScroll: true }); });
  $("#clear").addEventListener("click", () => {
    const empty = !graph; // the 10,000 nodes were on show, and undo already has what was before
    const none = { labels: new Map(), groups: new Map() };
    graph ??= { nodes: [], edges: [], ...none };
    picked = wire = zone = null;
    edit({ nodes: ["start"], edges: [], ...none }, { previous: undefined, was: "" });
    if (empty) past.pop();
    controls();
  });
  $("#undo").addEventListener("click", () => {
    const last = past.pop();
    if (!last) return;
    text.value = last.text;
    for (const s of samples) s.checked = false;
    show(last.graph, last.shown);
  });
  $("#refresh").addEventListener("click", () => big());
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
  /** Puts the tab of the theme in place. A graph that somebody changed stays, and so do the 10,000 nodes. */
  function dress() {
    const mine = THEMED[document.documentElement.dataset.theme];
    const now = [...samples].find((s) => s.checked);
    if (mine) { own.lastChild.data = mine[0]; SAMPLES.theme = mine[1]; last.before(own); } else own.remove();
    if (!now || now.dataset.sample === "10k") return false;
    (mine ? own.firstElementChild : now === own.firstElementChild ? samples[0] : now).checked = true;
    return true;
  }
  const sample = (name) => { text.value = SAMPLES[name]; picked = null; show(read(text.value)); };
  for (const b of samples) {
    b.addEventListener("change", () => {
      clearTimeout(wait);
      if (b.dataset.sample === "10k") { big(); return; }
      remember();
      sample(b.dataset.sample);
    });
  }
  /** Lays out again after a setting changed. In free mode, only a new kind of wire keeps the boxes. */
  function again(which) {
    if (many) { big(true); return; }
    if (shown?.byHand && which === "wires") show(graph, shown, "", { redo: true });
    else show(graph, which === "direction" ? undefined : shown, "", { relayout: true });
  }
  for (const k of knobs) k.addEventListener("change", () => { knob[k.dataset.knob] = k.value; again(k.dataset.knob); });
  const turned = () => { for (const k of knobs) if (k.dataset.knob === "direction") k.checked = k.value === (down() ? "DOWN" : "RIGHT"); };
  narrow.addEventListener("change", () => { if (knob.direction) return; past = []; turned(); if (graph) show(graph); });
  turned();

  // A link holds the whole graph after the #, which browsers do not send to the server.
  const pack = () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ text: text.value, ...knob }));
    return `#g=${btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")}`;
  };
  function unpack() {
    if (!location.hash.startsWith("#g=")) return false;
    try {
      const got = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(location.hash.slice(3).replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0))));
      if (typeof got.text !== "string" || got.text.length > 50000) throw new Error();
      const next = read(got.text);
      for (const k of knobs) if (k.value === got[k.dataset.knob]) { k.checked = true; knob[k.dataset.knob] = k.value; }
      text.value = got.text;
      for (const s of samples) s.checked = false;
      picked = wire = zone = null;
      show(next);
      return true;
    } catch { message.textContent = "this link has no graph that can be read."; return false; }
  }
  dress();
  addEventListener("theme", () => {
    const now = [...samples].find((s) => s.checked);
    if (!dress()) return;
    const next = [...samples].find((s) => s.checked);
    if (next === now && next !== own.firstElementChild) return;
    clearTimeout(wait);
    sample(next.dataset.sample);
  });
  if (!knobs.length || !unpack()) sample([...samples].find((s) => s.checked).dataset.sample);
  if (knobs.length) addEventListener("hashchange", unpack);
  return { pack, asked: () => (graph && !shown.byHand ? asked : graph ? null : undefined) };
}
