<h1 align="center"><img src="docs/media/logo.gif" width="800" alt="Stratum"></h1>

<p align="center"><strong>Layered graphs, laid out in <a href="https://github.com/anomalyco/blood">Blood</a>.</strong></p>

<p align="center">
  <a href="#choose-your-surface">Surfaces</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
  <a href="#core-layout-capabilities">Capabilities</a> ·
  <a href="#quickstart">Quickstart</a> ·
  <a href="#current-limitations">Limitations</a>
</p>

**Low-memory, high-performance layered (Sugiyama) graph layout engine written in [Blood](https://github.com/anomalyco/blood), compiled from one core into a 0.5 MB native CLI, zero-copy Python C-ABI bindings, and a 51.2 KiB zero-import WebAssembly JS/TS library.**

A tangle goes in. Layers come out.

<p align="center"><picture><source media="(max-width: 600px)" srcset="docs/media/graph-mobile.gif"><img src="docs/media/graph.gif" width="800" alt="A tangled transformer block snaps into clean left-to-right layers"></picture></p>

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Choose Your Surface

One Blood core (`packages/stratum_core/`) powers four integration surfaces with bit-for-bit identical coordinates:

| Surface | Install | Best For | Start With |
|---|---|---|---|
| **JS / TypeScript** | `npm install stratum-layout` | React Flow / xyflow, Obsidian Canvas, web apps, Node/Bun/Deno | [`import { initStratum, reactFlow } from "stratum-layout"`](#1-javascript--typescript-react-flow-elkjs--dagre-drop-in-obsidian-canvas) |
| **Python** | `pip install strtm` | ML/data pipelines, NetworkX, ELK/DOT/JSON Canvas backends | [`import stratum`](#2-python-sdk--adapters) |
| **Native CLI** | [Download](https://github.com/tanishq-kumar/stratum/releases/latest) (about `0.5 MB`) | Shell pipelines, CI diagram rendering | [`stratum layout graph.json --svg out.svg`](#3-native-blood-cli) |
| **C-ABI** | [Download](https://github.com/tanishq-kumar/stratum/releases/latest) `libstratum` and `stratum.h`, in the same archive as the CLI | Rust, Go, C/C++, Zig, Swift hosts | Link `libstratum.so`, `libstratum.dylib` or `stratum.dll` |

The npm package runs anywhere WebAssembly does. The Python wheels, CLI and C library are ready-made for Linux (glibc 2.28 or newer) and Windows, both on `x86_64` and `arm64`, and for macOS 15 or newer on Apple silicon. Python 3.11 or newer is needed, and nothing is compiled on your machine. To work on Stratum itself, see [Build & Test from Source](#build--test-from-source).

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Benchmarks

<p align="center"><picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/media/bench-mobile-dark.gif"><source media="(max-width: 600px)" srcset="docs/media/bench-mobile-light.gif"><source media="(prefers-color-scheme: dark)" srcset="docs/media/bench-dark.gif"><img src="docs/media/bench-light.gif" width="800" alt="Layout time on a log scale, same methods in every engine. gpt2-10: Stratum 1.01 ms, layerd 47.69 ms, elkjs 1.7 s, dagre 2.9 s. large-dataflow: Stratum 6.90 ms, layerd 1.8 s, elkjs 36.3 s, dagre over 60 s. transformer-x64: Stratum 11.68 ms, layerd 19.7 s, elkjs stack overflow, dagre stack overflow."></picture></p>

<p align="center"><sub>Same graphs, same methods, each engine called from its own language. The × is Stratum against <code>layerd</code>.</sub></p>

### Stratum vs `layerd`, `elkjs` and `dagre`

| Graph | Nodes | Stratum native | `layerd` (Rust) | vs `layerd` | Stratum WASM | `elkjs` | `dagre` | WASM vs `elkjs`, `dagre` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `chain-1k` | 1,000 | **0.20 ms** | 2.83 ms | **14×** | **0.46 ms** | 192 ms | 310 ms | **413×**, **668×** |
| `grid-32x32` | 1,024 | **0.31 ms** | 7.96 ms | **25×** | **0.61 ms** | 396 ms | 6.5 s | **647×**, **10,696×** |
| `bipartite-32x32` | 64 | **0.74 ms** | 0.60 ms | 0.8× (slower) | **0.99 ms** | 18.6 s | 129 ms | **18,720×**, **129×** |
| `gpt2-10` | 2,047 | **1.01 ms** | 47.69 ms | **47×** | **1.89 ms** | 1.7 s | 2.9 s | **918×**, **1,514×** |
| `layered-10k` | 10,000 | **3.24 ms** | 333 ms | **102×** | **5.26 ms** | stack overflow | stack overflow | — |
| `large-dataflow` | 11,695 | **6.90 ms** | 1.8 s | **263×** | **8.61 ms** | 36.3 s | over 60 s | **4,212×**, — |
| `transformer-x64` | 31,590 | **11.68 ms** | 19.7 s | **1,686×** | **16.59 ms** | stack overflow | stack overflow | — |

Every engine uses network simplex layering and Brandes–Köpf placement, and is called from its own language: Stratum and `layerd` as native code, Stratum WASM, `elkjs@0.12.2` and `@dagrejs/dagre@3.1.5` in Node 26. Only the layout call is timed. Times are the median of 3 rounds with the engines taking turns, on an Intel i5-11300H. A run is stopped after 60 s, and Node keeps its normal stack size (with a much larger one, `elkjs` lays out `layered-10k` in about 10 s). Stratum's own defaults are faster still but do less work, so they are not used here. Repeat it with `just bench-native` (needs a `layerd` checkout next to this repo); [raw results](benchmarks/native/results.json).

- **Memory**: laying out `transformer-x64` from Python peaks at `40.0 MiB` with Stratum and `2,187 MiB` with `layerd`.
- **Download size**: `stratum.wasm` is `51.2 KiB` gzipped, **9.2× smaller** than `elkjs` (`470 KiB`).
- **From Python**, against `py-layerd`, with memory and charts for 13 graphs: [benchmarks/README.md](benchmarks/README.md)
- **Drop-in `elkjs` / `dagre` & LLM-scale WASM benchmarks**, same methods on every side (`stratum-layout/elk` **65–195×** faster than `elkjs`, `stratum-layout/dagre` **385×** faster than `dagre@0.8.5`, Qwen 4 `75k` ops in `27 ms`, Kimi K3.1 Pro `614k` ops in `236 ms`): [benchmarks/BENCHMARK_JS_WASM.md](benchmarks/BENCHMARK_JS_WASM.md)
- **Layout quality vs `elkjs` and `dagre`** (`0` node overlaps, the same number of edge crossings as `elkjs` on 4 of 5 graphs and 19% more on the random one, and an area that is smaller on 2, equal on 2 and larger on 1): [benchmarks/BENCHMARK_QUALITY.md](benchmarks/BENCHMARK_QUALITY.md)
- **All charts** (every Stratum surface and peak memory): [benchmarks/charts](benchmarks/charts)

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Core Layout Capabilities

<p align="center"><picture><source media="(max-width: 600px)" srcset="docs/media/pipe-mobile.gif"><img src="docs/media/pipe.gif" width="800" alt="Your graph goes through cycle breaking, layers, crossings, coordinates and routes, then out to JS / WASM, Python, CLI and C-ABI"></picture></p>

<p align="center"><sub>Laid out by Stratum, drawn in Blood</sub></p>

- **P1 Cycle Breaking**: iterative 3-color DFS (stack-safe on 100k+ chains).
- **P2 Layer Assignment**: Kahn longest-path with source pull-down, Network Simplex tight-span refinement, and zero-alloc `FIRST` / `LAST` layer pinning constraints.
- **Long-Edge Dummy Splitting**: obstacle-free multi-segment dummy corridors with bounded mega-graph expansion.
- **P3 Crossing Minimization**: alternating two-sided barycenter sweeps + exact adjacent-swap transpose post-pass + zero-alloc multi-seed best-of-2 selection.
- **P4 Coordinate Assignment**: balanced simple placement and 4-pass Brandes–Köpf alignment/compaction/legalization across all 4 directions (`RIGHT`, `LEFT`, `DOWN`, `UP`).
- **P5 Edge Routing**: orthogonal channel routing, polylines, cubic Bézier splines, concentric exterior self-loop arches, and parallel/antiparallel multi-edge lane separation.
- **Hierarchical Compound Layout**: native Blood bottom-up container sizing (`group_padding`, `group_header_height`) and LCA cross-container edge lifting (available in Blood core, Python, and JS/WASM `reactFlow()`).
- **Structured Concurrency**: flat Union-Find connected components + `std.tasks.par_map`.
- **Proven Correctness**: `@budget(max_heap_allocs: 0)` zero-alloc proofs on warmed workspaces, 6 `std.Tape` property-based suites, 48-combination matrix audit, and native `x86_64` vs `wasm32` bit-for-bit parity tests.

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Quickstart

### 1. JavaScript / TypeScript (React Flow, `elkjs` & `dagre` Drop-In, Obsidian Canvas)

```bash
npm install stratum-layout
```

```ts
import { initStratum, reactFlow, jsonCanvas, layoutBuffers } from "stratum-layout";

await initStratum({ variant: "fast" }); // or default "size" (51.2 KiB gzipped)

// Drop-in React Flow (auto-handles parentId compound containers & ports!)
const { nodes, edges } = reactFlow(rfNodes, rfEdges, {
  direction: "RIGHT",
  layering: "network_simplex",
  nodePlacement: "brandes_koepf",
});

// High-throughput TypedArray path (10k nodes in ~3 ms in WASM)
const res = layoutBuffers(widthsF64, heightsF64, srcU32, tgtU32);
```

**Drop-in `elkjs` replacement (`stratum-layout/elk`)** — auto-initializes WASM on first `layout()` call, supports `elk.*` options, ports, nested `children`, and emits `sections`:

```ts
import ELK from "stratum-layout/elk";

const elk = new ELK();
const laidOut = await elk.layout({
  id: "root",
  layoutOptions: { "elk.direction": "RIGHT" },
  children: [
    { id: "a", width: 100, height: 40 },
    { id: "b", width: 100, height: 40 },
  ],
  edges: [{ id: "e1", sources: ["a"], targets: ["b"] }],
});
```

**Drop-in `dagre` replacement (`stratum-layout/dagre`)** — compatible `graphlib.Graph`, `rankdir`, `nodesep`/`ranksep`, compound `setParent()`, center-origin `x`/`y`, and `edge.points`:

```ts
import dagre from "stratum-layout/dagre";

await dagre.initStratum();
const g = new dagre.graphlib.Graph();
g.setGraph({ rankdir: "LR", nodesep: 20, ranksep: 40 });
g.setDefaultEdgeLabel(() => ({}));
g.setNode("a", { width: 100, height: 40 });
g.setNode("b", { width: 100, height: 40 });
g.setEdge("a", "b");
dagre.layout(g);
```

Full migration guide (`elkjs`, `dagre`, React Flow): [docs/drop-in-migration.md](docs/drop-in-migration.md).

### 2. Python SDK & Adapters

```bash
pip install strtm
```

```python
from array import array
import stratum

# Zero-copy C-ABI path: close to native speed
res = stratum.layout_buffers(
    array("d", [100.0] * 10_000),
    array("d", [40.0] * 10_000),
    array("I", range(9_999)),
    array("I", range(1, 10_000)),
)

# High-level API with ports, FIRST/LAST constraints, and collision-free edge labels
out = stratum.layout(
    [
        {"id": "in", "width": 110, "height": 44, "layer_constraint": "FIRST",
         "ports": [{"id": "out", "side": "EAST"}]},
        {"id": "out", "width": 110, "height": 44, "layer_constraint": "LAST",
         "ports": [{"id": "in", "side": "WEST"}]},
    ],
    [{"source": "in", "target": "out", "source_port": "out", "target_port": "in", "label": "dag"}],
    direction="RIGHT",
    layering="network_simplex",
    node_placement="brandes_koepf",
)

# Ecosystem adapters
rf_nodes, rf_edges = stratum.react_flow(nodes, edges)         # React Flow / xyflow
canvas = stratum.json_canvas(obsidian_canvas_dict)            # JSON Canvas 1.0
elk_out = stratum.elk_json(elk_graph_dict)                    # ELK JSON (with sections & ports)
dot_out = stratum.dot_layout("digraph { rankdir=LR; a -> b -> c; }")  # Graphviz DOT
dot_src = stratum.to_dot(out["nodes"], out["edges"])          # Export Graphviz DOT
nx_pos = stratum.from_networkx(G, return_positions_only=True) # Duck-typed NetworkX
onnx_out = stratum.from_onnx(model_or_path)                   # ONNX compute graph
fx_out = stratum.from_pytorch_fx(graph_module)                # PyTorch FX GraphModule
mmd = stratum.to_mermaid(out["nodes"], out["edges"])          # Mermaid flowchart
svg = stratum.to_svg(out, theme="blood")                      # Standalone SVG ("blood"|"dark"|"light")
```

### 3. Native Blood CLI

```bash
# Also available: linux-arm64 and macos-arm64. For Windows, download the .zip from the releases page.
curl -fL https://github.com/tanishq-kumar/stratum/releases/latest/download/stratum-linux-x86_64.tar.gz | tar xz
cd stratum-linux-x86_64

./stratum version
./stratum bench 10000
echo '{"nodes":[{"id":"a","layer_constraint":"FIRST"},{"id":"b"},{"id":"c","layer_constraint":"LAST"}],"edges":[{"source":"a","target":"b"},{"source":"b","target":"c"}]}' \
  | ./stratum layout - --direction RIGHT --placement brandes_koepf --svg preview.svg
```

### 4. Blood Package (`stratum_core`)

```bash
blood pkg add github:tanishq-kumar/stratum@v0.1.1 --path packages/core --name stratum_core \
  --caps Scheduler --allow-ffi \
  $(printf -- '--allow-callback stratum_%s ' version max_bends layout_flat layout_constrained layout_parallel layout_wasm layout_compound_wasm bench_layout)
```

The approvals are for the C functions Stratum exports to its other bindings, and for running separate parts of a graph in parallel.

```blood
let ws = stratum_core.workspace_new()
let bounds = stratum_core.layout_flat_with_workspace(
    mut ws, w, h, src, dst, opts,
    mut ox, mut oy, mut bs, mut bl, mut bx, mut by
)
```

### Build & Test from Source

For working on Stratum itself. Needs [Blood](https://github.com/anomalyco/blood), [just](https://github.com/casey/just), [uv](https://docs.astral.sh/uv/), and LLD 23 for WebAssembly:

```bash
just doctor       # Verify Blood, Clang, uv, Python
just setup        # Sync Python dev environment
just ci           # Format, lint, mypy --strict, build cdylib, Blood tests (29) + Python tests (44)
just build-release # Build the optimized C library -> packages/python/stratum/_lib/
just build-cli    # Build standalone native Blood CLI -> build/bin/stratum
just build-wasm   # Build stratum.wasm (51.2 KiB gz) + stratum.fast.wasm (70.4 KiB gz)
just test-js      # Run JS/TS WASM test suite (18 tests in Node)
```

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Current Limitations

Stratum v0.1.1 is built for speed, determinism, and low memory on layered graphs. Areas where heavier engines like `elkjs`, `Graphviz`, or `yFiles` currently go further (and where Stratum is headed next):

- **Layered (Sugiyama) only**: No force-directed, radial, circular, or treemap algorithms — use `d3-force` or `Graphviz` for undirected network layouts.
- **Compound cross-container edge routing**: `layoutCompound` sizes and positions nested containers natively, but does not yet emit orthogonal bend points for edges crossing multiple nested container borders (ELK `INCLUDE_CHILDREN` style; planned for `v0.1.x`) ([#1](https://github.com/tanishq-kumar/stratum/issues/1)).
- **Port-aware crossing minimization**: Explicit ports (`NORTH`/`SOUTH`/`EAST`/`WEST` + `offset`) and outward stub anchors are supported in Python and JS/TS, but in-core crossing minimization currently orders by node barycenter rather than per-port positions (planned for `v0.2.0`) ([#2](https://github.com/tanishq-kumar/stratum/issues/2)).
- **Mega-graph long-edge dummy cap**: Graphs up to `2,048` nodes get full dummy-node corridors around every intermediate node; larger graphs cap per-edge dummy splitting to stay sub-second at 100k–1M nodes, so very long skip edges can span intermediate layers directly ([#3](https://github.com/tanishq-kumar/stratum/issues/3)).
- **Edge label reservation & JS labels**: Python places edge labels collision-free post-layout, but the core does not yet expand layer gaps for large multi-line labels, and label placement is not yet ported to JS/WASM ([#4](https://github.com/tanishq-kumar/stratum/issues/4)).
- **Incremental layout stability**: `initial_positions` and `fixed_ids` pinning are supported in Python, but live editing does not yet preserve previous sibling layer order across small graph mutations (planned for `v0.2.0`) ([#5](https://github.com/tanishq-kumar/stratum/issues/5)).

---

## License

MIT. See [LICENSE](LICENSE).

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>
