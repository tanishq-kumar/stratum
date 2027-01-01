/** A graph that lives in the memory of the engine, so that nothing has to be copied in or out. */

import { BOUNDS_BYTES, OPTIONS_BYTES, checkedAlloc, getWasmRuntime, maxBends, runFlat } from "./wasm.mjs";

/**
 * Memory for a graph with this many nodes and edges. Write the graph into its arrays, call `layout()`, and read
 * the result from its other arrays. Call `free()` when you no longer need it.
 *
 * Take the arrays from the graph each time you use them: `graph.x[0]`. An array that you keep in a variable is
 * empty after the memory of the engine grew, which any call of the package can do. The graph always gives you the
 * current one. The result stays until the next `layout()` or `free()` of the same graph.
 *
 * `labels`, `ports`, `constraints` and `previous` add the arrays for these.
 */
export function createGraph(nodeCount, edgeCount, extras = {}) {
  return new Graph(nodeCount, edgeCount, extras);
}

const checkCount = (count, name) => {
  if (!Number.isInteger(count) || count < 0) throw new Error(`${name} must be a whole number from 0 on: ${count}`);
};

class Graph {
  #exports;
  #at = { pBx: 0, pBy: 0 };
  #block = [0, 0];
  #bendCap = 0;
  #has;
  // The type, address and length of each array, and the arrays themselves for the current memory.
  #fields = {};
  #views = {};
  #buffer = null;

  constructor(n, m, { labels = false, ports = false, constraints = false, previous = false }) {
    checkCount(n, "nodeCount");
    checkCount(m, "edgeCount");
    this.nodeCount = n;
    this.edgeCount = m;
    /** The size of the drawing, and how many bends all edges have together. */
    this.width = 0;
    this.height = 0;
    this.totalBends = 0;
    this.#has = { labels, ports, constraints, previous };
    this.#exports = getWasmRuntime().exports;

    // One block for everything but the bends. The arrays with the largest numbers come first, so that all of them
    // start where their type needs it.
    const [l, p] = [labels ? m : 0, ports ? 2 * m : 0];
    const layout = [
      ["widths", "pW", Float64Array, n],
      ["heights", "pH", Float64Array, n],
      ["x", "pOx", Float64Array, n],
      ["y", "pOy", Float64Array, n],
      ["previousMiddles", "pPrev", Float64Array, previous ? n : 0],
      ["labelWidths", "pLw", Float64Array, l],
      ["labelHeights", "pLh", Float64Array, l],
      ["labelLo", "pLo", Float64Array, l],
      ["labelHi", "pHi", Float64Array, l],
      ["portOffsets", "pPo", Float64Array, p],
      ["from", "pSrc", Uint32Array, m],
      ["to", "pTgt", Uint32Array, m],
      ["bendStart", "pBs", Uint32Array, m],
      ["bendLen", "pBl", Uint32Array, m],
      ["portSides", "pPs", Uint8Array, p],
      ["constraints", "pC", Uint8Array, constraints ? n : 0],
    ];
    const start = OPTIONS_BYTES + BOUNDS_BYTES;
    const bytes = layout.reduce((sum, [, , type, count]) => sum + count * type.BYTES_PER_ELEMENT, start);
    const ptr = checkedAlloc(this.#exports, bytes, 8);
    this.#block = [ptr, bytes];
    new Uint8Array(this.#exports.memory.buffer, ptr, bytes).fill(0);
    this.#at.pOpts = ptr;
    this.#at.pBounds = ptr + OPTIONS_BYTES;
    let next = ptr + start;
    for (const [name, key, type, count] of layout) {
      this.#at[key] = next;
      this.#fields[name] = [type, next, count];
      next += count * type.BYTES_PER_ELEMENT;
    }
    // Every node is new until you say where it was.
    this.previousMiddles?.fill(NaN);
  }

  #array(name) {
    if (this.#block[0] === 0) throw new Error("this graph was freed");
    const { buffer } = this.#exports.memory;
    if (buffer !== this.#buffer) {
      this.#buffer = buffer;
      this.#views = {};
    }
    return (this.#views[name] ??= new this.#fields[name][0](buffer, this.#fields[name][1], this.#fields[name][2]));
  }

  /** The size of each node. */
  get widths() { return this.#array("widths"); }
  get heights() { return this.#array("heights"); }
  /** Edge e goes from node `from[e]` to node `to[e]`. */
  get from() { return this.#array("from"); }
  get to() { return this.#array("to"); }
  /** As the options of `layoutBuffers`, or null without the extra. */
  get constraints() { return this.#has.constraints ? this.#array("constraints") : null; }
  get previousMiddles() { return this.#has.previous ? this.#array("previousMiddles") : null; }
  get labelWidths() { return this.#has.labels ? this.#array("labelWidths") : null; }
  get labelHeights() { return this.#has.labels ? this.#array("labelHeights") : null; }
  get portSides() { return this.#has.ports ? this.#array("portSides") : null; }
  get portOffsets() { return this.#has.ports ? this.#array("portOffsets") : null; }

  /** The result: the top left corner of each node, and for each edge where its bends start and how many it has. */
  get x() { return this.#array("x"); }
  get y() { return this.#array("y"); }
  get bendStart() { return this.#array("bendStart"); }
  get bendLen() { return this.#array("bendLen"); }
  get bendX() { return this.#bends("pBx"); }
  get bendY() { return this.#bends("pBy"); }
  /** The gap between two layers that has the label of each edge, or null without labels. */
  get labelLo() { return this.#has.labels ? this.#array("labelLo") : null; }
  get labelHi() { return this.#has.labels ? this.#array("labelHi") : null; }

  #bends(key) {
    this.#fields[key] = [Float64Array, this.#at[key], this.totalBends];
    return this.#array(key);
  }

  /** Lays out the graph with the options of `layout`, and returns it. */
  layout(options = {}) {
    const [n, m] = [this.nodeCount, this.edgeCount];
    // Also throws if the graph was freed.
    const [from, to] = [this.from, this.to];
    for (let e = 0; e < m; e++) {
      if (from[e] >= n || to[e] >= n) throw new Error(`edge ${e} goes to a node that does not exist`);
    }
    // All other arrays stay the same ones.
    delete this.#views.pBx;
    delete this.#views.pBy;
    [this.width, this.height, this.totalBends] = [0, 0, 0];
    if (n === 0) return this;
    const needed = maxBends(this.#exports, this.#at, n, m, this.#has.ports);
    if (needed > this.#bendCap) {
      this.#freeBends();
      this.#at.pBx = checkedAlloc(this.#exports, 16 * needed, 8);
      this.#at.pBy = this.#at.pBx + 8 * needed;
      this.#bendCap = needed;
    }
    return Object.assign(this, runFlat(this.#exports, this.#at, n, m, this.#bendCap, this.#has, options));
  }

  #freeBends() {
    if (this.#bendCap > 0) this.#exports.blood_free(this.#at.pBx, 16 * this.#bendCap);
    this.#bendCap = 0;
  }

  /** Gives the memory back. Arrays that you still have must not be used after this. */
  free() {
    if (this.#block[0] === 0) return;
    this.#freeBends();
    this.#exports.blood_free(...this.#block);
    this.#block = [0, 0];
  }

  /** So that `using graph = createGraph(...)` frees it at the end of the block. */
  [Symbol.dispose ?? Symbol.for("Symbol.dispose")]() {
    this.free();
  }
}
