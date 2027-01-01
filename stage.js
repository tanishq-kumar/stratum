import { byId, edgePath, parents } from "./geometry.js";
import { FLOATS, Liquid } from "./liquid.js";

const STEPS = 36;
import { MATERIALS } from "./materials.js";
const theme = () => document.documentElement.dataset.theme ?? "dark";
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (2 - 2 * t) ** 3 / 2);
const mix = (a, b, t) => a + (b - a) * t;

/** The same path as evenly spaced points, so any two paths can move into each other. */
function even(path) {
  const len = [0];
  for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
  const out = [];
  for (let k = 0, i = 1; k <= STEPS; k++) {
    const at = (len.at(-1) * k) / STEPS;
    while (i < path.length - 1 && len[i] < at) i++;
    const t = (at - len[i - 1]) / (len[i] - len[i - 1] || 1);
    out.push([mix(path[i - 1][0], path[i][0], t), mix(path[i - 1][1], path[i][1], t)]);
  }
  return out;
}

/** A soft curve that leaves and arrives along the flow of the graph. */
function curve([x0, y0], [x1, y1], down) {
  const k = Math.max(20, Math.abs(down ? y1 - y0 : x1 - x0) / 2);
  const [ax, ay, bx, by] = down ? [x0, y0 + k, x1, y1 - k] : [x0 + k, y0, x1 - k, y1];
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const t = i / STEPS;
    const f = (a, b, c, d) => (1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * c + t ** 3 * d;
    return [f(x0, ax, bx, x1), f(y0, ay, by, y1)];
  });
}

/** Rounds the corners of a path. */
function round(path, radius) {
  const out = [path[0]];
  for (let i = 1; i + 1 < path.length; i++) {
    const [a, b, c] = [path[i - 1], path[i], path[i + 1]];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const lc = Math.hypot(c[0] - b[0], c[1] - b[1]);
    const r = Math.min(radius, la / 2, lc / 2);
    if (r < 0.5) { out.push(b); continue; }
    const p = [b[0] + ((a[0] - b[0]) * r) / la, b[1] + ((a[1] - b[1]) * r) / la];
    const q = [b[0] + ((c[0] - b[0]) * r) / lc, b[1] + ((c[1] - b[1]) * r) / lc];
    for (let k = 0; k <= 4; k++) {
      const t = k / 4;
      const f = (j) => (1 - t) ** 2 * p[j] + 2 * t * (1 - t) * b[j] + t * t * q[j];
      out.push([f(0), f(1)]);
    }
  }
  out.push(path.at(-1));
  return out;
}

