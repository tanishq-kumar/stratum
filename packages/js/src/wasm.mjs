/**
 * Zero-dependency WebAssembly loader & persistent linear-memory arena for Stratum (Blood wasm32).
 * Works identically in browsers (WebAssembly.instantiateStreaming), Node.js, Bun, Deno, and Web Workers.
 */

const DIRECTION_MAP = {
  RIGHT: 0,
  LEFT: 1,
  DOWN: 2,
  UP: 3,
};

const LAYERING_MAP = {
  LONGEST_PATH: 0,
  NETWORK_SIMPLEX: 1,
  NS: 1,
};

const PLACEMENT_MAP = {
  SIMPLE: 0,
  BRANDES_KOEPF: 1,
  "BRANDES-KOEPF": 1,
  BK: 1,
};

const ROUTING_MAP = {
  ORTHOGONAL: 0,
  POLYLINE: 1,
  SPLINES: 2,
};

const CONSTRAINT_MAP = {
  NONE: 0,
  FIRST: 1,
  LAST: 2,
};

export function parseDirection(v = "RIGHT") {
  if (typeof v === "number") return v | 0;
  const k = String(v).trim().toUpperCase();
  if (!(k in DIRECTION_MAP)) throw new Error(`unknown direction: ${v}`);
  return DIRECTION_MAP[k];
}

export function parseLayering(v = "LONGEST_PATH") {
  if (typeof v === "number") return v | 0;
  const k = String(v).trim().toUpperCase();
  if (!(k in LAYERING_MAP)) throw new Error(`unknown layering: ${v}`);
  return LAYERING_MAP[k];
}

export function parsePlacement(v = "SIMPLE") {
  if (typeof v === "number") return v | 0;
  const k = String(v).trim().toUpperCase();
  if (!(k in PLACEMENT_MAP)) throw new Error(`unknown nodePlacement: ${v}`);
  return PLACEMENT_MAP[k];
}

export function parseRouting(v = "ORTHOGONAL") {
  if (typeof v === "number") return v | 0;
  const k = String(v).trim().toUpperCase();
  if (!(k in ROUTING_MAP)) throw new Error(`unknown edgeRouting: ${v}`);
  return ROUTING_MAP[k];
}

export function parseConstraint(v) {
  if (v == null) return 0;
  if (typeof v === "number") return v | 0;
  const k = String(v).trim().toUpperCase();
  if (!(k in CONSTRAINT_MAP)) throw new Error(`unknown layerConstraint: ${v}`);
  return CONSTRAINT_MAP[k];
}

// Sizes of the core's `StratumOptions` and `StratumBounds` C structs.
const OPTIONS_BYTES = 56;
const BOUNDS_BYTES = 32;

function checkedAlloc(exports, bytes, align) {
  if (bytes <= 0) return 0;
  const ptr = exports.blood_alloc(bytes, align);
  if (ptr === 0) {
    throw new RangeError(`Stratum WASM out of memory allocating ${bytes} bytes`);
  }
  return ptr;
}

/**
 * Reusable WASM linear-memory scratch arena.
 * Eliminates per-frame blood_alloc/blood_free churn in interactive 60fps React Flow / canvas apps.
 */
class WasmArena {
  constructor(exports) {
    this.exports = exports;
    this.nCap = 0;
    this.mCap = 0;
    this.bCap = 0;

    this.pW = 0;
    this.pH = 0;
    this.pC = 0;
    this.pOx = 0;
    this.pOy = 0;
    this.pPrev = 0;

    this.pSrc = 0;
    this.pTgt = 0;
    this.pBs = 0;
    this.pBl = 0;

    this.pBx = 0;
    this.pBy = 0;

    // Only used with edge labels or ports.
    this.lCap = 0;
    this.pLw = 0;
    this.pLh = 0;
    this.pLo = 0;
    this.pHi = 0;
    this.pPs = 0;
    this.pPo = 0;

    // One block for everything that routing reads and writes.
    this.rCap = 0;
    this.pRoute = 0;

    // `stratum_layout_ex` takes and returns C structs.
    this.pOpts = checkedAlloc(exports, OPTIONS_BYTES, 8);
    this.pBounds = checkedAlloc(exports, BOUNDS_BYTES, 8);
  }

