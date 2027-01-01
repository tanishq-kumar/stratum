// A graph whose boxes you can drag. The engine finds new paths for the wires at every step, and no other box moves.
import { layout, routeEdges } from "./packages/js/src/index.mjs";
import { byId, cutEdges, inside as within } from "./geometry.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ROOM = 12; // between two boxes, after one was let go on top of the other
const same = (a, b) => JSON.stringify([a.sourcePoint, a.bends, a.targetPoint]) === JSON.stringify([b.sourcePoint, b.bends, b.targetPoint]);

/** Wires that only know their own two boxes, as many editors draw them. */
function simple(nodes, edges, down) {
  const at = byId({ nodes });
  const turn = ([x, y]) => (down ? [y, x] : [x, y]);
  return edges.map((e) => {
    const [s, t] = [at.get(e.source), at.get(e.target)];
    const from = down ? [s.y + s.height, s.x + s.width / 2] : [s.x + s.width, s.y + s.height / 2];
    const to = down ? [t.y, t.x + t.width / 2] : [t.x, t.y + t.height / 2];
    const middle = (from[0] + to[0]) / 2;
    return { ...e, sourcePoint: turn(from), bends: Math.abs(from[1] - to[1]) < 1 ? [] : [turn([middle, from[1]]), turn([middle, to[1]])], targetPoint: turn(to) };
  });
}

/**
 * Starts the demo on a stage. `graph(small)` gives { nodes, edges, options }, and `tour(small)` the way of a box that
 * moves by itself: { id, to: [[x, y], ...] } from its first place. `tell` gets { moved, changed, count, cut, ms, held }.
 */
