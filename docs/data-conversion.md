# Data Conversion (Marshalling)

The engine works on plain arrays of numbers. Your graph is usually a list of objects in JavaScript, or of dicts in Python. Turning one into the other, and the result back, is called marshalling. It is part of every `layout()` call, and this page shows what it costs.

In JavaScript, [`createGraph()`](#no-copy-in-javascript) skips it: your graph is in the memory of the engine from the start, and so is the result.

## What it costs

The time of one call that is spent outside the engine, and its share of the whole call. These numbers are from v0.2.4, and `layout()` does less work now:

| Nodes | JS, objects | JS, typed arrays | Python, dicts |
|---:|---:|---:|---:|
| 30 | 0.01 ms (19%) | 0.01 ms (13%) | 0.06 ms (74%) |
| 300 | 0.08 ms (3%) | 0.02 ms (1%) | 0.8 ms (29%) |
| 1,000 | 0.3 ms (10%) | 0.03 ms (1%) | 3.3 ms (69%) |
| 10,000 | 2.2 ms (19%) | 0.09 ms (1%) | 33 ms (76%) |

- **Python with arrays** (`layout_buffers`) spends 1 to 4% of a call outside the engine, from 300 nodes on.
- **Blood** has nothing to convert. It calls the engine directly.
- **Labels** went into the engine twice: once for the layout, and once for their places. In JavaScript that made it 0.4 ms for 300 nodes, and 1.5 ms for 1,000. Now the engine finds their places from the arrays that it has already in Python, and in JavaScript they are written straight into its memory.

These are medians on random graphs with 1.4 edges per node and the default options, on an Intel i5-11300H. JavaScript ran in Node 26 with `stratum.fast.wasm`.

## Where the time goes

1. **Names.** Edges name their nodes with text, such as `"api"`. The engine needs the number of the node.
2. **Results.** Each call builds new objects or dicts for all nodes, edges and bends.
3. **Copies, in JavaScript only.** WebAssembly has its own memory, so the numbers are copied in and out. This is the smallest part.

## Which way to use

| | Use it when | Conversion |
|---|---|---|
| `layout()`, `reactFlow()` and other functions with objects | almost always. They are the easiest, and have ids, labels and groups | names, results and copies |
| `createGraph()` in JavaScript | you lay out the same large graph again and again, or build it yourself as numbers | none |
| `layoutBuffers()` in JavaScript | you have thousands of nodes, or your data is in arrays already | copies only |
| `layout_buffers()` in Python | the same | the engine reads your arrays without a copy. Only the bends of the result are copied, once |
| `stratum_core` in Blood | your program is written in Blood | none |

### No copy in JavaScript

```js
import { initStratum, createGraph } from "stratum-layout";

await initStratum({ variant: "fast" });

const graph = createGraph(3, 2); // 3 nodes, 2 edges
graph.widths.fill(100);
graph.heights.fill(40);
graph.from.set([0, 0]); // edge e goes from node from[e]
graph.to.set([1, 2]); // to node to[e]

graph.layout({ direction: "DOWN" });
for (let i = 0; i < graph.nodeCount; i++) console.log(graph.x[i], graph.y[i]);

graph.widths[1] = 180; // change what you like, and lay it out again
graph.layout({ direction: "DOWN" });

graph.free(); // when you no longer need it
```

Three rules, because this is the memory of the engine and not your own:

1. **Take the arrays from the graph each time**, as `graph.x[i]`. If you keep `const x = graph.x`, it can be empty later: any call of the package can make the memory grow, and then the old arrays have no entries. `graph.x` always gives you the current one.
2. **A result stays until the next `layout()` of the same graph.** Other graphs and other functions do not touch it. Copy what you need for longer: `graph.x.slice()`.
3. **Call `free()`** when you are done. JavaScript does not clean up this memory for you.

`createGraph(n, m, { labels: true, ports: true, constraints: true, previous: true })` adds the arrays for these, with the names and values of the `layoutBuffers()` options. With labels, the layout leaves room for them, and `labelLo` and `labelHi` are the gap between two layers for each. Groups need `layoutCompound()`.

### Arrays in JavaScript

```js
import { initStratum, layoutBuffers } from "stratum-layout";

await initStratum({ variant: "fast" });

const widths = new Float64Array([100, 100, 100]);
const heights = new Float64Array([40, 40, 40]);
// Edge e goes from node from[e] to node to[e].
const from = new Uint32Array([0, 0]);
const to = new Uint32Array([1, 2]);

const { x, y, bendStart, bendLen, bendX, bendY } = layoutBuffers(widths, heights, from, to, { direction: "DOWN" });
for (let i = bendStart[1]; i < bendStart[1] + bendLen[1]; i++) console.log(bendX[i], bendY[i]); // the bends of edge 1
```

### Arrays in Python

```python
from array import array
import stratum

result = stratum.layout_buffers(
    array("d", [100, 100, 100]),  # widths
    array("d", [40, 40, 40]),  # heights
    array("I", [0, 0]),  # edge e goes from this node
    array("I", [1, 2]),  # to this one
    stratum.LayoutOptions(direction="DOWN"),
)
first, count = result.bend_start[1], result.bend_len[1]
print(list(zip(result.bend_x[first:first + count], result.bend_y[first:first + count])))  # the bends of edge 1
```

NumPy arrays work too, as `float64` and `uint32`. Read-only arrays are copied.
