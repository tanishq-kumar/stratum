<h1 align="center"><img src="docs/media/logo.gif" width="800" alt="Stratum"></h1>

<p align="center"><strong>Layered graphs, laid out in <a href="https://github.com/anomalyco/blood">Blood</a>.</strong></p>

<p align="center">
  <a href="#quickstart">Quickstart</a> ·
  <a href="#choose-your-surface">Surfaces</a> ·
  <a href="#benchmarks">Benchmarks</a> ·
  <a href="#core-layout-capabilities">Capabilities</a> ·
  <a href="#current-limitations">Limitations</a>
</p>

**Low-memory, high-performance layered (Sugiyama) graph layout engine written in [Blood](https://github.com/anomalyco/blood), compiled from one core into a 0.6 MB native CLI, zero-copy Python C-ABI bindings, and a 65.2 KiB zero-import WebAssembly JS/TS library.**

**[See the live demo](https://tanishq-kumar.github.io/stratum/)**: edit graphs and watch them lay out in your browser.

A tangle goes in. Layers come out.

<p align="center"><picture><source media="(max-width: 600px)" srcset="docs/media/graph-mobile.gif"><img src="docs/media/graph.gif" width="800" alt="A tangled transformer block snaps into clean left-to-right layers"></picture></p>

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Quickstart

### 1. JavaScript / TypeScript (React Flow, `elkjs` & `dagre` Compatible APIs, Obsidian Canvas)

<a href="https://www.npmjs.com/package/stratum-layout"><img src="docs/media/badge-npm.png" height="36" alt="stratum-layout on npm"></a>

```bash
npm install stratum-layout
```

```ts
import { initStratum, reactFlow, routeReactFlow, jsonCanvas, layoutBuffers } from "stratum-layout";

await initStratum({ variant: "fast" }); // or default "size" (65.2 KiB gzipped), or "layout" (56.3 KiB, without routeEdges)

// React Flow nodes and edges in and out (handles parentId containers and ports)
const { nodes, edges } = reactFlow(rfNodes, rfEdges, {
  direction: "RIGHT",
  layering: "network_simplex",
  nodePlacement: "brandes_koepf",
});

// After an edit, pass the last nodes so the others keep their order
const next = reactFlow(editedNodes, editedEdges, { direction: "RIGHT", previous: nodes });

// While someone moves nodes: new paths for the edges, and no node moves
const routed = routeReactFlow(movedNodes, edges, { direction: "RIGHT", previous: edges });

// High-throughput TypedArray path (10k nodes in ~5 ms in WASM)
const res = layoutBuffers(widthsF64, heightsF64, srcU32, tgtU32);
```

**`elkjs` compatible API (`stratum-layout/elk`)** for layered graphs — auto-initializes WASM on first `layout()` call, supports the common `elk.*` options, ports, nested `children`, and emits `sections`:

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

**`dagre` compatible API (`stratum-layout/dagre`)** for common graphs — `graphlib.Graph`, `rankdir`, `nodesep`/`ranksep`, compound `setParent()`, center-origin `x`/`y`, and `edge.points`:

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

They cover common graphs, not every feature of `elkjs` and `dagre`, and the drawing will not be identical. See [what works and what does not yet](docs/drop-in-migration.md#does-it-fit-your-app) before you switch.

### 2. Python SDK & Adapters

<a href="https://pypi.org/project/strtm/"><img src="docs/media/badge-pypi.png" height="36" alt="strtm on PyPI"></a>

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

# After an edit, pass the last result so the other nodes keep their order
out = stratum.layout(edited_nodes, edited_edges, previous=out)

# New paths for the edges when someone moved a node. No other node moves
paths = stratum.route_edges(moved_nodes, edges, previous=out)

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
svg = stratum.to_svg(out, theme="blood")                      # Standalone SVG ("blood"|"dark"|"light", or your own colors)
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

<a href="https://builtwithblood.com/p/tanishq-kumar/stratum"><img src="https://builtwithblood.com/badge/tanishq-kumar/stratum" height="24" alt="Listed on Built with Blood"></a>

```bash
blood pkg add github:tanishq-kumar/stratum@v0.2.4 --path packages/stratum_core --caps Scheduler
```

`Scheduler` is for running separate parts of a graph in parallel.

```blood
let widths = [80.0f64, 80.0, 80.0]
let heights = [40.0f64, 40.0, 40.0]
let from = [0u32, 0]
let to = [1u32, 2]

let options = stratum_core.default_options()
let result = stratum_core.layout(widths, heights, from, to, options)?
// result.x[i], result.y[i], result.bends[e]
```

Name what else your graph needs, such as `parents: parents` for groups, `label_widths:` and `label_heights:`, or `previous:`. With label sizes, `result.labels[e]` is the place of each label. `to_svg` draws the result, with the themes of `to_svg()` in Python and your own colors:

```blood
// After the options: the same groups, labels and ports as for `layout`, and the text of each label.
let svg = stratum_core.to_svg(result, ["a", "b", "c"], from, to, options, .{}, [], theme: .Light, edge: "#7c3aed")
```

When someone moves a node, `route_paths` finds new paths for the edges and leaves the nodes where they are. A router remembers the last paths, so those that still fit stay the same:

```blood
let router = stratum_core.router_new()
let paths = stratum_core.route_paths(mut router, x, y, w, h, from, to)?
x[2] = x[2] + 25.0
let next = stratum_core.route_paths(mut router, x, y, w, h, from, to)?
```

To lay out graphs many times per second, reuse a workspace and your own memory:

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
just ci           # Format, lint, mypy --strict, build cdylib, Blood tests + Python tests
just build-release # Build the optimized C library -> packages/python/stratum/_lib/
just build-cli    # Build standalone native Blood CLI -> build/bin/stratum
just build-wasm   # Build stratum.wasm (65.2 KiB gz) + stratum.fast.wasm (85.7 KiB gz) + stratum.layout.wasm (56.3 KiB gz)
just test-js      # Run JS/TS WASM test suite in Node
```

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Choose Your Surface

One Blood core (`packages/stratum_core/`) powers four integration surfaces with bit-for-bit identical coordinates:

| Surface | Install | Best For | Start With |
|---|---|---|---|
| **JS / TypeScript** | `npm install stratum-layout` | React Flow / xyflow, Obsidian Canvas, web apps, Node/Bun/Deno | [`import { initStratum, reactFlow } from "stratum-layout"`](#1-javascript--typescript-react-flow-elkjs--dagre-compatible-apis-obsidian-canvas) |
| **Python** | `pip install strtm` | ML/data pipelines, NetworkX, ELK/DOT/JSON Canvas backends | [`import stratum`](#2-python-sdk--adapters) |
| **Native CLI** | [Download](https://github.com/tanishq-kumar/stratum/releases/latest) (about `0.6 MB`) | Shell pipelines, CI diagram rendering | [`stratum layout graph.json --svg out.svg`](#3-native-blood-cli) |
| **C-ABI** | [Download](https://github.com/tanishq-kumar/stratum/releases/latest) `libstratum` and `stratum.h`, in the same archive as the CLI | Rust, Go, C/C++, Zig, Swift hosts | Link `libstratum.so`, `libstratum.dylib` or `stratum.dll` |

The npm package runs anywhere WebAssembly does. The Python wheels, CLI and C library are ready-made for Linux (glibc 2.28 or newer) and Windows, both on `x86_64` and `arm64`, and for macOS 15 or newer on Apple silicon. Python 3.11 or newer is needed, and nothing is compiled on your machine. To work on Stratum itself, see [Build & Test from Source](#build--test-from-source).

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Benchmarks

<p align="center"><picture><source media="(max-width: 600px) and (prefers-color-scheme: dark)" srcset="docs/media/bench-mobile-dark.gif"><source media="(max-width: 600px)" srcset="docs/media/bench-mobile-light.gif"><source media="(prefers-color-scheme: dark)" srcset="docs/media/bench-dark.gif"><img src="docs/media/bench-light.gif" width="800" alt="Layout time on a log scale, same methods in every engine. gpt2-10 in native code: Stratum 1.31 ms, layerd 43.91 ms. gpt2-10 in JavaScript: Stratum 7.54 ms, elkjs 1.6 s, dagre 2.7 s. large-dataflow in native code: Stratum 8.23 ms, layerd 1.8 s. large-dataflow in JavaScript: Stratum 38.6 ms, elkjs 34.7 s, dagre over 60 s."></picture></p>

<p align="center"><sub>Same graphs and same methods. In JavaScript every engine gets the same input, and Stratum runs through its <code>elkjs</code> API. The × is against <code>layerd</code> and <code>elkjs</code>.</sub></p>

### Stratum vs `layerd`, in native code

| Graph | Nodes | Stratum | `layerd` (Rust) | vs `layerd` |
|---|---:|---:|---:|---:|
| `chain-1k` | 1,000 | **0.18 ms** | 2.99 ms | **16×** |
| `grid-32x32` | 1,024 | **0.26 ms** | 8.04 ms | **30×** |
| `bipartite-32x32` | 64 | **0.08 ms** | 0.60 ms | **7.7×** |
| `gpt2-10` | 2,047 | **1.31 ms** | 43.91 ms | **33×** |
| `layered-10k` | 10,000 | **3.77 ms** | 314 ms | **83×** |
| `large-dataflow` | 11,695 | **8.23 ms** | 1.8 s | **216×** |
| `transformer-x64` | 31,590 | **22.50 ms** | 19.0 s | **845×** |

### Stratum vs `elkjs` and `dagre`, in JavaScript

Both sides get the same graph object: Stratum runs through `stratum-layout/elk` and `stratum-layout/dagre`, with `stratum.fast.wasm`.

| Graph | Nodes | Stratum, `elkjs` API | `elkjs` | vs `elkjs` | Stratum, `dagre` API | `dagre` | vs `dagre` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `chain-1k` | 1,000 | **3.02 ms** | 206 ms | **68×** | **2.23 ms** | 343 ms | **153×** |
| `grid-32x32` | 1,024 | **4.64 ms** | 403 ms | **86×** | **3.76 ms** | 6.7 s | **1,793×** |
| `bipartite-32x32` | 64 | **2.18 ms** | 17.3 s | **7,941×** | **1.91 ms** | 123 ms | **64×** |
| `gpt2-10` | 2,047 | **7.54 ms** | 1.6 s | **216×** | **6.58 ms** | 2.7 s | **403×** |
| `layered-10k` | 10,000 | **43.3 ms** | stack overflow | — | **38.1 ms** | stack overflow | — |
| `large-dataflow` | 11,695 | **38.6 ms** | 34.7 s | **897×** | **37.2 ms** | over 60 s | — |
| `transformer-x64` | 31,590 | **132 ms** | stack overflow | — | **120 ms** | stack overflow | — |

Every engine uses network simplex layering and Brandes–Köpf placement. This compares only that one layout: `elkjs` has many others, which Stratum does not. The versions are `elkjs@0.12.2` and `@dagrejs/dagre@3.1.5`, in Node 26. Only the layout call is timed, on an Intel i5-11300H. Times are the median of 3 rounds. The Stratum times in JavaScript were measured later than the others, over 3 to 9 rounds. A run is stopped after 60 s, and Node keeps its normal stack size (with a much larger one, `elkjs` lays out `layered-10k` in about 10 s). Stratum's own defaults are faster still but do less work, so they are not used here. With plain number arrays (`layoutBuffers`) Stratum is also faster, but that is not the same input. Repeat it with `just bench-native` (needs a `layerd` checkout next to this repo); [raw results](benchmarks/native/results.json).

- **Memory**: laying out `transformer-x64` from Python peaks at `53.7 MiB` with Stratum and `2,187 MiB` with `layerd`.
- **Download size**: `stratum.wasm` is `65.2 KiB` gzipped, and `stratum.fast.wasm` is `85.7 KiB`. `stratum.layout.wasm` is `56.3 KiB`, because it cannot route edges around nodes that keep their places. They have one layout, layered. `elkjs` is larger and has many more.
- **From Python**, against `py-layerd`, with memory and charts for 13 graphs: [benchmarks/README.md](benchmarks/README.md)
- **`elkjs` / `dagre` compatible API & LLM-scale WASM benchmarks**, same methods on every side (`stratum-layout/elk` **40–167×** faster than `elkjs`, `stratum-layout/dagre` **308×** faster than `dagre@0.8.5`, Qwen 4 `75k` ops in `48 ms`, Kimi K3.1 Pro `614k` ops in `415 ms`): [benchmarks/BENCHMARK_JS_WASM.md](benchmarks/BENCHMARK_JS_WASM.md)
- **Layout quality vs `elkjs` and `dagre`** (`0` node overlaps, the same number of edge crossings as `elkjs` on 4 of 5 graphs and slightly fewer on the random one, and an area that is smaller on 2, equal on 2 and larger on 1; over 24 more random graphs the median is also level with `elkjs`): [benchmarks/BENCHMARK_QUALITY.md](benchmarks/BENCHMARK_QUALITY.md)
- **All charts** (every Stratum surface and peak memory): [benchmarks/charts](benchmarks/charts)

## Data Conversion (Marshalling)

The engine works on plain arrays of numbers, so `layout()` has to convert your objects or dicts on the way in and out. This is the time outside the engine, and its share of the whole call:

| Nodes | JS, objects | JS, typed arrays | JS, `createGraph()` | Python, dicts |
|---:|---:|---:|---:|---:|
| 300 | 0.08 ms (3%) | 0.02 ms (1%) | 0.003 ms (0%) | 0.6 ms (30%) |
| 1,000 | 0.24 ms (11%) | 0.06 ms (3%) | 0.005 ms (0%) | 2.7 ms (62%) |
| 10,000 | 1.9 ms (17%) | 0.07 ms (1%) | 0.035 ms (0%) | 27 ms (75%) |

For very large graphs, `layoutBuffers()` in JavaScript and `layout_buffers()` in Python skip nearly all of it. In Blood there is nothing to convert. [Where the time goes, and which way to use](docs/data-conversion.md)

To convert nothing in JavaScript, use [`createGraph()`](docs/data-conversion.md#no-copy-in-javascript): your graph is in the memory of the engine from the start, and so is the result.

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Core Layout Capabilities

<p align="center"><picture><source media="(max-width: 600px)" srcset="docs/media/pipe-mobile.gif"><img src="docs/media/pipe.gif" width="800" alt="Your graph goes through cycle breaking, layers, crossings, coordinates and routes, then out to JS / WASM, Python, CLI and C-ABI"></picture></p>

<p align="center"><sub>Laid out by Stratum, drawn in Blood</sub></p>

- **P1 Cycle Breaking**: iterative 3-color DFS (stack-safe on 100k+ chains).
- **P2 Layer Assignment**: Kahn longest-path with source pull-down, a full network simplex for the shortest edges, and zero-alloc `FIRST` / `LAST` layer pinning constraints.
- **Long-Edge Routing**: long edges get their own space between nodes. On graphs over `2,048` nodes, edges past the dummy node limit are routed around the nodes in between.
- **P3 Crossing Minimization**: alternating two-sided barycenter sweeps + exact adjacent-swap transpose post-pass + the best of several starting orders, with zero allocations.
- **P4 Coordinate Assignment**: balanced simple placement and 4-pass Brandes–Köpf alignment/compaction/legalization across all 4 directions (`RIGHT`, `LEFT`, `DOWN`, `UP`).
- **P5 Edge Routing**: orthogonal channel routing, polylines, cubic Bézier splines, concentric exterior self-loop arches with their own room, and parallel/antiparallel multi-edge lane separation.
- **Hierarchical Compound Layout**: native Blood bottom-up container sizing (`group_padding`, `group_header_height`) and orthogonal routes for edges between containers, around unrelated nodes and containers (available in Blood core, Python, and JS/WASM).
- **Edge Labels**: layer gaps and containers grow to fit labels, and Blood, Python and JS/WASM place them at the same positions.
- **Ports**: edges start and end right at their ports, and nodes are ordered by the ports they use, so fewer edges cross (Blood core, Python, and JS/WASM, also in graphs with containers).
- **Small Edits**: pass the last layout as `previous`, and nodes that share a layer keep their order (flat graphs in Python and JS/WASM).
- **New Paths While Nodes Move**: `routeEdges()` and `routeReactFlow()`, `route_edges()` and `route_react_flow()` in Python, and `route_paths()` in Blood find new paths around nodes, groups and ports, and move no node. Edges that still fit stay as they are.
- **Structured Concurrency**: flat Union-Find connected components + `std.tasks.par_map`.
- **Proven Correctness**: `@budget(max_heap_allocs: 0)` zero-alloc proofs on warmed workspaces, `std.Tape` property-based tests, a 48-combination matrix audit, and native `x86_64` vs `wasm32` bit-for-bit parity tests.

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>

## Current Limitations

Stratum is built for speed, determinism, and low memory on layered graphs. Areas where heavier engines like `elkjs`, `Graphviz`, or `yFiles` currently go further (and where Stratum is headed next):

- **Layered (Sugiyama) only**: No force-directed, radial, circular, or treemap algorithms — use `d3-force` or `Graphviz` for undirected network layouts.
- **Graphs with containers**: `FIRST` / `LAST` constraints and `previous` only work in flat graphs so far. With containers they are ignored.
- **`elkjs` and `dagre` compatible APIs**: they cover common graphs, not everything. Some options and `Graph` methods are missing: see the [migration guide](docs/drop-in-migration.md#does-it-fit-your-app).
- **Very long edges on graphs over `2,048` nodes**: they go around the nodes in between, but the layout does not always make room for them, so some take a detour past the outside of the layers.
- **Small edits**: with `previous`, nodes that share a layer keep their order after an edit, but their positions can still shift to make room.
- **New paths while nodes move**: edges run side by side instead of on one line, but in very narrow or crowded places they can still share a part of it. If nodes lie on top of each other, some edges have to cross a node, and in graphs with very many such nodes an edge may do so although there is a way. Graphs with 1,000 nodes or more, or with many nodes on top of each other, take longer.
- **CLI**: takes flat graphs with sizes and `FIRST` / `LAST` constraints, but no containers, ports, labels or `previous` yet.

---

## License

MIT. See [LICENSE](LICENSE).

<p align="center"><img src="docs/media/drip.png" width="800" alt=""></p>