  ensureRoute(bytes) {
    if (bytes <= this.rCap) return;
    if (this.rCap > 0) this.exports.blood_free(this.pRoute, this.rCap);
    this.rCap = 0;
    this.pRoute = checkedAlloc(this.exports, bytes, 8);
    this.rCap = bytes;
  }

  ensureEdgeExtras(m) {
    if (m <= this.lCap) return;
    const { blood_free } = this.exports;
    if (this.lCap > 0) {
      blood_free(this.pLw, this.lCap * 8);
      blood_free(this.pLh, this.lCap * 8);
      blood_free(this.pLo, this.lCap * 8);
      blood_free(this.pHi, this.lCap * 8);
      blood_free(this.pPs, this.lCap * 2);
      blood_free(this.pPo, this.lCap * 16);
    }
    const cap = Math.max(m, 64);
    this.pLw = checkedAlloc(this.exports, cap * 8, 8);
    this.pLh = checkedAlloc(this.exports, cap * 8, 8);
    this.pLo = checkedAlloc(this.exports, cap * 8, 8);
    this.pHi = checkedAlloc(this.exports, cap * 8, 8);
    this.pPs = checkedAlloc(this.exports, cap * 2, 1);
    this.pPo = checkedAlloc(this.exports, cap * 16, 8);
    this.lCap = cap;
  }

  ensureNodes(n) {
    if (n <= this.nCap) return;
    const { blood_free } = this.exports;
    if (this.nCap > 0) {
      blood_free(this.pW, this.nCap * 8);
      blood_free(this.pH, this.nCap * 8);
      blood_free(this.pC, this.nCap);
      blood_free(this.pOx, this.nCap * 8);
      blood_free(this.pOy, this.nCap * 8);
      blood_free(this.pPrev, this.nCap * 8);
    }
    const cap = Math.max(n, 64);
    this.pW = checkedAlloc(this.exports, cap * 8, 8);
    this.pH = checkedAlloc(this.exports, cap * 8, 8);
    this.pC = checkedAlloc(this.exports, cap, 1);
    this.pOx = checkedAlloc(this.exports, cap * 8, 8);
    this.pOy = checkedAlloc(this.exports, cap * 8, 8);
    this.pPrev = checkedAlloc(this.exports, cap * 8, 8);
    this.nCap = cap;
  }

  ensureEdges(m) {
    if (m <= this.mCap) return;
    const { blood_free } = this.exports;
    if (this.mCap > 0) {
      blood_free(this.pSrc, this.mCap * 4);
      blood_free(this.pTgt, this.mCap * 4);
      blood_free(this.pBs, this.mCap * 4);
      blood_free(this.pBl, this.mCap * 4);
    }
    const cap = Math.max(m, 64);
    this.pSrc = checkedAlloc(this.exports, cap * 4, 4);
    this.pTgt = checkedAlloc(this.exports, cap * 4, 4);
    this.pBs = checkedAlloc(this.exports, cap * 4, 4);
    this.pBl = checkedAlloc(this.exports, cap * 4, 4);
    this.mCap = cap;
  }

  ensureBends(b) {
    if (b <= this.bCap) return;
    const { blood_free } = this.exports;
    if (this.bCap > 0) {
      blood_free(this.pBx, this.bCap * 8);
      blood_free(this.pBy, this.bCap * 8);
    }
    const cap = Math.max(b, 128);
    this.pBx = checkedAlloc(this.exports, cap * 8, 8);
    this.pBy = checkedAlloc(this.exports, cap * 8, 8);
    this.bCap = cap;
  }
}

let _instance = null;
let _arena = null;
let _variant = null;

// Bundlers only find files that are written out like this.
const builtInWasm = (variant) =>
  variant === "fast"
    ? new URL("../wasm/stratum.fast.wasm", import.meta.url)
    : new URL("../wasm/stratum.wasm", import.meta.url);

/**
 * Initialize the Stratum Blood WebAssembly engine.
 * Idempotent when called repeatedly with the same variant and no custom source.
 *
 * @param {string | URL | ArrayBuffer | Uint8Array | Response | WebAssembly.Module | { variant?: "size" | "fast", source?: any }} [input]
 */
