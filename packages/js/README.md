# stratum-layout

Fast layered graph layout for JavaScript and TypeScript, compiled from [Blood](https://github.com/anomalyco/blood) to WebAssembly. Works in browsers, Node, Bun and Deno, with no dependencies.

**[See the live demo](https://tanishq-kumar.github.io/stratum/)**: edit graphs and watch them lay out in your browser.

```bash
npm install stratum-layout
```

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();
const { nodes, edges } = layout(
  [
    { id: "a", width: 120, height: 40 },
    { id: "b", width: 120, height: 40 },
  ],
  [{ source: "a", target: "b" }],
  { direction: "RIGHT" },
);
```

Edges come back with their bends, and go around the nodes in between.

## React Flow

`reactFlow()` takes your nodes and edges and returns copies with positions. A complete component, with a group:

```jsx
import { Position, ReactFlow } from "@xyflow/react";
import { initStratum, reactFlow } from "stratum-layout";
import "@xyflow/react/dist/style.css";

await initStratum(); // once, before the first layout

const size = { width: 140, height: 40 };
const start = [
  { id: "ask", data: { label: "ask" }, ...size },
  { id: "tools", type: "group", data: {} },
  { id: "search", parentId: "tools", data: { label: "search" }, ...size },
  { id: "read", parentId: "tools", data: { label: "read" }, ...size },
  { id: "answer", data: { label: "answer" }, ...size },
].map((n) => ({ position: { x: 0, y: 0 }, sourcePosition: Position.Right, targetPosition: Position.Left, ...n }));

const connect = (source, target) => ({ id: `${source}-${target}`, source, target });
const { nodes, edges } = reactFlow(
  start,
  [connect("ask", "search"), connect("search", "read"), connect("read", "answer")],
  { direction: "RIGHT", spacingBetweenLayers: 40 },
);

// A group gets the size that fits its nodes
const drawn = nodes.map((n) => (n.type === "group" ? { ...n, style: { ...n.style, ...n.measured } } : n));

export default function App() {
  return (
    <div style={{ height: "100vh" }}>
      <ReactFlow defaultNodes={drawn} defaultEdges={edges} fitView />
    </div>
  );
}
```

React Flow draws its own edges here. The [React Flow guide](https://github.com/tanishq-kumar/stratum/blob/main/docs/react-flow.md) shows how to draw Stratum's routes, with ports and labels.

## Labels, ports and small edits

```js
const first = layout(
  [
    { id: "a", width: 120, height: 40, ports: [{ id: "out", side: "EAST" }] },
    { id: "b", width: 120, height: 40 },
  ],
  [{ source: "a", target: "b", sourcePort: "out", label: "yes" }],
  { direction: "RIGHT" },
);
first.edges[0].labelPosition; // { x, y, width, height, cx, cy }

// After an edit, pass the last result so the other nodes keep their order
const next = layout(editedNodes, editedEdges, { direction: "RIGHT", previous: first });
```

- **Labels** get their own space between layers.
- **Ports** set where an edge attaches, and help decide the order of nodes.
- **Constraints**: `layerConstraint: "FIRST"` or `"LAST"` pins a node to the first or last layer.

Constraints and `previous` only work in flat graphs so far. With containers they are ignored.

## When someone moves a node

`routeEdges()` finds new paths for the edges, and leaves every node where it is:

```js
let routed = routeEdges(nodes, edges, { direction: "RIGHT" });

// Someone moved a node. Edges that still fit stay the same objects.
routed = routeEdges(movedNodes, edges, { direction: "RIGHT", previous: routed });
routed.edges[0]; // { id, source, target, sourcePoint, bends, targetPoint, labelPosition }
```

Nodes need `x`, `y`, `width` and `height`, and can have `ports` and a `parentId`. All positions are absolute, also in groups. `routeReactFlow()` does the same for the nodes and edges of React Flow: see the [React Flow guide](https://github.com/tanishq-kumar/stratum/blob/main/docs/react-flow.md#new-paths-while-someone-drags-a-node).

| Option | Default | |
| --- | --- | --- |
| `previous` | | the last result, or its edges |
| `direction` | `"RIGHT"` | where most edges go |
| `spacingEdgeNode` | `10` | the space around nodes, where there is room |
| `flowOnly` | `false` | ends without a port only use the sides that fit `direction` |
| `dragging` | `false` | for every step of a drag, so that each call takes about the same time |

With `dragging`, a difficult edge may cross a node for a moment. The first call without it, when the drag ends, puts that right. `routeReactFlow()` sets it for you.

Edges that would share a line run side by side, 8 px apart, or closer where there is less room. Edges from the same point stay together until they split. In very narrow or crowded places, edges can still share a part of a line. If nodes lie on top of each other, some edges have to cross a node. Graphs with many nodes on top of each other take longer.

A step of a drag takes 0.6 ms for 300 nodes and 1.4 ms for 1,000. [All numbers](https://github.com/tanishq-kumar/stratum/blob/main/docs/react-flow.md#how-fast-it-is)

## Common mistakes

- **"Stratum WASM is not initialized"**: call `await initStratum()` once before the first layout. After that, layouts are synchronous.
- **The WASM file is not found (404) in the dev server of Vite 5, 6 or 7**: add this to `vite.config.js`:

  ```js
  export default defineConfig({ optimizeDeps: { exclude: ["stratum-layout"] } });
  ```

- **Groups are ignored**: `layout()` is for flat graphs. Use `reactFlow()` or `layoutCompound()` for nodes with a `parentId`.
- **Nodes overlap**: give each node its real `width` and `height`. Without them, `layout()` uses 100 by 40, and `reactFlow()` uses 150 by 50 for nodes that React Flow has not measured yet.

## When not to use it

Stratum is for graphs with a direction, such as workflows, pipelines and dependencies. Layered is its only layout algorithm today, so it has no force, radial or circular layouts yet. It also does not draw anything: you do that, for example with React Flow.

## More ways to use it

- `layoutCompound()` lays out nested graphs, with routes for edges between containers and room for edge labels.
- `stratum-layout/elk` and `stratum-layout/dagre` are compatible with the `elkjs` and `dagre` APIs for common graphs. The [migration guide](https://github.com/tanishq-kumar/stratum/blob/main/docs/drop-in-migration.md) shows what works and what does not yet.
- `createGraph()` keeps a graph in the memory of the engine, so nothing is copied. [How to use it](https://github.com/tanishq-kumar/stratum/blob/main/docs/data-conversion.md#no-copy-in-javascript)
- `layoutBuffers()` takes typed arrays, for very large graphs. [What it saves](https://github.com/tanishq-kumar/stratum/blob/main/docs/data-conversion.md)
- `initStratum({ variant: "fast" })` loads a faster build: 80.7 KiB gzipped, instead of 67.0 KiB.
- `initStratum({ variant: "layout" })` loads the smallest build: 57.1 KiB gzipped. It has every layout, but not `routeEdges()` and `routeReactFlow()`.

Docs and benchmarks: [github.com/tanishq-kumar/stratum](https://github.com/tanishq-kumar/stratum)
