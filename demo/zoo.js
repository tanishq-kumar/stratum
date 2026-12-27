/** Graphs of well-known models, one box for each main operation, from their published designs. */
class Graph {
  constructor() { this.nodes = []; this.edges = []; this.names = new Map(); this.group = null; }

  /** Adds a box that reads from the given boxes, and returns its id. */
  op(name, ...from) {
    const id = String(this.names.size + 1);
    this.names.set(id, name);
    this.nodes.push({ id, width: Math.max(56, name.length * 8 + 24), height: 32, ...(this.group ? { parentId: this.group } : {}) });
    for (const f of new Set(from)) this.edges.push({ id: `${f}>${id}`, source: f, target: id });
    return id;
  }

  /** Adds boxes in a row. */
  row(from, ...names) { return names.reduce((at, name) => this.op(name, at), from); }

  /** Everything added by `build` goes in a group. */
  block(name, build) {
    const id = `group ${name}`;
    this.names.set(id, name);
    this.nodes.push({ id });
    this.group = id;
    const out = build();
    this.group = null;
    return out;
  }
}

function attention(g, q, k, v, { rope = false } = {}) {
  let [query, key] = [g.op("query", q), g.op("key", k)];
  const value = g.op("value", v);
  if (rope) [query, key] = [g.op("rotary", query), g.op("rotary", key)];
  const weights = g.row(g.op("matmul", query, key), "scale", "softmax");
  return g.op("output", g.op("matmul", weights, value));
}

function gpt2() {
  const g = new Graph();
  let x = g.op("add", g.op("token embed", g.op("tokens")), g.op("position embed"));
  for (let i = 1; i <= 12; i++) {
    x = g.block(`block ${i}`, () => {
      const n = g.op("layer norm", x);
      const a = g.op("add", x, attention(g, n, n, n));
      return g.op("add", a, g.row(a, "layer norm", "linear", "gelu", "linear"));
    });
  }
  g.row(x, "layer norm", "lm head", "logits");
  return g;
}

function llama(feed) {
  const g = new Graph();
  let x = g.op("token embed", g.op("tokens"));
  for (let i = 1; i <= 32; i++) {
    x = g.block(`block ${i}`, () => {
      const n = g.op("rms norm", x);
      const a = g.op("add", x, attention(g, n, n, n, { rope: true }));
      return g.op("add", a, feed(g, g.op("rms norm", a)));
    });
  }
  g.row(x, "rms norm", "lm head", "logits");
  return g;
}
const swiglu = (g, x) => g.op("down", g.op("multiply", g.op("silu", g.op("gate", x)), g.op("up", x)));
const experts = (g, x) => {
  const router = g.op("top 2", g.op("router", x));
  return g.op("weighted sum", router, ...Array.from({ length: 8 }, (_, i) => g.op(`expert ${i + 1}`, x, router)));
};

function transformer() {
  const g = new Graph();
  const embed = (name) => g.op("add", g.op("embed", g.op(name)), g.op("position"));
  const norm = (x, y) => g.op("layer norm", g.op("add", x, y));
  const feed = (x) => norm(x, g.row(x, "linear", "relu", "linear"));
  let x = embed("source");
  for (let i = 1; i <= 6; i++) x = g.block(`encoder ${i}`, () => feed(norm(x, attention(g, x, x, x))));
  let y = embed("target");
  for (let i = 1; i <= 6; i++) {
    y = g.block(`decoder ${i}`, () => {
      const a = norm(y, attention(g, y, y, y));
      return feed(norm(a, attention(g, a, x, x)));
    });
  }
  g.row(y, "linear", "softmax");
  return g;
}

function resnet50() {
  const g = new Graph();
  let x = g.row(g.op("image"), "conv 7x7", "batch norm", "relu", "max pool");
  [3, 4, 6, 3].forEach((blocks, stage) => {
    for (let i = 1; i <= blocks; i++) {
      x = g.block(`stage ${stage + 1}, block ${i}`, () => {
        const main = g.row(x, "conv 1x1", "batch norm", "relu", "conv 3x3", "batch norm", "relu", "conv 1x1", "batch norm");
        return g.op("relu", g.op("add", main, i === 1 ? g.row(x, "conv 1x1", "batch norm") : x));
      });
    }
  });
  g.row(x, "average pool", "linear", "softmax");
  return g;
}

function unet() {
  const g = new Graph();
  const twice = (x) => g.row(x, "conv 3x3", "relu", "conv 3x3", "relu");
  let x = g.op("image");
  const skips = [];
  for (let i = 1; i <= 4; i++) {
    const out = g.block(`down ${i}`, () => twice(x));
    skips.push(g.op("crop", out));
    x = g.op("max pool", out);
  }
  x = g.block("bottom", () => twice(x));
  for (let i = 1; i <= 4; i++) x = g.block(`up ${i}`, () => twice(g.op("concat", skips.pop(), g.op("up conv", x))));
  g.row(x, "conv 1x1", "segments");
  return g;
}

export const MODELS = [
  { id: "gpt-2", name: "GPT-2 small", about: "12 blocks, each with attention and a feed-forward part.", build: gpt2 },
  { id: "llama-3-8b", name: "Llama 3 8B", about: "32 blocks. queries and keys get rotary positions, and the feed-forward part has a gate.", build: () => llama(swiglu) },
  { id: "mixtral-8x7b", name: "Mixtral 8x7B", about: "32 blocks. a router picks 2 of 8 experts for every token.", build: () => llama(experts) },
  { id: "transformer", name: "Transformer (2017)", about: "6 encoders and 6 decoders. the last encoder feeds every decoder.", build: transformer },
  { id: "resnet-50", name: "ResNet-50", about: "16 blocks in 4 stages. every block has a shortcut around it.", build: resnet50 },
  { id: "u-net", name: "U-Net", about: "each step down sends a copy across to the matching step up.", build: unet },
];
export const BENCHMARKS = [
  { id: "gpt2-10", name: "gpt2-10", size: 2047 },
  { id: "large-dataflow", name: "large-dataflow", size: 11695 },
  { id: "transformer-x64", name: "transformer-x64", size: 31590 },
];

/** Reads a benchmark graph (see graphs/README.md). */
export async function benchmark(id) {
  const answer = await fetch(new URL(`graphs/${id}.bin`, import.meta.url));
  if (!answer.ok) throw new Error(`Could not load ${id}.`);
  const data = new DataView(await answer.arrayBuffer());
  const nodes = Array.from({ length: data.getUint16(0, true) }, (_, i) => ({ id: String(i), width: 100, height: 40 }));
  const edges = [];
  for (let at = 2; at < data.byteLength; at += 4) {
    edges.push({ id: `e${edges.length}`, source: String(data.getUint16(at, true)), target: String(data.getUint16(at + 2, true)) });
  }
  return { nodes, edges, names: null };
}