export async function initStratum(input) {
  let variant = "size";
  let source = input;
  if (input && typeof input === "object" && !(input instanceof URL) && !(input instanceof ArrayBuffer) && !ArrayBuffer.isView(input) && !(input instanceof WebAssembly.Module) && typeof input.arrayBuffer !== "function") {
    variant = input.variant === "fast" ? "fast" : "size";
    source = input.source;
  }

  if (_instance && _arena && source === undefined && _variant === variant) {
    return _instance.exports.stratum_version();
  }

  let wasmMod;
  if (source instanceof WebAssembly.Module) {
    wasmMod = source;
  } else if (source instanceof ArrayBuffer || ArrayBuffer.isView(source)) {
    wasmMod = await WebAssembly.compile(source);
  } else if (source && typeof source.arrayBuffer === "function") {
    wasmMod = await WebAssembly.compile(await source.arrayBuffer());
  } else {
    const wasmUrl = source ? new URL(source, import.meta.url) : builtInWasm(variant);
    if (wasmUrl.protocol === "file:") {
      const { readFile } = await import("node:fs/promises");
      const bytes = await readFile(wasmUrl);
      wasmMod = await WebAssembly.compile(bytes);
    } else if (typeof fetch === "function") {
      const resp = await fetch(wasmUrl);
      if (!resp.ok) throw new Error(`failed to fetch stratum wasm: ${resp.status} ${resp.statusText}`);
      wasmMod = await WebAssembly.compile(await resp.arrayBuffer());
    } else {
      throw new Error("cannot load stratum.wasm in this environment without passing bytes or a fetchable URL");
    }
  }

  _instance = await WebAssembly.instantiate(wasmMod, {});
  _arena = new WasmArena(_instance.exports);
  _variant = source === undefined ? variant : null;
  return _instance.exports.stratum_version();
}

export function getWasmRuntime() {
  if (!_instance || !_arena) {
    throw new Error("Stratum WASM is not initialized. Call `await initStratum()` first.");
  }
  return { exports: _instance.exports, arena: _arena };
}

export function stratumVersion() {
  return getWasmRuntime().exports.stratum_version();
}

/**
 * Zero-copy-style TypedArray layout kernel backed by persistent WASM linear memory.
 */
