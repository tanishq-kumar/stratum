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

With the dev server of Vite 5, 6 or 7, also add this to `vite.config.js`, so that it finds the WASM file:

```js
export default defineConfig({ optimizeDeps: { exclude: ["stratum-layout"] } });
```

## More ways to use it

- `reactFlow()` lays out React Flow nodes and edges, with containers through `parentId`. The [React Flow guide](https://github.com/tanishq-kumar/stratum/blob/main/docs/react-flow.md) has a full example with ports, routed edges and labels.
- `layoutCompound()` lays out nested graphs, with routes for edges between containers and room for edge labels.
- `stratum-layout/elk` and `stratum-layout/dagre` are compatible with the `elkjs` and `dagre` APIs for common graphs. The [migration guide](https://github.com/tanishq-kumar/stratum/blob/main/docs/drop-in-migration.md) shows what works and what does not yet.
- `layoutBuffers()` takes typed arrays, for very large graphs.
- `initStratum({ variant: "fast" })` loads a faster build: 67.4 KiB gzipped, instead of 54.2 KiB.

Docs and benchmarks: [github.com/tanishq-kumar/stratum](https://github.com/tanishq-kumar/stratum)
