# stratum-layout

Fast layered graph layout for JavaScript and TypeScript, compiled from [Blood](https://github.com/anomalyco/blood) to WebAssembly. Works in browsers, Node, Bun and Deno, with no dependencies.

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

- `reactFlow()` lays out React Flow nodes and edges.
- `stratum-layout/elk` and `stratum-layout/dagre` follow the `elkjs` and `dagre` APIs.
- `layoutBuffers()` takes typed arrays, for very large graphs.

Docs and benchmarks: [github.com/tanishq-kumar/stratum](https://github.com/tanishq-kumar/stratum)