export function layoutBuffers(widths, heights, edgeSrc, edgeTgt, options = {}) {
  const n = widths.length;
  const m = edgeSrc.length;
  if (heights.length !== n) throw new Error(`widths (${n}) and heights (${heights.length}) mismatch`);
  if (edgeTgt.length !== m) throw new Error(`edgeSrc (${m}) and edgeTgt (${edgeTgt.length}) mismatch`);

  if (n === 0) {
    return {
      x: new Float64Array(0),
      y: new Float64Array(0),
      bendStart: new Uint32Array(0),
      bendLen: new Uint32Array(0),
      bendX: new Float64Array(0),
      bendY: new Float64Array(0),
      width: 0,
      height: 0,
      totalBends: 0,
    };
  }

  const { exports, arena } = getWasmRuntime();
  const dir = parseDirection(options.direction ?? "RIGHT");
  const layering = parseLayering(options.layering ?? "LONGEST_PATH");
  const placement = parsePlacement(options.nodePlacement ?? options.node_placement ?? "SIMPLE");
  const sweeps = (options.thoroughness ?? options.crossingSweeps ?? 7) | 0;
  const snn = Number(options.spacingNodeNode ?? options.spacing_node_node ?? 20.0);
  const sbl = Number(
    options.spacingBetweenLayers ??
      options.spacingNodeBetweenLayers ??
      options.spacing_node_between_layers ??
      20.0,
  );
  const padding = Number(options.padding ?? 12.0);
  const routing = parseRouting(options.edgeRouting ?? options.edge_routing ?? "ORTHOGONAL");
  const seed = (options.randomSeed ?? options.random_seed ?? 1) >>> 0;

  const constraints = options.constraints ?? null;
  const hasConstraints = constraints != null && constraints.length === n;

  const labelWidths = options.labelWidths ?? null;
  const labelHeights = options.labelHeights ?? null;
  const hasLabels = labelWidths != null || labelHeights != null;
  if (hasLabels && (labelWidths?.length !== m || labelHeights?.length !== m)) {
    throw new Error(`labelWidths and labelHeights must both have one entry per edge (${m})`);
  }
  const portSides = options.portSides ?? null;
  const portOffsets = options.portOffsets ?? null;
  const hasPorts = portSides != null || portOffsets != null;
  if (hasPorts && (portSides?.length !== 2 * m || portOffsets?.length !== 2 * m)) {
    throw new Error(`portSides and portOffsets must both have two entries per edge (${2 * m})`);
  }
  const previous = options.previousMiddles ?? null;
  if (previous && previous.length !== n) {
    throw new Error(`previousMiddles must have one entry per node (${n})`);
  }
  const labelCount = hasLabels ? m : 0;
  const portCount = hasPorts ? 2 * m : 0;

  arena.ensureNodes(n);
  arena.ensureEdges(m);
  if (labelCount + portCount > 0) arena.ensureEdgeExtras(m);
  if (m > 0) {
    new Uint32Array(exports.memory.buffer, arena.pSrc, m).set(edgeSrc);
    new Uint32Array(exports.memory.buffer, arena.pTgt, m).set(edgeTgt);
  }
  // The core knows the most bends this graph can need, so one layout pass is always enough.
  // Ports can add 4 bends to each edge.
  const bendCap = Number(exports.stratum_max_bends(n, arena.pSrc, m, arena.pTgt, m)) + 2 * portCount;
  arena.ensureBends(Math.max(bendCap, 1));

  // Allocating may grow WASM memory, so take the buffer only now.
  const buf = exports.memory.buffer;
  new Float64Array(buf, arena.pW, n).set(widths);
  new Float64Array(buf, arena.pH, n).set(heights);
  if (hasConstraints) {
    new Uint8Array(buf, arena.pC, n).set(constraints);
  }

  if (labelCount > 0) {
    new Float64Array(buf, arena.pLw, m).set(labelWidths);
    new Float64Array(buf, arena.pLh, m).set(labelHeights);
  }
  if (previous) new Float64Array(buf, arena.pPrev, n).set(previous);
  if (portCount > 0) {
    new Uint8Array(buf, arena.pPs, portCount).set(portSides);
    new Float64Array(buf, arena.pPo, portCount).set(portOffsets);
  }
  const view = new DataView(buf);
  view.setUint32(arena.pOpts, dir, true);
  view.setUint32(arena.pOpts + 4, layering, true);
  view.setUint32(arena.pOpts + 8, placement, true);
  view.setUint32(arena.pOpts + 12, sweeps, true);
  view.setFloat64(arena.pOpts + 16, snn, true);
  view.setFloat64(arena.pOpts + 24, sbl, true);
  view.setFloat64(arena.pOpts + 32, padding, true);
  view.setUint32(arena.pOpts + 40, routing, true);
  view.setBigUint64(arena.pOpts + 48, BigInt(seed), true);
  exports.stratum_layout_ex(
    arena.pBounds, // the returned struct
    arena.pW,
    n,
    arena.pH,
    n,
    arena.pSrc,
    m,
    arena.pTgt,
    m,
    hasConstraints ? arena.pC : 0,
    hasConstraints ? n : 0,
    arena.pLw,
    labelCount,
    arena.pLh,
    labelCount,
    arena.pPs,
    portCount,
    arena.pPo,
    portCount,
    previous ? arena.pPrev : 0,
    previous ? n : 0,
    arena.pOpts,
    arena.pOx,
    n,
    arena.pOy,
    n,
    arena.pBs,
    m,
    arena.pBl,
    m,
    arena.pBx,
    bendCap,
    arena.pBy,
    bendCap,
    arena.pLo,
    labelCount,
    arena.pHi,
    labelCount,
  );
  // Re-read memory.buffer in case WASM memory grew during layout!
  const bounds = new DataView(exports.memory.buffer, arena.pBounds, BOUNDS_BYTES);
  const res = {
    width: bounds.getFloat64(0, true),
    height: bounds.getFloat64(8, true),
    totalBends: Number(bounds.getBigUint64(16, true)),
  };
  const status = bounds.getInt32(24, true);
  if (status !== 0) {
    throw new Error(`stratum_layout_ex failed with status ${status}`);
  }
  if (res.totalBends > bendCap) {
    throw new Error(`${res.totalBends} bends do not fit the buffer of ${bendCap}`);
  }

  const outBuf = exports.memory.buffer;
  const x = new Float64Array(outBuf, arena.pOx, n).slice();
  const y = new Float64Array(outBuf, arena.pOy, n).slice();
  const bendStart = new Uint32Array(outBuf, arena.pBs, m).slice();
  const bendLen = new Uint32Array(outBuf, arena.pBl, m).slice();
  const bendX = new Float64Array(outBuf, arena.pBx, res.totalBends).slice();
  const bendY = new Float64Array(outBuf, arena.pBy, res.totalBends).slice();

  const labelGaps = labelCount > 0
    ? {
        labelLo: new Float64Array(outBuf, arena.pLo, m).slice(),
        labelHi: new Float64Array(outBuf, arena.pHi, m).slice(),
      }
    : {};

  return {
    ...labelGaps,
    x,
    y,
    bendStart,
    bendLen,
    bendX,
    bendY,
    width: res.width,
    height: res.height,
    totalBends: res.totalBends,
  };
}