export class Stage {
  /** `root` holds a canvas and the element for the labels. */
  constructor(root, { onpick, onadd, onview, wire = 2.6, drops = true, grid = 0, foot = 0 } = {}) {
    this.root = root;
    this.labels = root.querySelector(".labels");
    this.onpick = onpick;
    this.onadd = onadd;
    this.onview = onview;
    this.view = { z: 1, x: 0, y: 0 };
    this.wire = wire;
    this.drops = drops;
    this.foot = foot; // room above and below for the zoom control
    this.grid = grid; // space between the dots of the paper
    this.down = false; // the graph flows down instead of right
    this.live = {}; // what a drag shows: a held box, loose wires, and a wire to leave out
    this.smoke = new Map(); // boxes that smoke: 1 for a little, 2 for more
    this.hover = null;
    this.type = 15; // size of the names in the boxes
    this.time = 4;
    this.now = null;
    this.data = new Float32Array(FLOATS * 1024);
    this.tags = new Map();
    this.liquid = new Liquid(root.querySelector("canvas"));
    this.liquid.onrestore = () => { this.measure(); this.kick(); };
    new ResizeObserver(() => { this.measure(); this.kick(); }).observe(root);
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.kick(); }, { rootMargin: "100px" }).observe(root);
    addEventListener("theme", () => { this.dirty = true; this.kick(); });
    this.measure();
  }

  measure() {
    const { clientWidth: w, clientHeight: h } = this.root;
    // One dot of the screen is a whole number of device pixels.
    const ratio = devicePixelRatio || 1;
    const dot = Math.max(1, Math.round(ratio)) / ratio;
    this.dot = dot;
    this.w = w;
    this.h = h;
    const [cw, ch] = [Math.max(1, Math.ceil(w / dot)), Math.max(1, Math.ceil(h / dot))];
    this.liquid.resize(cw, ch);
    Object.assign(this.liquid.canvas.style, { width: `${cw * dot}px`, height: `${ch * dot}px` });
    this.dirty = true;
  }

  /** Shows a layout. With `box`, the part of the graph to fit, the view stays put if it is already that part. `fresh` nodes are stamped, `hot` nodes get a red border, and `cut` edges are drawn in blood. */
  show(result, { hot = new Set(), fresh = new Set(), cut = new Set(), names = null, flat = false, animate = true, glide = false, box = null } = {}) {
    const nodes = byId(result);
    const big = flat || result.nodes.length > 400;
    const groups = parents(result);
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    const grow = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const n of result.nodes) { grow(n.x, n.y); grow(n.x + n.width, n.y + n.height); }
    const edges = new Map();
    for (const e of result.edges) {
      const path = edgePath(e, nodes);
      for (const p of path) grow(...p);
      edges.set(e.id, { source: e.source, target: e.target, path: big ? path : round(path, 9), even: big ? null : even(path), cut: cut.has(e.id) ? 1 : 0 });
    }
    const heat = new Map([...[...hot].map((id) => [id, 0.5]), ...[...fresh].map((id) => [id, 1])]);
    const next = { nodes, edges, groups, heat, big, names, box: box ?? [x0, y0, x1, y1] };
    if (big) next.flat = this.flatten(next);
    const still = !animate || calm.matches || big || !this.next || this.next.big;
    this.from = still ? null : this.now;
    const stay = box && this.next?.box === box;
    this.paths = this.next?.edges;
    this.next = next;
    this.start = null;
    this.moving = !still;
    this.dirty = true;
    if (!stay) this.view = { z: 1, x: 0, y: 0 };
    if (glide && !big && !calm.matches) this.glide(next);
    this.live = {};
    this.smoke = new Map();
    this.tag();
    this.spots();
    this.onview?.(this.view);
    this.kick();
  }

  /** A wire that gets another shape slides into it, while its ends stay on their boxes. `off` is how far it still is from its new path. */
  glide(next) {
    const way = (p) => p.slice(1).map((b, i) => Math.sign(Math.round(b[0] - p[i][0])) + 3 * Math.sign(Math.round(b[1] - p[i][1]))).join();
    for (const [id, e] of next.edges) {
      const old = this.now?.edges.get(id)?.even;
      const last = this.paths?.get(id);
      if (!old) continue;
      const off = e.even.map((p, i) => { const near = Math.min(i, STEPS - i, 3) / 3; return [(old[i][0] - p[0]) * near, (old[i][1] - p[1]) * near]; });
      if (last?.off || (last && way(last.path) !== way(e.path)) || off.some(([x, y]) => Math.hypot(x, y) > 20)) e.off = off;
    }
  }

  /** A big graph as plain numbers. */
  flatten({ nodes, edges, groups, heat }, lit = new Set()) {
    const boxes = [];
    for (const n of nodes.values()) boxes.push(n.x + n.width / 2, n.y + n.height / 2, n.width / 2, n.height / 2, groups.has(n.id) ? 2 : 1, heat.get(n.id) ?? 0);
    const wires = [];
    for (const [id, { path }] of edges) {
      const on = lit.has(id) ? 1 : 0;
      let at = 0;
      for (let i = 1; i < path.length; i++) {
        wires.push(...path[i - 1], ...path[i], at, i + 1 === path.length ? 1 : 0, on);
        at += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      }
    }
    return { boxes: Float32Array.from(boxes), wires: Float32Array.from(wires) };
  }

  /** Marks nodes (1 for a stamp, 0.5 for a red border with smoke) and edges of a big graph. */
  trace(heat, lit) {
    this.next.heat = heat;
    this.next.flat = this.flatten(this.next, lit);
    this.dirty = true;
    this.kick();
  }

  /** The node drawn at a place of the stage. */
  at(px, py) {
    const [x, y] = [(px - this.ox) / this.s, (py - this.oy) / this.s];
    for (const n of this.next.nodes.values()) {
      if (x >= n.x && x <= n.x + n.width && y >= n.y && y <= n.y + n.height && !this.next.groups.has(n.id)) return n;
    }
    return null;
  }

  /** The id of the edge drawn at a place of the stage. */
  wireAt(px, py, near = 16) {
    const p = [(px - this.ox) / this.s, (py - this.oy) / this.s];
    let best = null;
    let least = near / this.s;
    for (const [id, { path }] of this.next.edges) {
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = Math.min(Math.max(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1), 0), 1);
        const d = Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
        if (d < least) [least, best] = [d, id];
      }
    }
    return best;
  }

  /** Where wires leave and enter a box. */
  ends(n) {
    const [x, y, w, h] = [n.x, n.y, n.width, n.height];
    return this.down ? { from: [x + w / 2, y + h], to: [x + w / 2, y] } : { from: [x + w, y + h / 2], to: [x, y + h / 2] };
  }

  /** A place of the stage as a place in the graph. */
  spot(px, py) { return [(px - this.ox) / this.s, (py - this.oy) / this.s]; }

  /** Shows a drag: `hold` is a box in a new place, `links` are loose wires, `mute` is an edge to leave out. */
  drag(live = {}, smoke = new Map()) {
    this.live = live;
    this.smoke = smoke;
    for (const [id, el] of this.tags) el.classList.toggle("held", live.hold?.id === id);
    this.dirty = true;
    this.kick();
  }

  /** Marks one node as selected, one as a target, and lights edges. */
  point({ node = null, target = null, edges = [] } = {}) {
    this.next.heat = new Map([[target, 0.5], [node, 1]].filter(([id]) => id));
    this.bright = new Set(edges);
    for (const [id, el] of this.tags) this.mark(el, id);
    this.dirty = true;
    this.kick();
  }

  /** Puts a node in the middle, close enough to read it. */
  center(n) {
    const { box } = this.next;
    const z = Math.min(Math.max(this.view.z, 0.9 / this.fit, 1), this.most);
    const s = this.fit * z;
    this.look(z, ((box[0] + box[2]) / 2 - n.x - n.width / 2) * s, ((box[1] + box[3]) / 2 - n.y - n.height / 2) * s);
  }

  /** Real buttons over the drawn boxes, so the graph works with a keyboard and a screen reader. */
  tag() {
    const { nodes, groups, big } = this.next;
    for (const [id, el] of this.tags) if (big || this.wasBig || !nodes.has(id)) { el.remove(); this.tags.delete(id); }
    this.wasBig = big;
    if (big) return;
    for (const n of nodes.values()) {
      let el = this.tags.get(n.id);
      if (!el) {
        const group = groups.has(n.id);
        el = document.createElement(this.onpick && !group ? "button" : "span");
        if (this.onpick && !group) { el.type = "button"; el.addEventListener("click", () => this.onpick(n.id)); }
        el.className = group ? "group" : "box";
        el.textContent = n.id;
        this.labels.append(el);
        this.tags.set(n.id, el);
      }
      // A name can turn from a box into a group.
      el.classList.toggle("group", groups.has(n.id));
      el.classList.toggle("box", !groups.has(n.id));
      this.mark(el, n.id);
    }
  }

  mark(el, id) {
    const heat = this.next.heat.get(id) ?? 0;
    el.classList.toggle("stamped", heat === 1);
    el.classList.toggle("near", heat === 0.5);
  }

  /** A + button on every edge, away from the boxes and from each other. */
  spots() {
    for (const p of this.plus ?? []) p.el.remove();
    this.plus = [];
    this.lit = null;
    if (!this.adding || !this.onadd) return;
    const boxes = [...this.next.nodes.values()];
    // Short wires first: they have the fewest places to choose from.
    const length = (e) => e.path.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - e.path[i - 1][0], p[1] - e.path[i - 1][1]) : 0), 0);
    for (const [id, e] of [...this.next.edges].sort((a, b) => length(a[1]) - length(b[1]))) {
      let best = null;
      for (let i = 3; i < e.even.length - 3; i++) {
        const [x, y] = e.even[i];
        let room = 40 - Math.abs(i - e.even.length / 2) * 0.1;
        for (const n of boxes) room = Math.min(room, Math.hypot(Math.max(n.x - x, 0, x - n.x - n.width), Math.max(n.y - y, 0, y - n.y - n.height)) * 2.2);
        for (const p of this.plus) room = Math.min(room, Math.hypot(p.x - x, p.y - y));
        if (!best || room > best.room) best = { room, x, y };
      }
      const el = document.createElement("button");
      el.type = "button";
      el.className = "add";
      el.textContent = "+";
      el.setAttribute("aria-label", `Add a step between ${id.replace(">", " and ")}`);
      el.addEventListener("click", () => this.onadd(id));
      // Show which wire the button is on.
      const light = (on) => { if (on || this.lit === id) { this.lit = on ? id : null; this.dirty = true; this.kick(); } };
      for (const [type, on] of [["pointerenter", true], ["focus", true], ["pointerleave", false], ["blur", false]]) el.addEventListener(type, () => light(on));
      this.labels.append(el);
      this.plus.push({ x: best.x, y: best.y, el });
    }
  }

  setAdding(on) { this.adding = on; this.spots(); this.dirty = true; this.kick(); }

  /** How far the view can zoom in: until boxes have their full size. */
  get most() { return Math.max(3, 1.3 / (this.fit || 1)); }

  /** Zooms by a factor, and keeps the point (x, y) of the stage where it is. */
  zoom(by, x = this.w / 2, y = this.h / 2) {
    const v = this.view;
    const z = Math.min(Math.max(v.z * by, 1), this.most);
    const f = z / v.z;
    this.look(z, (v.x - x + this.w / 2) * f + x - this.w / 2, (v.y - y + this.h / 2) * f + y - this.h / 2);
  }

  /** Moves to the nearest node when the view shows none. */
  land() {
    const { view: v, w, h } = this;
    const [x0, y0, x1, y1] = this.next.box;
    const s = this.fit * v.z;
    let best = null;
    for (const n of this.next.nodes.values()) {
      if (this.next.groups.has(n.id)) continue;
      const dx = (n.x + n.width / 2 - (x0 + x1) / 2) * s + v.x;
      const dy = (n.y + n.height / 2 - (y0 + y1) / 2) * s + v.y;
      if (Math.abs(dx) < w / 2 && Math.abs(dy) < h / 2) return;
      const far = Math.hypot(dx, dy);
      if (!best || far < best.far) best = { far, dx, dy };
    }
    if (best) this.pan(-best.dx, -best.dy);
  }

  pan(dx, dy) { this.look(this.view.z, this.view.x + dx, this.view.y + dy); }

  get pad() { return this.w < 600 ? 4 : 10; }

  /** The scale that shows the whole graph. */
  get fit() {
    const [x0, y0, x1, y1] = this.next?.box ?? [0, 0, 1, 1];
    return Math.min((this.w - 2 * this.pad) / (x1 - x0), (this.h - 2 * this.pad - 2 * this.foot) / (y1 - y0), 1.3);
  }

  /** How far the view can move to each side at a zoom. */
  reach(z = this.view.z) {
    const [x0, y0, x1, y1] = this.next.box;
    const s = this.fit * z;
    return [Math.max(0, ((x1 - x0) * s + 2 * this.pad - this.w) / 2), Math.max(0, ((y1 - y0) * s + 2 * this.pad + 2 * this.foot - this.h) / 2)];
  }

  look(z, x, y) {
    const [mx, my] = this.reach(z);
    this.view = { z, x: Math.min(Math.max(x, -mx), mx), y: Math.min(Math.max(y, -my), my) };
    this.dirty = true;
    this.onview?.(this.view);
    this.kick();
  }

  /** Names for the boxes in view, once a big graph is close enough to read them. */
  name(s, ox, oy) {
    const seen = new Set();
    if (15 * s >= 7.5) {
      for (const n of this.next.nodes.values()) {
        const [x, y] = [n.x * s + ox, n.y * s + oy];
        if (x > this.w || y > this.h || x + n.width * s < 0 || y + n.height * s < 0) continue;
        seen.add(n.id);
        let el = this.tags.get(n.id);
        if (!el) {
          el = document.createElement("span");
          el.className = this.next.groups.has(n.id) ? "group" : "box";
          el.textContent = this.next.names?.get(n.id) ?? n.id;
          this.labels.append(el);
          this.tags.set(n.id, el);
        }
        this.mark(el, n.id);
        Object.assign(el.style, { transform: `translate(${x}px, ${y}px)`, width: `${n.width * s}px`, height: `${n.height * s}px`, fontSize: `${(this.next.groups.has(n.id) ? 13 : 15) * s}px` });
      }
    }
    for (const [id, el] of this.tags) if (!seen.has(id)) { el.remove(); this.tags.delete(id); }
  }

  pick(id) {
    for (const [k, el] of this.tags) if (el.tagName === "BUTTON") el.setAttribute("aria-pressed", String(k === id));
    this.picked = id;
    this.dirty = true;
    this.kick();
  }

  kick() {
    if (!this.frame && this.visible && this.next) this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  tick(ms) {
    this.frame = 0;
    if (!this.visible) { this.last = null; return; }
    this.step = Math.min(ms - (this.last ?? ms), 50);
    if (!calm.matches) this.time += Math.min(ms - (this.last ?? ms), 50) / 1000;
    this.last = ms;
    if (this.moving) {
      this.start ??= ms;
      const t = Math.min((ms - this.start) / 850, 1);
      if (t === 1) this.moving = false;
      this.build(ease(t));
    } else if (this.dirty) this.build(1);
    this.root.classList.toggle("moving", this.moving);
    this.liquid.draw(this.time, Math.round(this.grid / this.dot), theme());
    if (this.moving || !calm.matches) this.kick();
    else this.last = null;
  }

  build(t) {
    this.dirty = false;
    const { next, from, dot } = this;
    const box = from && t < 1 ? next.box.map((v, i) => mix(from.box[i], v, t)) : next.box;
    const { pad } = this;
    const [bw, bh] = [box[2] - box[0], box[3] - box[1]];
    const v = this.view;
    const s = Math.min((this.w - 2 * pad) / bw, (this.h - 2 * pad - 2 * this.foot) / bh, 1.3) * v.z;
    const ox = (this.w - bw * s) / 2 - box[0] * s + v.x;
    const oy = (this.h - bh * s) / 2 - box[1] * s + v.y;
    Object.assign(this, { s, ox, oy });
    // Shapes outside the view are left out.
    const [vw, vh] = [this.w / dot + 30, this.h / dot + 30];
    const X = (x) => (x * s + ox) / dot;
    const Y = (y) => (y * s + oy) / dot;
    const k = s / dot;
    let c = 0;
    const put = (a, b, c1, d, r, heat, lift, kind, at, pulse) => {
      if (kind < 0.5 ? Math.max(a, c1) < -30 || Math.min(a, c1) > vw || Math.max(b, d) < -30 || Math.min(b, d) > vh
        : a + c1 < -30 || a - c1 > vw || b + d < -30 || b - d > vh) return;
      if ((c + 1) * FLOATS > this.data.length) { const more = new Float32Array(this.data.length * 2); more.set(this.data); this.data = more; }
      const o = c++ * FLOATS;
      const m = this.data;
      m[o] = a; m[o + 1] = b; m[o + 2] = c1; m[o + 3] = d; m[o + 4] = r; m[o + 5] = heat; m[o + 6] = lift; m[o + 7] = kind; m[o + 8] = at; m[o + 9] = pulse;
    };
    const near = !next.big || k > 0.4;
    // In the blood theme boxes are drops, wires are streams, and lit wires run over the boxes.
    const round = MATERIALS[theme()]?.round ?? 0.86;
    const blood = theme() === "blood" || theme() in MATERIALS;
    const drop = (cx, cy, hw, hh, heat, ring) => {
      put(cx, cy, hw, hh, Math.max(hh * round, 0.8), heat, near ? 3 : 0, 1, 0, 0);
      if (ring) put(cx, cy, hw + 7 * k, hh + 7 * k, round < 0.8 ? 5 * k : hh, 0, 0, 2, 0, 0);
    };
    const over = (heat) => (blood && heat > 0.5 ? 24 * k : 0);
    // An arrow head at the end of a wire.
    const tip = (ax, ay, x, y, heat, r0) => {
      if (blood) { put(x, y, x, y, r0 * 1.9, heat, over(heat), 0, 0, 0); return; }
      const d = Math.hypot(x - ax, y - ay) || 1;
      const [u, v] = [((x - ax) / d) * 5, ((y - ay) / d) * 5];
      const r = heat > 0.5 ? 1.3 : 0.6;
      put(x, y, x - u - v * 0.7, y - v + u * 0.7, r, heat, 0, 0, 0, 0);
      put(x, y, x - u + v * 0.7, y - v - u * 0.7, r, heat, 0, 0, 0, 0);
    };
    if (next.big) {
      // Thousands of shapes on every move: no objects, only numbers.
      const { flat } = next;
      const [r, pulse] = [Math.max(this.wire * k, 0.8), near ? Math.min(k * 1.2, 1) : 0];
      const [fx, fy] = [ox / dot, oy / dot];
      for (let i = 0; i < flat.boxes.length; i += 6) {
        const hh = flat.boxes[i + 3] * k;
        const group = flat.boxes[i + 4] === 2;
        if (blood && !group) { drop(flat.boxes[i] * k + fx, flat.boxes[i + 1] * k + fy, flat.boxes[i + 2] * k, hh, flat.boxes[i + 5], hh > 7 && flat.boxes[i + 5] === 0.5); continue; }
        put(flat.boxes[i] * k + fx, flat.boxes[i + 1] * k + fy, flat.boxes[i + 2] * k, hh, Math.min(2, hh), flat.boxes[i + 5], hh > 7 && flat.boxes[i + 5] === 0.5 ? 1 : 0, flat.boxes[i + 4], 0, 0);
      }
      for (let i = 0; i < flat.wires.length; i += 7) {
        const heat = flat.wires[i + 6];
        const w = blood ? Math.max(this.wire * k, 0.55) * (heat ? 1.6 : 1) : heat ? r : 0.5;
        const [x, y] = [flat.wires[i + 2] * k + fx, flat.wires[i + 3] * k + fy];
        put(flat.wires[i] * k + fx, flat.wires[i + 1] * k + fy, x, y, w, heat, over(heat), 0, flat.wires[i + 4] * k, blood ? (near ? 0.55 : 0) : heat ? pulse : 0);
        if (near && flat.wires[i + 5]) tip(flat.wires[i] * k + fx, flat.wires[i + 1] * k + fy, x, y, heat, w);
      }
      this.now = null;
      this.liquid.upload(this.data, c);
      this.name(s, ox, oy);
      return;
    }
    const now = { box, nodes: new Map(), edges: new Map() };

    for (const n of next.nodes.values()) {
      const held = this.live.hold?.id === n.id ? this.live.hold : null;
      const o = from && t < 1 ? from.nodes.get(n.id) : null;
      const grow = from && t < 1 && !o ? t : 1;
      const m = o ? { x: mix(o.x, n.x, t), y: mix(o.y, n.y, t), width: mix(o.width, n.width, t), height: mix(o.height, n.height, t), heat: o.heat }
        : { x: n.x, y: n.y, width: n.width, height: n.height, heat: 0 };
      if (held) {
        put(X(n.x + n.width / 2), Y(n.y + n.height / 2), (n.width / 2) * k, (n.height / 2) * k, 2, 0, 0, 2, 0, 0);
        Object.assign(m, { x: held.x, y: held.y });
      }
      m.heat = mix(m.heat, this.picked === n.id ? 1 : next.heat.get(n.id) ?? (this.hover === n.id ? 0.22 : 0), t);
      now.nodes.set(n.id, m);
      const [cx, cy, hw, hh] = [X(m.x + m.width / 2), Y(m.y + m.height / 2), (m.width / 2) * k * grow, (m.height / 2) * k * grow];
      const group = next.groups.has(n.id);
      if (group) put(cx, cy, hw, hh, Math.min(blood ? 10 * k : 3, hh), 0, 0, 2, 0, 0);
      else if (blood) drop(cx, cy, hw, hh, m.heat, this.smoke.get(n.id) || next.heat.get(n.id) === 0.5);
      else put(cx, cy, hw, hh, Math.min(2, hh), m.heat, this.smoke.get(n.id) ?? 0, 1, 0, 0);
      const el = this.tags.get(n.id);
      if (el) {
        el.style.transform = `translate(${m.x * s + ox}px, ${m.y * s + oy}px)`;
        el.style.width = `${m.width * s}px`;
        el.style.height = `${m.height * s}px`;
        el.style.fontSize = `${(group ? 13 : this.type) * s}px`;
        el.style.opacity = grow;
      }
    }

    const wire = Math.max(this.wire * k, 1.2);
    const slow = Math.exp(-(this.step ?? 0) / 55);
    for (const [id, e] of next.edges) {
      const o = from && t < 1 ? from.edges.get(id) : null;
      const [a, b] = this.live.hold ? [e.source, e.target].map((v) => now.nodes.get(v)) : [];
      const pulled = a && [e.source, e.target].includes(this.live.hold.id) ? curve(this.ends(a).from, this.ends(b).to, this.down) : null;
      if (e.off) {
        let far = 0;
        for (const d of e.off) { d[0] *= slow; d[1] *= slow; far = Math.max(far, Math.abs(d[0]), Math.abs(d[1])); }
        if (far < 0.4) e.off = null; else this.dirty = true;
      }
      const path = pulled ?? (e.off ? e.even.map((p, i) => [p[0] + e.off[i][0], p[1] + e.off[i][1]]) : o ? e.even.map((p, i) => [mix(o.even[i][0], p[0], t), mix(o.even[i][1], p[1], t)]) : e.path);
      const heat = pulled ? (this.live.mute ? 0 : 1) : id === this.lit || this.bright?.has(id) ? 1 : o ? mix(o.cut, e.cut, t) : e.cut;
      const r = blood ? wire * (from && t < 1 && !o ? t : 1) * (1 + heat * 0.25) : heat > 0.5 ? wire : 0.5;
      const pulse = blood ? 0.55 : this.drops || heat > 0.5 ? Math.min(k * 1.2, 1) * (from && t < 1 && !o ? t : 1) : 0;
      now.edges.set(id, { even: pulled ?? (o || e.off ? path : e.even), cut: heat });
      if (id === this.live.mute) continue;
      let at = 0;
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        put(X(a[0]), Y(a[1]), X(b[0]), Y(b[1]), r, heat, over(heat), 0, at, pulse);
        at += Math.hypot(b[0] - a[0], b[1] - a[1]) * k;
      }
      const [[ax, ay], [x, y]] = path.slice(-2);
      tip(X(ax), Y(ay), X(x), Y(y), heat, r);
    }
    this.now = now;
    for (const [p, q] of this.live.links ?? []) {
      const path = curve(p, q, this.down);
      let at = 0;
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        put(X(a[0]), Y(a[1]), X(b[0]), Y(b[1]), wire, 1, over(1), 0, at, blood ? 0.55 : 1);
        at += Math.hypot(b[0] - a[0], b[1] - a[1]) * k;
      }
      const [[ax, ay], [x, y]] = path.slice(-2);
      tip(X(ax), Y(ay), X(x), Y(y), 1, wire);
    }
    for (const p of this.plus ?? []) p.el.style.transform = `translate(${p.x * s + ox}px, ${p.y * s + oy}px)`;
    this.liquid.upload(this.data, c);
    this.onbuild?.();
  }
}
