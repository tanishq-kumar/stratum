# Migration Guide (`elkjs`, `dagre`, React Flow)

`stratum-layout` ships two optional, zero-dependency compatibility entrypoints (`stratum-layout/elk` and `stratum-layout/dagre`) plus a first-class React Flow adapter (`reactFlow`), all powered by the same `64.0 KiB` gzipped Blood WebAssembly core.

```bash
npm install stratum-layout
```

---

## Does it fit your app?

Stratum has compatible APIs for common graphs, not a full copy of `elkjs` or `dagre`. It is a different engine, so the drawing will not be identical.

| Your app | Does changing the import work? |
|---|---|
| Lays out a flat graph and reads `x` and `y` | Yes |
| Also draws edge points and edge labels | Yes |
| Has containers or subgraphs | Boxes, edges, edge labels and ports work |
| Sets `minlen`, `weight` or `labelpos` in `dagre` | It runs, but they are ignored |
| Edits or searches the graph with `dagre`'s `Graph` methods | Only with the methods listed below |
| Uses an ELK algorithm other than `layered`, or `cytoscape-elk` | No |

Each section below ends with the differences to know. If something else breaks, please [open an issue](https://github.com/tanishq-kumar/stratum/issues).

---

## 1. Migrating from `elkjs` -> `stratum-layout/elk`

Change one import line:

```diff
- import ELK from "elkjs/lib/elk.bundled.js";
+ import ELK from "stratum-layout/elk";

const elk = new ELK();
const laidOut = await elk.layout({
  id: "root",
  layoutOptions: {
    "elk.direction": "RIGHT",
    "elk.layered.layering.strategy": "NETWORK_SIMPLEX",
    "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
    "elk.spacing.nodeNode": "25",
    "elk.layered.spacing.nodeNodeBetweenLayers": "40",
  },
  children: [
    { id: "a", width: 120, height: 44, ports: [{ id: "p1", layoutOptions: { "elk.port.side": "EAST" } }] },
    { id: "b", width: 120, height: 44, ports: [{ id: "p2", layoutOptions: { "elk.port.side": "WEST" } }] },
  ],
  edges: [{ id: "e1", sources: ["p1"], targets: ["p2"] }],
});
```

### What works out of the box
- **Auto-initialization**: `await elk.layout(...)` initializes WASM automatically on the first call (idempotent on subsequent calls). For synchronous calls after initialization, use `elkLayout(graph, options)`.
- **Options** (both `elk.*` and `org.eclipse.elk.*` prefixes, plus `new ELK({ defaultLayoutOptions })`):
  - `direction` (`RIGHT`, `LEFT`, `DOWN`, `UP`)
  - `edgeRouting` (`ORTHOGONAL`, `POLYLINE`, `SPLINES`)
  - `spacing.nodeNode`, `layered.spacing.nodeNodeBetweenLayers`, `padding`
  - `layered.layering.strategy` (`NETWORK_SIMPLEX`, `LONGEST_PATH`)
  - `layered.nodePlacement.strategy` (`BRANDES_KOEPF`, `SIMPLE`)
  - `layered.thoroughness`
- **Ports & sections**: Resolves port-ID `sources`/`targets`, reads port sides from `layoutOptions` or `properties`, sets relative `port.x`/`port.y`, and emits `edge.sections` (`startPoint`, `bendPoints`, `endPoint`).
- **Compound containers**: Recursively lays out nested `children` with relative coordinates, and routes edges across container borders around unrelated nodes and containers (with `ORTHOGONAL` routing).

### Differences to know
- Stratum implements the **layered (Sugiyama)** algorithm (`elk.algorithm = "layered"`). Non-layered ELK algorithms (`force`, `stress`, `radial`, `mrtree`) are not supported.
- Containers are always laid out together with their children, as with ELK's `INCLUDE_CHILDREN`. Points in `edge.sections` are relative to the innermost container that holds both ends, and so are edge labels. `edge.container` names it.
- `layout()` returns a new graph and leaves yours as it is. elkjs writes into the graph you pass in, so code that reads positions from its input, such as `cytoscape-elk`, has to read the result instead.
- In graphs with containers, `POLYLINE` and `SPLINES` edges can cross other nodes.
- With `POLYLINE` and `SPLINES`, an edge can start or end on any side of a node.
- Only the first label of an edge is placed. `elk.padding` uses its largest side for all four, and fixed port positions are ignored.
- A port side is always used, even without `elk.portConstraints`. Ports on the left and right are placed from top to bottom, and on the top and bottom from left to right. With `FIXED_ORDER`, ELK goes clockwise, so its left and bottom ports are the other way around.
- A node without a size is 100 x 40. It is 0 x 0 in elkjs.

---

## 2. Migrating from `dagre` / `@dagrejs/dagre` -> `stratum-layout/dagre`

Swap the import and call `await dagre.initStratum()` once at app startup:

```diff
- import dagre from "@dagrejs/dagre";
+ import dagre from "stratum-layout/dagre";

+ await dagre.initStratum(); // once at startup (idempotent)

const g = new dagre.graphlib.Graph();
g.setGraph({ rankdir: "LR", nodesep: 20, ranksep: 40, ranker: "network-simplex" });
g.setDefaultEdgeLabel(() => ({}));
g.setNode("a", { width: 120, height: 44 });
g.setNode("b", { width: 120, height: 44 });
g.setEdge("a", "b");

dagre.layout(g);
// g.node("a") -> { width: 120, height: 44, x: <centerX>, y: <centerY> }
// g.edge("a", "b").points -> [{ x, y }, ...], from border to border
```

### What works out of the box
- Clean-room `graphlib.Graph` (`directed`, `multigraph`, `compound`, `setGraph`, `setNode`, `node`, `hasNode`, `removeNode`, `nodes`, `nodeCount`, `setEdge`, `edge`, `edges`, `edgeCount`, `setParent`, `parent`, `children`).
- Exact dagre coordinate convention: **`node.x` and `node.y` are center-origin**, so existing React Flow snippets doing `x: node.x - width / 2` keep working unchanged.
- `rankdir` (`TB`, `BT`, `LR`, `RL`), `nodesep`, `ranksep`, `marginx`, `marginy`, and `ranker` (`network-simplex`, `longest-path`).
- Edge labels: an edge label with a `width` or `height` gets room between the layers, and the center of the label in `x` and `y`.
- Handles 10k–100k+ node graphs without stack overflows.

### Differences to know
- Without a `ranker`, layers come from the longest path, which is faster. `dagre` uses `network-simplex`: set it to get the same method.
- `minlen` and `weight` on edges are ignored, and so are `edgesep`, `align` and `acyclicer`.
- Edge labels are placed on their line where there is room. `labelpos` and `labeloffset` are ignored.
- Edges have mostly right-angled bends, and edges on the same side of a node meet in one point. dagre gives points for a curve, and spreads them.
- `Graph` has the methods listed above. Others, such as `removeEdge`, `hasEdge`, `successors`, `predecessors`, `inEdges`, `outEdges` and `setPath`, are missing, and so is `graphlib.alg`.

---

## 3. Direct React Flow / xyflow Migration (Recommended)

If your app only uses `dagre` or `elkjs` inside a `getLayoutedElements(nodes, edges)` helper for React Flow, you can delete the helper completely and call `reactFlow()` directly:

```ts
import { initStratum, reactFlow } from "stratum-layout";

await initStratum();

const { nodes, edges } = reactFlow(rfNodes, rfEdges, {
  direction: "RIGHT",
  layering: "network_simplex",
  nodePlacement: "brandes_koepf",
});
```

- Automatically reads `measured` -> `width`/`height` -> `style` -> defaults. For containers `measured` is not read, so they can shrink.
- Automatically runs native Blood compound layout when any node has `parentId`.
- Resolves explicit `ports` and `sourceHandle`/`targetHandle` into `edge.sourcePoint` / `edge.targetPoint` and `edge.bendPoints`. The [React Flow guide](react-flow.md) shows how to draw them.