/**
 * Native Blood WASM hierarchical compound layout over flat TypedArrays (`parentIdx`: Int32Array, -1 = root).
 */
export function layoutCompoundBuffers(widths, heights, parentIdx, edgeSrc, edgeTgt, options = {}) {
  return runCompound(widths, heights, parentIdx, edgeSrc, edgeTgt, options, false);
}

/**
 * `layoutCompoundBuffers` plus a route for every edge, as `bendStart`/`bendLen`/`bendX`/`bendY`.
 * An orthogonal route starts and ends on the borders of its two nodes.
 *
 * With `labelWidths` and `labelHeights`, one size per edge, the layout makes room for edge labels.
 * `labelRoom` then has four values per edge: the gap between two layers that holds the label, on the
 * flow axis, and the range of its container across the flow. The range is 0..0 at the top level, and
 * all four are 0 for an edge without such a gap.
 *
 * `portSides` and `portOffsets` are the ports, as for `layoutBuffers`. A negative offset is a share of
 * the side: -0.5 is its middle. The size of a container is not known before the layout.
 */
export function layoutCompoundRoutedBuffers(widths, heights, parentIdx, edgeSrc, edgeTgt, options = {}) {
  return runCompound(widths, heights, parentIdx, edgeSrc, edgeTgt, options, true);
}

