# Changelog

All notable changes to Stratum will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.1] - 2027-01-01

Letting go of a node in a large graph is fast now.

### Changed

- The `routeEdges()` call after a drag, the first one without `dragging`, is much faster in large graphs (#71). Before, every edge looked for a better place next to the others again. Now only new paths do, and edges right next to them. In random graphs in JS with `stratum.fast.wasm`, where edges connect nodes close to each other, it takes 2 ms instead of 24 ms for 1,000 nodes, and 4 ms instead of 96 ms for 2,000. If many edges go across the whole graph, it takes 9 ms instead of 250 ms for 1,000 nodes, and 1 s instead of 2.1 s for 2,000. With 2,000 edges at one node, it takes 18 ms instead of 187 ms. Paths of a first call, without `previous`, do not change.
- `stratum.wasm` grows from 64.0 to 64.8 KiB gzipped, `stratum.fast.wasm` from 80.2 to 81.2 KiB, and `stratum.layout.wasm` from 54.1 to 54.2 KiB.

## [0.3.0] - 2027-01-01

Edges find new paths while someone drags a node, and nothing else moves. Labels are much faster in large graphs, and JS has a way to lay out a graph without copying it.

### Added

- New paths for edges while someone moves nodes, and no node moves: `routeEdges()` and `routeReactFlow()` in JS, `route_edges()` and `route_react_flow()` in Python, and `stratum_core.route_paths()` in Blood. Edges go around nodes and groups, use ports, and get a place for their label. With `previous`, edges that still fit stay the same. Edges that would share a line run side by side, 8 px apart, or closer where there is less room. The C library has `stratum_route_fixed`.
- `createGraph()` in JS: a graph in the memory of the engine. You write sizes and edges there and read the result there, so nothing is copied. A result stays until the next `layout()` of the same graph. Groups are not supported yet.
- `initStratum({ variant: "layout" })` in JS loads the smallest WASM file, `stratum.layout.wasm`: 54.1 KiB gzipped. It has every layout, but not `routeEdges()` and `routeReactFlow()`.
- The C library has `stratum_place_layout_labels`, which places labels from the arrays of a layout.

### Changed

- With the new paths, `stratum.wasm` grows from 54.8 to 64.0 KiB gzipped, and `stratum.fast.wasm` from 73.1 to 80.2 KiB.
- The label of an edge into or out of a group stays on its line where it can: outside the group if it fits there, or else inside, below the title. Before, it could end up away from its line. Only labels of such edges move. All other positions stay the same.
- Placing edge labels is much faster in large graphs, because a label only looks at the nodes and labels near it. In random graphs with 10,000 nodes, `layout()` in JS takes 50 to 114 ms instead of 387 to 1,120 ms. It gains less if many labeled edges connect the same two nodes.
- `layout()` and `reactFlow()` in JS, and `layout()` and `layout_compound()` in Python, do less work to convert your data. For 1,000 nodes with labels, the time outside the engine goes down by about a third in JS and 45% in Python. Ports and groups are faster in Python too. Without labels, `layout()` changes little.
- Layouts take 2 to 10% less time in Blood.
- Built with Blood 0.0.30.
- If the WASM engine crashes, for example because there is no memory left, the next call starts a new one. A graph from `createGraph()` is lost then, and says so.

## [0.2.4] - 2026-12-30

Blood places edge labels and draws SVGs itself, and Python and JS use the same code. Layouts with labels are faster in Python. Positions in Python and JS do not change.

### Added

- Edge labels get their place in Blood too: `stratum_core.layout()` returns them in `labels`. The C library has `stratum_place_labels` for this.
- SVG export in Blood: `stratum_core.to_svg()` draws the result of `layout()`, with groups, ports, labels, themes and your own colors. The C library has `stratum_to_svg`. It is not in the WASM files.

### Changed

- Edge labels in JS are placed by the Blood core too, so all languages use the same code. This adds about 2 KB to the download: `stratum.wasm` is now 54.8 KiB gzipped, and `stratum.fast.wasm` 73.1 KiB. Positions do not change.
- Edge labels in Python are placed by the Blood core, which is 3 to 9 times faster for whole layouts with labels. Positions do not change.
- `stratum_core.layout()` with labels gives a `width` and `height` that hold every label. If a label is too far to the left or top, it moves the whole drawing, as Python and JS do.
- `to_svg()` in Python and `stratum layout --svg` use the same Blood code. The CLI grows to 0.6 MB for it. Python gives the same SVG as before, 2 to 3 times faster. In SVGs of the CLI, node names are slightly less bold, and a few numbers differ by 0.1 because they are rounded as in Python.
- The packages of the CLI and the native benchmark say what they need, such as files and the terminal, but no network.

## [0.2.3] - 2026-12-29

SVG exports show their arrowheads and curves, and take your own colors. Blood gets a simple `layout()`, and `stratum.wasm` is smaller. Positions do not change.

### Added

- `to_svg()` takes your own colors in Python: `theme={"base": "light", "edge": "#7c3aed"}`. Colors you leave out come from `base`.
- `stratum_core.layout()` for Blood returns the whole result and prepares its own memory. Groups, labels, ports, constraints and the previous layout are optional arguments, and an input that does not fit fails with a `LayoutError`.
- Results of `layout()` and `layout_compound()` in Python have `edge_routing`, so `to_svg()` knows how to draw the edges.

### Fixed

- `to_svg()` and `stratum layout --svg` draw edges to the borders of their nodes. Arrowheads were hidden behind nodes for edges without ports.
- `to_svg()` and `stratum layout --svg` draw `SPLINES` as curves. They were straight pieces between the control points.

### Changed

- Built with Blood 0.0.26. `stratum.wasm` shrinks from 54.2 to 51.2 KiB gzipped, and `stratum.fast.wasm` grows from 67.4 to 69.5 KiB.

## [0.2.2] - 2026-12-29

Labels, ports and self-loops now work in graphs with containers, and `stratum-layout` loads in the dev server of Vite 8. Vite 5 to 7 need one line in their config.

Two things to know when you update: graphs with containers that have self-loops, labels or ports get a new layout, and `reactFlow()` no longer uses `measured` as the smallest size of a container.

### Added

- Edge labels in graphs with containers, in Python, JS, `reactFlow()`, `stratum-layout/dagre` and `stratum-layout/elk`. Layer gaps and containers grow to hold them, and labels cover no node, container or other label. The C library has `stratum_layout_compound_ex` for this.
- Ports in graphs with containers, in Python, JS, `reactFlow()` and `stratum-layout/elk`. Edges start and end right at their ports, also at those of containers, and go around their own node when a port faces the other way.
- `elk_json()` in Python takes port ids in `sources` and `targets`, as `stratum-layout/elk` does.
- A [React Flow guide](docs/react-flow.md) with a full example. The TypeScript types of `reactFlow()` have the fields it adds, and `groupPadding` and `groupHeaderHeight`.

### Fixed

- A label that fits exactly between two others stays there. A rounding error could move it far from its line.
- `stratum-layout/elk` and `elk_json()` read port sides from `properties` too, as elkjs does and Langflow writes them. They were all placed on the right. A port without a side is now placed where its edges arrive or leave.
- Self-loops in graphs with containers have their own room, as in flat graphs: above the node for `RIGHT` and `LEFT`, and on its right for `DOWN` and `UP`. They were squeezed between the other edges, and flat without padding. Their labels sit next to them, inside the container. `POLYLINE` and `SPLINES` now draw them too.
- The self-loop of a node without a size no longer goes around it, through its neighbors.
- Nodes and edges from `reactFlow()` and `react_flow()` can be laid out again. Containers no longer keep the size of the layout before, ports keep their `offset` and other fields, and old bends, end points and label places are removed from edges that have none in the new layout.
- `initStratum()` finds its WASM file in the dev server of Vite 8. It failed with a 404. Vite 5 to 7 need one line in their config, which is in the README.

### Changed

- Built with Blood 0.0.25.
- `stratum.wasm` shrinks from 56.8 to 54.2 KiB gzipped and `stratum.fast.wasm` from 69.4 to 67.4 KiB, also with the new labels, ports and self-loops. The build runs Binaryen now.
- Code that loads the `.wasm` file directly can no longer call `stratum_layout_wasm` or `stratum_layout_compound_wasm`: use `stratum_layout_ex` and `stratum_layout_compound_ex_wasm`. `stratum_max_bends` no longer has the `parallel` argument.
- `reactFlow()` and `react_flow()` do not read `measured` of a container. Set its smallest size with `width` and `height`, or `style`.
- Layouts are the same as in 0.2.1, except for graphs with containers that have self-loops, labels or ports, and labels that fit exactly between two others.

## [0.2.1] - 2026-12-28

### Fixed

- `stratum-layout/dagre` and `stratum-layout/elk` start and end edges on the borders of nodes, instead of in the middle of the nodes, which could hide arrowheads.
- `stratum-layout/dagre` makes room for edge labels with a `width` or `height`, and gives their center in `x` and `y`.
- Edge labels between the same two layers are placed together, in the order of their lines, in Python and JS. The labels of two-way edges could end up on each other's line. Label positions differ from 0.2.0.
- `stratum-layout/dagre` gives every edge at least three points, as dagre does, and `setEdge` without a label keeps the one the edge has.
- `stratum-layout/elk` takes graphs that contain functions, such as React Flow nodes with handlers in `data`.

### Changed

- The docs call `stratum-layout/dagre` and `stratum-layout/elk` compatible APIs for common graphs, not drop-in replacements. The migration guide starts with a table of what works, and lists what does not carry over yet, such as `minlen`, `weight`, some `Graph` methods, and edge labels in graphs with containers.

## [0.2.0.post1] - 2026-12-27

### Changed

- The PyPI page has its own README, only about Python. This is a Python-only release, with the same code as 0.2.0.

## [0.2.0] - 2026-12-27

### Added

- Edges between nested containers get full orthogonal routes, around unrelated nodes and containers, in Python and JS ([#1](https://github.com/tanishq-kumar/stratum/issues/1)).
- Layer gaps grow to fit edge labels. JS places labels too, at the same positions as Python ([#4](https://github.com/tanishq-kumar/stratum/issues/4)).
- Nodes are ordered by the ports their edges use, so edges between ports cross less, in Python and JS ([#2](https://github.com/tanishq-kumar/stratum/issues/2)).
- `previous` in Python and JS takes the last layout, and keeps the order of nodes in a layer after a small edit ([#5](https://github.com/tanishq-kumar/stratum/issues/5)).
- `layoutCompoundRoutedBuffers` in JS, for nested graphs with edge routes in typed arrays.

### Changed

- `network_simplex` layering now runs a full network simplex, which gives shorter edges. It is skipped when the layers are already the best possible. Large graphs can take longer than in 0.1.2: `transformer-x64` goes from 11.7 to 22.5 ms.
- The crossing search tries more starting orders.
- Graphs with very wide layers are laid out faster: 500,000 nodes in 100 layers take 1.0 s instead of 2.3 s.
- Two nodes with the same id are now an error in Python and JS. Sizes that are negative or not finite come back as 0.
- Node positions and routes can differ from 0.1.2 for the same graph.
- `stratum.wasm` grows from 51.2 to 56.8 KiB gzipped, for the new routing, layering, ports, self-loops and stable order.
- The WebAssembly files hold only the functions the JS package calls. `stratum_layout_flat`, `stratum_layout_constrained`, `stratum_layout_compound_routed`, `stratum_layout_parallel` and `stratum_bench_layout` are now only in the C library.

### Fixed

- Edges no longer pass through nodes they do not belong to, including long edges on graphs over 2,048 nodes ([#3](https://github.com/tanishq-kumar/stratum/issues/3)).
- Edges start and end right at their ports, and orthogonal ones have no slanted parts any more, in Python and JS.
- Edges that go against a `FIRST` or `LAST` constraint, or join two nodes with the same one, no longer pass through other nodes.
- Self-loops stay inside the drawing and keep off the nodes next to them.
- `stratum-layout/elk` returns edge points relative to the container that holds both ends, and names it in `edge.container` ([#22](https://github.com/tanishq-kumar/stratum/issues/22)).

## [0.1.2] - 2026-12-26

### Changed

- The C and WebAssembly exports are now in their own Blood package, `stratum_ffi`. Blood projects can add `stratum_core` without approving foreign functions or callbacks.
- `stratum_core` moved from `packages/core` to `packages/stratum_core`, so `blood pkg add` no longer needs `--name`.
- The README has larger images for phones.

### Fixed

- The README commands for downloading the CLI and adding the Blood package now work.

## [0.1.1] - 2026-12-26

The first version on npm and PyPI. The layout engine is the same as in 0.1.0.

### Changed

- The npm package is named `stratum-layout`, because npm does not accept `strtm`. Install it with `npm install stratum-layout` and import from `stratum-layout`, `stratum-layout/elk` or `stratum-layout/dagre`. The Python package is still `pip install strtm`.

## [0.1.0] - 2026-12-26

### Added

#### Blood Core (`stratum_core`)
- Modular 5-phase Sugiyama layered graph layout engine compiled from one Blood core (`packages/core/`) with minimal capability declaration (`caps: [.Scheduler]`).
- **P1 Cycle Breaking**: Iterative 3-color DFS (stack-safe on 100k+ chains).
- **P2 Layer Assignment**: Kahn longest-path with source pull-down, Network Simplex tight-span refinement, and zero-allocation `FIRST` / `LAST` layer pinning constraints.
- **Long-Edge Dummy Splitting**: Obstacle-free multi-segment dummy corridors with bounded mega-graph expansion.
- **P3 Crossing Minimization**: Two-sided barycenter sweeps, exact adjacent-swap transpose post-pass, and zero-allocation multi-seed best-of-2 selection.
- **P4 Coordinate Assignment**: Balanced simple placement and 4-pass Brandes-Kopf alignment/compaction/legalization across all 4 directions (`RIGHT`, `LEFT`, `DOWN`, `UP`).
- **P5 Edge Routing**: Orthogonal channel routing, polylines, cubic Bezier splines, concentric exterior self-loop arches, and parallel/antiparallel multi-edge lane separation.
- **Hierarchical Compound Layout**: Native bottom-up container sizing (`group_padding`, `group_header_height`) and LCA cross-container edge lifting.
- **Structured Concurrency & Reuse**: Flat Union-Find connected components with `std.tasks.par_map` and `@budget(max_heap_allocs: 0)` verified workspace reuse.
- **Input Sanitization**: Defends against `NaN`, `Inf`, and negative node dimensions, padding, and spacing across all targets.
- **C-ABI & WebAssembly Exports**: Direct C11 shared library (`libstratum.so` / `.dylib` / `.dll` + `stratum.h`) and zero-import `wasm32` (`stratum.wasm` / `stratum.fast.wasm`).

#### JS / TypeScript WebAssembly SDK (`strtm`)
- Zero-import WebAssembly builds: `stratum.wasm` (`51.2 KiB` gzipped `--opt z`) and `stratum.fast.wasm` (`70.4 KiB` gzipped `--opt 3`) with persistent linear-memory scratch arena and OOM guards.
- Idempotent `initStratum()`, zero-copy-style TypedArray `layoutBuffers()`, `layout()`, `layoutCompound()`, `reactFlow()` / `fromXyflow()` (with `parentId` compound containers and explicit `ports` / `sourceHandle` / `targetHandle`), and `jsonCanvas()`.
- Optional zero-dependency drop-in compatibility entrypoints: `strtm/elk` (`ELK` / `elkLayout`) and `strtm/dagre` (`graphlib.Graph` / `dagre.layout`).
- Full TypeScript definitions (`index.d.ts`, `elk.d.ts`, `dagre.d.ts`).

#### Python SDK (`strtm`)
- Zero-copy PEP 3118 `layout_buffers()` (with optional `constraints` buffer) and fast C-backed `layout()` / `layout_compound()`.
- Explicit node `PortSpec` / `PortSide` anchors, collision-free `EdgeLabelBox` placement, `LayerConstraint` (`FIRST` / `LAST`), and standalone SVG exporter (`to_svg`, `"blood" | "dark" | "light"` themes).
- Ecosystem adapters: `react_flow` / `from_xyflow`, `json_canvas`, `elk_json`, `from_dot` / `to_dot` / `dot_layout`, `from_networkx`, `from_onnx`, `from_pytorch_fx`, and `to_mermaid` (with newline injection sanitization).

#### Native Blood CLI (`stratum`)
- Standalone native binary (about `0.5 MB`) with `version`, `bench`, and `layout` commands (`-o`, `--svg`, `--direction`, `--layering`, `--placement`, `--routing`).
- XML-escaped SVG output, 64 MiB stdin and 500k bench node safety caps, strict edge node validation, and non-zero exit codes on invalid usage.

#### Benchmarks & Verification
- Native Blood & Python vs `py-layerd` (`benchmarks/README.md`), JS/WASM drop-in & LLM-scale up to 1M ops (`benchmarks/BENCHMARK_JS_WASM.md`), and Pareto layout quality vs `elkjs` / `dagre` (`benchmarks/BENCHMARK_QUALITY.md`).
- 29 Blood tests (including 6 `std.Tape` property-based suites), 44 Python tests, and 18 JS/WASM tests.
- Ready-made Python wheels, CLI and C library for Linux (glibc 2.28 or newer) and Windows on `x86_64` and `arm64`, and for macOS 15 or newer on Apple silicon.