export function dragging(stage, { graph, tour, narrow, routed = () => true, tell }) {
  const { root } = stage;
  let nodes, edges, paths, first, box, options, down, picked, before, run;
  let moved = false;
  let spent = 0;
  let steps = 0;

  /** The part of the graph that the stage shows: all of it, so a box can go to every corner. */
  function frame() {
    const [x0, y0] = [Math.min(...nodes.map((n) => n.x)) - 16, Math.min(...nodes.map((n) => n.y)) - 16];
    const [x1, y1] = [Math.max(...nodes.map((n) => n.x + n.width)) + 16, Math.max(...nodes.map((n) => n.y + n.height)) + 16];
    const [w, h] = [root.clientWidth - 2 * stage.pad, root.clientHeight - 2 * stage.pad];
    const s = Math.min(w / (x1 - x0), h / (y1 - y0), 1.3);
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    box = [cx - w / s / 2, cy - h / s / 2, cx + w / s / 2, cy + h / s / 2];
  }
  const inside = (n, x, y) => [Math.min(Math.max(x, box[0] + 4), box[2] - n.width - 4), Math.min(Math.max(y, box[1] + 4), box[3] - n.height - 4)];
  function find(live) {
    if (!routed()) return simple(nodes, edges, down);
    const t0 = performance.now();
    const r = routeEdges(nodes, edges, { direction: options.direction, previous: paths, dragging: live });
    if (live) { spent += performance.now() - t0; steps++; }
    return r.edges;
  }
  function show({ held = null, animate = false, glide = false } = {}) {
    // The held box is drawn last, on top of the others.
    const r = { nodes: held ? [...nodes.filter((n) => n.id !== held), nodes.find((n) => n.id === held)] : nodes, edges: paths };
    const all = byId(r);
    const cut = cutEdges(r);
    for (const e of paths) {
      const path = [e.sourcePoint, ...e.bends, e.targetPoint];
      if ([e.source, e.target].some((id) => path.some((p, i) => i && within(path[i - 1], p, all.get(id))))) cut.add(e.id);
    }
    const old = new Map((before ?? paths).map((e) => [e.id, e]));
    const changed = paths.filter((e) => !same(e, old.get(e.id)));
    const lit = !routed() ? cut : new Set(held ? changed.map((e) => e.id) : []);
    stage.down = down;
    stage.show(r, { cut: lit, fresh: new Set([held ?? picked].filter(Boolean)), box, animate, glide });
    const h = all.get(held);
    for (const [id, el] of stage.tags) {
      const n = all.get(id);
      el.classList.toggle("held", id === held);
      el.classList.toggle("under", Boolean(h) && n !== h && h.x < n.x + n.width && n.x < h.x + h.width && h.y < n.y + n.height && n.y < h.y + h.height);
    }
    tell({ moved, changed: changed.length, count: edges.length, cut: cut.size, ms: steps ? spent / steps : null, held });
  }
  const place = (id, x, y) => { nodes = nodes.map((n) => { if (n.id !== id) return n; const [a, b] = inside(n, x, y); return { ...n, x: a, y: b }; }); };
  function lift() { before = paths; spent = steps = 0; moved = true; }
  function step(id, x, y) { place(id, x, y); paths = find(true); show({ held: id, glide: true }); }
  /** A box that lies on another one moves to the closest free place. */
  function free(id) {
    const n = nodes.find((v) => v.id === id);
    const hit = (x, y) => nodes.some((o) => o !== n && x < o.x + o.width + ROOM && o.x < x + n.width + ROOM && y < o.y + o.height + ROOM && o.y < y + n.height + ROOM);
    if (!hit(n.x, n.y)) return;
    for (let r = 6; r < 600; r += 6) {
      for (let k = 0; k < 24; k++) {
        const [x, y] = inside(n, n.x + r * Math.cos((k * Math.PI) / 12), n.y + r * Math.sin((k * Math.PI) / 12));
        if (!hit(x, y)) { place(id, x, y); return; }
      }
    }
  }
  function drop(id) { free(id); paths = find(false); show({ glide: true }); }
  function stop() { cancelAnimationFrame(run); run = 0; }
  function reset(animate = true) {
    stop();
    down = narrow.matches;
    const g = graph(down);
    ({ edges, options } = g);
    nodes = layout(g.nodes, edges, options).nodes;
    first = nodes;
    picked = before = null;
    moved = false;
    spent = steps = 0;
    paths = undefined;
    paths = find(false);
    frame();
    show({ animate });
  }

  // With a mouse or a finger.
  const at = (e) => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  root.addEventListener("pointerdown", (e) => {
    if (e.button || !e.isPrimary) return;
    const n = stage.at(...at(e));
    if (!n) {
      // A click on a box and then on a free place moves it there, without a drag.
      if (picked && e.pointerType === "mouse") { const [x, y] = stage.spot(...at(e)); const id = picked; const b = nodes.find((v) => v.id === id); stop(); lift(); picked = null; place(id, x - b.width / 2, y - b.height / 2); drop(id); }
      return;
    }
    stop();
    const start = at(e);
    const [gx, gy] = stage.spot(...start);
    const grip = [gx - n.x, gy - n.y];
    let live = false;
    let next = null;
    let frame = 0;
    const end = new AbortController();
    const on = (type, f) => addEventListener(type, (ev) => { if (ev.pointerId === e.pointerId) f(ev); }, { signal: end.signal });
    const done = () => { end.abort(); cancelAnimationFrame(frame); root.classList.remove("carrying"); };
    on("pointermove", (ev) => {
      const p = at(ev);
      if (!live) {
        if (Math.hypot(p[0] - start[0], p[1] - start[1]) < 4) return;
        live = true;
        picked = null;
        root.classList.add("carrying");
        lift();
      }
      // Some mice report more often than the screen can show.
      next = p;
      frame ||= requestAnimationFrame(() => { frame = 0; const [x, y] = stage.spot(...next); step(n.id, x - grip[0], y - grip[1]); });
    });
    on("pointerup", (ev) => {
      done();
      if (live) { const [x, y] = stage.spot(...at(ev)); place(n.id, x - grip[0], y - grip[1]); drop(n.id); return; }
      picked = picked === n.id ? null : n.id;
      show();
    });
    on("pointercancel", () => { done(); if (live) drop(n.id); });
  });
  // With the keyboard: Tab goes to a box, and the arrow keys move it.
  root.addEventListener("keydown", (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const id = [...stage.tags].find(([, el]) => el === document.activeElement)?.[0];
    if (!way || !id) return;
    e.preventDefault();
    stop();
    if (!e.repeat) lift();
    const n = nodes.find((v) => v.id === id);
    step(id, n.x + way[0] * 16, n.y + way[1] * 16);
  });
  root.addEventListener("keyup", (e) => {
    if (!e.key.startsWith("Arrow") || !moved) return;
    const id = [...stage.tags].find(([, el]) => el === document.activeElement)?.[0];
    if (id) drop(id);
  });

  /** Moves a box through the graph by itself. */
  function play() {
    if (moved) reset(false);
    const { id, to } = tour(down);
    const n = first.find((v) => v.id === id);
    const spots = [[0, 0], ...to].map(([x, y]) => [n.x + x, n.y + y]);
    lift();
    if (calm.matches) { place(id, ...spots.at(-1)); drop(id); return; }
    const TIME = 1100;
    let start;
    const tick = (now) => {
      start ??= now;
      const t = (now - start) / TIME;
      const k = Math.floor(t);
      if (k >= spots.length - 1) { run = 0; place(id, ...spots.at(-1)); drop(id); return; }
      const f = t - k;
      const s = f * f * (3 - 2 * f);
      step(id, ...[0, 1].map((i) => spots[k][i] + (spots[k + 1][i] - spots[k][i]) * s));
      run = requestAnimationFrame(tick);
    };
    run = requestAnimationFrame(tick);
  }

  let width = root.clientWidth;
  narrow.addEventListener("change", () => { if (narrow.matches !== down) reset(false); });
  new ResizeObserver(() => { if (root.clientWidth === width) return; width = root.clientWidth; frame(); show(); }).observe(root);
  reset(false);
  // The first calls are slower, while the browser compiles the engine.
  const warm = first.map((n) => ({ ...n }));
  for (let i = 0; i < 60; i++) { warm[i % warm.length].y += i % 2 ? 9 : -9; routeEdges(warm, edges, { dragging: true }); }
  return { reset, play, again() { before = null; paths = undefined; paths = find(false); show({ glide: true }); } };
}

/** A podcast, from the microphone to the people who listen. */
export const podcast = (small) => ({
  nodes: ["record", "edit", "transcript", "cover", "mix", "clips", "notes", "publish", "social", "feed", "site"].map((id) => ({ id, width: Math.max(small ? 76 : 88, id.length * 9 + (small ? 6 : 22)), height: 34 })),
  edges: "record>edit record>transcript record>cover edit>mix edit>clips transcript>notes cover>publish mix>publish clips>social notes>publish notes>site publish>feed publish>site publish>social"
    .split(" ").map((id) => { const [source, target] = id.split(">"); return { id, source, target }; }),
  options: { direction: small ? "DOWN" : "RIGHT", layering: "network_simplex", nodePlacement: "brandes_koepf", spacingNodeNode: small ? 14 : 34, spacingBetweenLayers: small ? 62 : 84 },
});