function runCompound(widths, heights, parentIdx, edgeSrc, edgeTgt, options, routed) {
  const n = widths.length;
  const m = edgeSrc.length;
  if (routed) {
    if (heights.length !== n) throw new Error(`widths (${n}) and heights (${heights.length}) mismatch`);
    if (parentIdx.length !== n) throw new Error(`widths (${n}) and parentIdx (${parentIdx.length}) mismatch`);
    if (edgeTgt.length !== m) throw new Error(`edgeSrc (${m}) and edgeTgt (${edgeTgt.length}) mismatch`);
  }
  const labelWidths = routed ? options.labelWidths ?? null : null;
  const labelHeights = routed ? options.labelHeights ?? null : null;
  const hasLabels = labelWidths != null || labelHeights != null;
  if (hasLabels && (labelWidths?.length !== m || labelHeights?.length !== m)) {
    throw new Error(`labelWidths and labelHeights must both have one entry per edge (${m})`);
  }
  const portSides = routed ? options.portSides ?? null : null;
  const portOffsets = routed ? options.portOffsets ?? null : null;
  const hasPorts = portSides != null || portOffsets != null;
  if (hasPorts && (portSides?.length !== 2 * m || portOffsets?.length !== 2 * m)) {
    throw new Error(`portSides and portOffsets must both have two entries per edge (${2 * m})`);
  }
  if (n === 0) {
    const empty = {
      x: new Float64Array(0),
      y: new Float64Array(0),
      width: new Float64Array(0),
      height: new Float64Array(0),
      totalWidth: 0,
      totalHeight: 0,
    };
    if (!routed) return empty;
    return {
      ...empty,
      bendStart: new Uint32Array(m),
      bendLen: new Uint32Array(m),
      bendX: new Float64Array(0),
      bendY: new Float64Array(0),
      totalBends: 0,
    };
  }

  const { exports } = getWasmRuntime();
  const blocks = [];
  const alloc = (count, size) => {
    const bytes = count * size;
    const ptr = checkedAlloc(exports, bytes, size);
    if (ptr) blocks.push([ptr, bytes]);
    return ptr;
  };

  try {
    const pW = alloc(n, 8);
    const pH = alloc(n, 8);
    const pP = alloc(n, 4);
    const pSrc = alloc(m, 4);
    const pTgt = alloc(m, 4);
    const pOx = alloc(n, 8);
    const pOy = alloc(n, 8);
    const pOw = alloc(n, 8);
    const pOh = alloc(n, 8);
    const pMetrics = alloc(3, 8);

    let buf = exports.memory.buffer;
    new Int32Array(buf, pP, n).set(parentIdx);
    if (m > 0) {
      new Uint32Array(buf, pSrc, m).set(edgeSrc);
      new Uint32Array(buf, pTgt, m).set(edgeTgt);
    }
    const labelCount = hasLabels ? m : 0;
    const portCount = hasPorts ? 2 * m : 0;
    // Ports can add 6 bends to each edge.
    const bendCap = Number(exports.stratum_max_bends_compound(pP, n, pSrc, m, pTgt, m)) + 3 * portCount;
    const pBs = alloc(m, 4);
    const pBl = alloc(m, 4);
    const pBx = alloc(bendCap, 8);
    const pBy = alloc(bendCap, 8);
    const pLw = alloc(labelCount, 8);
    const pLh = alloc(labelCount, 8);
    const pRoom = alloc(4 * labelCount, 8);
    const pPs = alloc(portCount, 1);
    const pPo = alloc(portCount, 8);

    // Allocating may grow WASM memory, so take the buffer again.
    buf = exports.memory.buffer;
    new Float64Array(buf, pW, n).set(widths);
    new Float64Array(buf, pH, n).set(heights);
    if (labelCount > 0) {
      new Float64Array(buf, pLw, m).set(labelWidths);
      new Float64Array(buf, pLh, m).set(labelHeights);
    }
    if (portCount > 0) {
      new Uint8Array(buf, pPs, portCount).set(portSides);
      new Float64Array(buf, pPo, portCount).set(portOffsets);
    }

    // Orthogonal routes need some room between nodes. Without routes, ask for polylines, which need none.
    const routing = parseRouting(options.edgeRouting ?? options.edge_routing ?? "ORTHOGONAL");
    const status = exports.stratum_layout_compound_ex_wasm(
      pW,
      n,
      pH,
      n,
      pP,
      n,
      pSrc,
      m,
      pTgt,
      m,
      parseDirection(options.direction ?? "RIGHT"),
      parseLayering(options.layering ?? "LONGEST_PATH"),
      parsePlacement(options.nodePlacement ?? options.node_placement ?? "SIMPLE"),
      (options.thoroughness ?? options.crossingSweeps ?? 7) | 0,
      Number(options.spacingNodeNode ?? options.spacing_node_node ?? 20.0),
      Number(options.spacingBetweenLayers ?? options.spacing_node_between_layers ?? 20.0),
      Number(options.padding ?? 12.0),
      routed ? routing : 1,
      Number(options.groupPadding ?? options.group_padding ?? 24.0),
      Number(options.groupHeaderHeight ?? options.group_header_height ?? 28.0),
      pLw,
      labelCount,
      pLh,
      labelCount,
      pPs,
      portCount,
      pPo,
      portCount,
      pOx,
      n,
      pOy,
      n,
      pOw,
      n,
      pOh,
      n,
      pBs,
      m,
      pBl,
      m,
      pBx,
      bendCap,
      pBy,
      bendCap,
      pRoom,
      4 * labelCount,
      pMetrics,
      3,
    );
    if (status !== 0) {
      throw new Error(`stratum_layout_compound_ex_wasm failed with status ${status}`);
    }

    const outBuf = exports.memory.buffer;
    const metrics = new Float64Array(outBuf, pMetrics, 3);
    const res = {
      x: new Float64Array(outBuf, pOx, n).slice(),
      y: new Float64Array(outBuf, pOy, n).slice(),
      width: new Float64Array(outBuf, pOw, n).slice(),
      height: new Float64Array(outBuf, pOh, n).slice(),
      totalWidth: metrics[0],
      totalHeight: metrics[1],
    };
    if (!routed) return res;
    const totalBends = Math.round(metrics[2]);
    if (totalBends > bendCap) {
      throw new Error(`${totalBends} bends do not fit the buffer of ${bendCap}`);
    }
    res.bendStart = new Uint32Array(outBuf, pBs, m).slice();
    res.bendLen = new Uint32Array(outBuf, pBl, m).slice();
    res.bendX = new Float64Array(outBuf, pBx, totalBends).slice();
    res.bendY = new Float64Array(outBuf, pBy, totalBends).slice();
    res.totalBends = totalBends;
    if (labelCount > 0) res.labelRoom = new Float64Array(outBuf, pRoom, 4 * m).slice();
    return res;
  } finally {
    for (const [ptr, bytes] of blocks) exports.blood_free(ptr, bytes);
  }
}

