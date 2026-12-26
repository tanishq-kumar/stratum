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

    this.pSrc = 0;
    this.pTgt = 0;
    this.pBs = 0;
    this.pBl = 0;

    this.pBx = 0;
    this.pBy = 0;

    this.pMetrics = checkedAlloc(exports, 3 * 8, 8);

    // Only used with edge labels: `stratum_layout_ex` takes and returns C structs.
    this.lCap = 0;
    this.pLw = 0;
    this.pLh = 0;
    this.pLo = 0;
    this.pHi = 0;
    this.pOpts = checkedAlloc(exports, OPTIONS_BYTES, 8);
    this.pBounds = checkedAlloc(exports, BOUNDS_BYTES, 8);
  }

  ensureLabels(m) {
    if (m <= this.lCap) return;
    const { blood_free } = this.exports;
    if (this.lCap > 0) {
      blood_free(this.pLw, this.lCap * 8);
      blood_free(this.pLh, this.lCap * 8);
      blood_free(this.pLo, this.lCap * 8);
      blood_free(this.pHi, this.lCap * 8);
    }
    const cap = Math.max(m, 64);
    this.pLw = checkedAlloc(this.exports, cap * 8, 8);
    this.pLh = checkedAlloc(this.exports, cap * 8, 8);
    this.pLo = checkedAlloc(this.exports, cap * 8, 8);
    this.pHi = checkedAlloc(this.exports, cap * 8, 8);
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
    }
    const cap = Math.max(n, 64);
    this.pW = checkedAlloc(this.exports, cap * 8, 8);
    this.pH = checkedAlloc(this.exports, cap * 8, 8);
    this.pC = checkedAlloc(this.exports, cap, 1);
    this.pOx = checkedAlloc(this.exports, cap * 8, 8);
    this.pOy = checkedAlloc(this.exports, cap * 8, 8);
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
    const fileName = variant === "fast" ? "stratum.fast.wasm" : "stratum.wasm";
    const wasmUrl = source ? new URL(source, import.meta.url) : new URL(`../wasm/${fileName}`, import.meta.url);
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
  const useEx = hasLabels && m > 0;

  arena.ensureNodes(n);
  arena.ensureEdges(m);
  if (useEx) arena.ensureLabels(m);
  if (m > 0) {
    new Uint32Array(exports.memory.buffer, arena.pSrc, m).set(edgeSrc);
    new Uint32Array(exports.memory.buffer, arena.pTgt, m).set(edgeTgt);
  }
  // The core knows the most bends this graph can need, so one layout pass is always enough.
  const bendCap = Number(exports.stratum_max_bends(n, arena.pSrc, m, arena.pTgt, m, 0));
  arena.ensureBends(Math.max(bendCap, 1));

  // Allocating may grow WASM memory, so take the buffer only now.
  const buf = exports.memory.buffer;
  new Float64Array(buf, arena.pW, n).set(widths);
  new Float64Array(buf, arena.pH, n).set(heights);
  if (hasConstraints) {
    new Uint8Array(buf, arena.pC, n).set(constraints);
  }

  let status;
  let res;
  if (useEx) {
    new Float64Array(buf, arena.pLw, m).set(labelWidths);
    new Float64Array(buf, arena.pLh, m).set(labelHeights);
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
      m,
      arena.pLh,
      m,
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
      m,
      arena.pHi,
      m,
    );
    // Re-read memory.buffer in case WASM memory grew during layout!
    const bounds = new DataView(exports.memory.buffer, arena.pBounds, BOUNDS_BYTES);
    res = {
      width: bounds.getFloat64(0, true),
      height: bounds.getFloat64(8, true),
      totalBends: Number(bounds.getBigUint64(16, true)),
    };
    status = bounds.getInt32(24, true);
  } else {
      status = exports.stratum_layout_wasm(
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
        dir,
        layering,
        placement,
        sweeps,
        snn,
        sbl,
        padding,
        routing,
        seed,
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
        arena.pMetrics,
        3,
      );
    // Re-read memory.buffer in case WASM memory grew during layout!
    const metrics = new Float64Array(exports.memory.buffer, arena.pMetrics, 3);
    res = { width: metrics[0], height: metrics[1], totalBends: Math.round(metrics[2]) };
  }
  if (status !== 0) {
    throw new Error(`stratum_layout_${useEx ? "ex" : "wasm"} failed with status ${status}`);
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

  const labelGaps = useEx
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
  const n = widths.length;
  const m = edgeSrc.length;
  if (n === 0) {
    return {
      x: new Float64Array(0),
      y: new Float64Array(0),
      width: new Float64Array(0),
      height: new Float64Array(0),
      totalWidth: 0,
      totalHeight: 0,
    };
  }

  const { exports } = getWasmRuntime();
  const { blood_free } = exports;
  let pW = 0, pH = 0, pP = 0, pSrc = 0, pTgt = 0;
  let pOx = 0, pOy = 0, pOw = 0, pOh = 0, pMetrics = 0;

  try {
    pW = checkedAlloc(exports, n * 8, 8);
    pH = checkedAlloc(exports, n * 8, 8);
    pP = checkedAlloc(exports, n * 4, 4);
    pSrc = m > 0 ? checkedAlloc(exports, m * 4, 4) : 0;
    pTgt = m > 0 ? checkedAlloc(exports, m * 4, 4) : 0;
    pOx = checkedAlloc(exports, n * 8, 8);
    pOy = checkedAlloc(exports, n * 8, 8);
    pOw = checkedAlloc(exports, n * 8, 8);
    pOh = checkedAlloc(exports, n * 8, 8);
    pMetrics = checkedAlloc(exports, 2 * 8, 8);

    const buf = exports.memory.buffer;
    new Float64Array(buf, pW, n).set(widths);
    new Float64Array(buf, pH, n).set(heights);
    new Int32Array(buf, pP, n).set(parentIdx);
    if (m > 0) {
      new Uint32Array(buf, pSrc, m).set(edgeSrc);
      new Uint32Array(buf, pTgt, m).set(edgeTgt);
    }

    const status = exports.stratum_layout_compound_wasm(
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
      parseRouting(options.edgeRouting ?? options.edge_routing ?? "ORTHOGONAL"),
      Number(options.groupPadding ?? options.group_padding ?? 24.0),
      Number(options.groupHeaderHeight ?? options.group_header_height ?? 28.0),
      pOx,
      n,
      pOy,
      n,
      pOw,
      n,
      pOh,
      n,
      pMetrics,
      2,
    );
    if (status !== 0) {
      throw new Error(`stratum_layout_compound_wasm failed with status ${status}`);
    }

    const outBuf = exports.memory.buffer;
    const metrics = new Float64Array(outBuf, pMetrics, 2);
    return {
      x: new Float64Array(outBuf, pOx, n).slice(),
      y: new Float64Array(outBuf, pOy, n).slice(),
      width: new Float64Array(outBuf, pOw, n).slice(),
      height: new Float64Array(outBuf, pOh, n).slice(),
      totalWidth: metrics[0],
      totalHeight: metrics[1],
    };
  } finally {
    if (pW) blood_free(pW, n * 8);
    if (pH) blood_free(pH, n * 8);
    if (pP) blood_free(pP, n * 4);
    if (pSrc) blood_free(pSrc, m * 4);
    if (pTgt) blood_free(pTgt, m * 4);
    if (pOx) blood_free(pOx, n * 8);
    if (pOy) blood_free(pOy, n * 8);
    if (pOw) blood_free(pOw, n * 8);
    if (pOh) blood_free(pOh, n * 8);
    if (pMetrics) blood_free(pMetrics, 16);
  }
}
