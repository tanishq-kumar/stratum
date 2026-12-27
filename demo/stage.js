import { byId, edgePath, parents } from "./geometry.js";
import { FLOATS, Liquid } from "./liquid.js";

const STEPS = 36;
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
  constructor(root, { onpick, wire = 3, pool = 1 } = {}) {
    this.root = root;
    this.labels = root.querySelector(".labels");
    this.onpick = onpick;
    this.wire = wire;
    this.pool = pool;
    this.paused = calm.matches;
    this.time = 4;
    this.now = null;
    this.data = new Float32Array(FLOATS * 1024);
    this.tags = new Map();
    this.liquid = new Liquid(root.querySelector("canvas"));
    this.liquid.onrestore = () => { this.measure(); this.kick(); };
    new ResizeObserver(() => { this.measure(); this.kick(); }).observe(root);
    new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.kick(); }, { rootMargin: "100px" }).observe(root);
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

  /** Shows a layout. `hot` nodes and edges are drawn in bone, `fresh` nodes get a ring. */
  show(result, { hot = new Set(), fresh = new Set(), cut = new Set(), animate = true } = {}) {
    const nodes = byId(result);
    const big = result.nodes.length > 400;
    const groups = parents(result);
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    const grow = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const n of result.nodes) { grow(n.x, n.y); grow(n.x + n.width, n.y + n.height); }
    const edges = new Map();
    for (const e of result.edges) {
      const path = edgePath(e, nodes);
      for (const p of path) grow(...p);
      edges.set(e.id, { path: big ? path : round(path, 9), even: big ? null : even(path), cut: cut.has(e.id) ? 1 : 0 });
    }
    const next = { nodes, edges, groups, hot, fresh, big, box: [x0, y0, x1, y1] };
    const still = !animate || calm.matches || big || !this.next || this.next.big;
    this.from = still ? null : this.now;
    this.next = next;
    this.start = null;
    this.moving = !still;
    this.dirty = true;
    this.tag();
    this.kick();
  }

  /** Real buttons over the drawn boxes, so the graph works with a keyboard and a screen reader. */
  tag() {
    const { nodes, groups, big } = this.next;
    for (const [id, el] of this.tags) if (big || !nodes.has(id)) { el.remove(); this.tags.delete(id); }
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
      el.classList.toggle("hot", this.next.hot.has(n.id));
    }
  }

  pick(id) {
    for (const [k, el] of this.tags) if (el.tagName === "BUTTON") el.setAttribute("aria-pressed", String(k === id));
    this.picked = id;
    this.dirty = true;
    this.kick();
  }

  pause(on) { this.paused = on; this.kick(); }

  kick() {
    if (!this.frame && this.visible && this.next) this.frame = requestAnimationFrame((t) => this.tick(t));
  }

  tick(ms) {
    this.frame = 0;
    if (!this.visible) { this.last = null; return; }
    if (!this.paused) this.time += Math.min(ms - (this.last ?? ms), 50) / 1000;
    this.last = ms;
    if (this.moving) {
      this.start ??= ms;
      const t = Math.min((ms - this.start) / 850, 1);
      if (t === 1) this.moving = false;
      this.build(ease(t));
    } else if (this.dirty) this.build(1);
    this.liquid.draw(this.time, this.pool);
    if (this.moving || !this.paused) this.kick();
    else this.last = null;
  }

  build(t) {
    this.dirty = false;
    const { next, from, dot } = this;
    const box = from && t < 1 ? next.box.map((v, i) => mix(from.box[i], v, t)) : next.box;
    const pad = this.w < 600 ? 14 : 36;
    const [bw, bh] = [box[2] - box[0], box[3] - box[1]];
    const s = Math.min((this.w - 2 * pad) / bw, (this.h - 2 * pad) / bh, 1.3);
    const ox = (this.w - bw * s) / 2 - box[0] * s;
    const oy = (this.h - bh * s) / 2 - box[1] * s;
    const X = (x) => (x * s + ox) / dot;
    const Y = (y) => (y * s + oy) / dot;
    const k = s / dot;
    let c = 0;
    const put = (...v) => {
      if ((c + 1) * FLOATS > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; }
      this.data.set(v, c++ * FLOATS);
    };
    const now = { box, nodes: new Map(), edges: new Map() };

    for (const n of next.nodes.values()) {
      const o = from && t < 1 ? from.nodes.get(n.id) : null;
      const grow = from && t < 1 && !o ? t : 1;
      const m = o ? { x: mix(o.x, n.x, t), y: mix(o.y, n.y, t), width: mix(o.width, n.width, t), height: mix(o.height, n.height, t), heat: o.heat }
        : { x: n.x, y: n.y, width: n.width, height: n.height, heat: 0 };
      m.heat = mix(m.heat, next.hot.has(n.id) || this.picked === n.id ? 1 : 0, t);
      now.nodes.set(n.id, m);
      const [cx, cy, hw, hh] = [X(m.x + m.width / 2), Y(m.y + m.height / 2), (m.width / 2) * k * grow, (m.height / 2) * k * grow];
      const group = next.groups.has(n.id);
      if (group) put(cx, cy, hw, hh, Math.min(10 * k, hh), 0, 0, 2, 0, 0);
      else {
        put(cx, cy, hw, hh, Math.max(hh * 0.86, 0.8), next.big ? 0 : m.heat, next.big ? 0 : 3, 1, 0, 0);
        if (next.fresh.has(n.id)) put(cx, cy, hw + 7 * k, hh + 7 * k, hh, 0, 0, 2, 0, 0);
      }
      const el = this.tags.get(n.id);
      if (el) {
        el.style.transform = `translate(${m.x * s + ox}px, ${m.y * s + oy}px)`;
        el.style.width = `${m.width * s}px`;
        el.style.height = `${m.height * s}px`;
        el.style.fontSize = `${(group ? 13 : 15) * s}px`;
        el.style.opacity = grow;
      }
    }

    const wire = next.big ? 0.55 : Math.max(this.wire * k, 1.2);
    for (const [id, e] of next.edges) {
      const o = from && t < 1 && !next.big ? from.edges.get(id) : null;
      const path = o ? e.even.map((p, i) => [mix(o.even[i][0], p[0], t), mix(o.even[i][1], p[1], t)]) : e.path;
      const heat = o ? mix(o.cut, e.cut, t) : e.cut;
      const r = wire * (from && t < 1 && !o ? t : 1) * (1 + heat * 0.25);
      now.edges.set(id, { even: o ? path : e.even, cut: heat });
      let at = 0;
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1], path[i]];
        put(X(a[0]), Y(a[1]), X(b[0]), Y(b[1]), r, heat, heat > 0.5 ? 24 * k : 0, 0, at, next.big ? 0 : 0.55);
        at += Math.hypot(b[0] - a[0], b[1] - a[1]) * k;
      }
      if (!next.big) {
        const [x, y] = path.at(-1);
        put(X(x), Y(y), X(x), Y(y), r * 1.9, heat, heat > 0.5 ? 24 * k : 0, 0, 0, 0);
      }
    }
    this.now = now;
    this.liquid.upload(this.data, c);
  }
}