/**
 * `stratum_place_labels` of the core, where the format of every input is described. `sizes` is the
 * offset, the size of the canvas and the padding. With `canMove`, a label may move the drawing. Returns the places in `out`, and in `canvas` how far
 * the drawing has to move and its new size.
 */
export function placeLabels(nodes, parents, lines, labels, points, vertical, sizes, canMove) {
  const { exports } = getWasmRuntime();
  const canvas = new Float64Array(4);
  const out = new Float64Array(labels.length);
  const inputs = [Float64Array.from(nodes), Int32Array.from(parents), Uint32Array.from(lines), Float64Array.from(labels), Float64Array.from(points)];
  const all = [canvas, ...inputs, out];
  const at = all.map((a) => checkedAlloc(exports, a.byteLength, 8));
  // Allocating may grow WASM memory, so take the buffer only now, and again after the call.
  const copy = (a, i) => new a.constructor(exports.memory.buffer, at[i], a.length);
  inputs.forEach((a, i) => copy(a, i + 1).set(a));
  const args = all.flatMap((a, i) => [at[i], a.length]);
  exports.stratum_place_labels(at[0], ...args.slice(2, 12), vertical ? 1 : 0, ...sizes, canMove ? 1 : 0, ...args.slice(12));
  canvas.set(copy(canvas, 0));
  out.set(copy(out, 6));
  all.forEach((a, i) => at[i] && exports.blood_free(at[i], a.byteLength));
  return { out, canvas };
}

/**
 * Paths for edges between nodes that keep their places, as `route_fixed` in the core. `nodes` holds x, y,
 * width and height of each node, `edges` the source and target of each edge, and `ports` two sides and
 * offsets per edge, or null. `before` is an earlier outcome for the same edges, or null.
 *
 * Returns `out`, a copy of `nodes` followed by x and y of all points, and `lens`, the number of points of
 * each edge with the flags of the core.
 */
export function runRoutes(nodes, edges, parents, ports, { direction, flowOnly, gap, dragging }, before) {
  const { exports, arena } = getWasmRuntime();
  const n = nodes.length;
  const m = edges.length / 2;
  const p = ports ? 2 * m : 0;
  let cap = n + 24 * m;
  for (;;) {
    if (before) cap = Math.max(cap, before.out.length);
    // The parts with the largest numbers come first, so that all of them are aligned.
    arena.ensureRoute(8 * (n + p + cap) + 4 * (3 * m + parents.length) + p + 8);
    const pNodes = arena.pRoute;
    const pOffsets = pNodes + 8 * n;
    const pOut = pOffsets + 8 * p;
    const pEdges = pOut + 8 * cap;
    const pLens = pEdges + 8 * m;
    const pParents = pLens + 4 * m;
    const pSides = pParents + 4 * parents.length;
    const buf = exports.memory.buffer;
    new Float64Array(buf, pNodes, n).set(nodes);
    new Uint32Array(buf, pEdges, 2 * m).set(edges);
    new Int32Array(buf, pParents, parents.length).set(parents);
    if (ports) {
      new Float64Array(buf, pOffsets, p).set(ports.offsets);
      new Uint8Array(buf, pSides, p).set(ports.sides);
    }
    if (before) {
      new Float64Array(buf, pOut, before.out.length).set(before.out);
      new Uint32Array(buf, pLens, m).set(before.lens);
    }
    const total = exports.stratum_route_fixed(
      pNodes, n, pEdges, 2 * m, pParents, parents.length, pSides, p, pOffsets, p,
      direction, flowOnly ? 1 : 0, gap, before ? before.out.length : 0, dragging ? 1 : 0, pLens, m, pOut, cap,
    );
    if (total < 0) throw new Error(`stratum_route_fixed failed with status ${total}`);
    if (total <= cap) {
      // The memory may have grown.
      const after = exports.memory.buffer;
      return { lens: new Uint32Array(after, pLens, m).slice(), out: new Float64Array(after, pOut, total).slice() };
    }
    cap = total;
  }
}
