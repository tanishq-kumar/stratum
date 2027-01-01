<p align="center"><img src="https://raw.githubusercontent.com/tanishq-kumar/stratum/v0.2.4/docs/media/logo.gif" width="800" alt="Stratum"></p>

# strtm

Fast layered graph layout for Python, written in [Blood](https://github.com/anomalyco/blood). It has no Python dependencies.

**[See the live demo](https://tanishq-kumar.github.io/stratum/)**: edit graphs and watch them lay out in your browser.

```bash
pip install strtm
```

The package is called `strtm`, and you import it as `stratum`:

```python
import stratum

out = stratum.layout(
    [
        {"id": "a", "width": 120, "height": 40},
        {"id": "b", "width": 120, "height": 40},
    ],
    [{"source": "a", "target": "b"}],
    direction="RIGHT",
)
out["nodes"]  # each node with its x and y
out["edges"]  # each edge with its bends
```

Edges go around the nodes in between.

## Labels, ports and small edits

```python
first = stratum.layout(
    [
        {"id": "a", "width": 120, "height": 40, "ports": [{"id": "out", "side": "EAST"}]},
        {"id": "b", "width": 120, "height": 40},
    ],
    [{"source": "a", "target": "b", "source_port": "out", "label": "yes"}],
    direction="RIGHT",
)

# After an edit, pass the last result so the other nodes keep their order
nodes = [{"id": id, "width": 120, "height": 40} for id in "abc"]
edges = [{"source": "a", "target": "b"}, {"source": "a", "target": "c"}]
second = stratum.layout(nodes, edges, direction="RIGHT", previous=first)
```

- **Labels** get their own space between layers.
- **Ports** set where an edge attaches, and help decide the order of nodes.
- **Constraints**: `"layer_constraint": "FIRST"` or `"LAST"` pins a node to the first or last layer.

Constraints and `previous` only work in flat graphs so far. With containers they are ignored.

## When someone moves a node

`route_edges()` finds new paths for the edges, and leaves every node where it is:

```python
nodes = second["nodes"]
paths = stratum.route_edges(nodes, edges, previous=second)

nodes[2]["y"] += 60  # someone moved a node
paths = stratum.route_edges(nodes, edges, previous=paths)
paths[0]["source_point"], paths[0]["bends"], paths[0]["target_point"]
```

Edges that still fit stay the same. All positions are absolute, also in groups (`parent_id`). `route_react_flow()` does the same for React Flow nodes and edges. With `dragging=True`, each call takes about the same time, but a difficult edge may cross a node until the first call without it.

Edges that would share a line run side by side, 8 px apart, or closer where there is less room. Edges from the same point stay together until they split. In very narrow or crowded places, edges can still share a part of a line. If nodes lie on top of each other, some edges have to cross a node.

With `dragging=True`, a step of a drag takes 1.2 ms for 300 nodes and 4.6 ms for 1,000, on an Intel i5-11300H.

## Large graphs

`layout_buffers()` takes typed arrays and skips the dictionaries:

```python
from array import array

result = stratum.layout_buffers(
    array("d", [100.0] * 10_000),  # widths
    array("d", [40.0] * 10_000),  # heights
    array("I", range(9_999)),  # edge sources
    array("I", range(1, 10_000)),  # edge targets
)
```

## Works with

| From | Use |
|---|---|
| React Flow | `react_flow(nodes, edges)`, `route_react_flow(nodes, edges)` |
| JSON Canvas (Obsidian) | `json_canvas(canvas)` |
| ELK JSON | `elk_json(graph)` |
| Graphviz DOT | `dot_layout(text)`, `to_dot(nodes, edges)` |
| NetworkX | `from_networkx(graph)` |
| ONNX | `from_onnx(model_or_path)` |
| PyTorch FX | `from_pytorch_fx(graph_module)` |
| Mermaid | `to_mermaid(nodes, edges)` |
| SVG | `to_svg(out, theme="blood")`, or `"dark"` and `"light"`, or [your own colors](#your-own-colors-in-an-svg) |

`layout_compound()` lays out nested graphs, with routes for edges between containers and room for edge labels.

### Your own colors in an SVG

`base` is the theme to start from, and every other key replaces one color:

```python
stratum.to_svg(out, theme={"base": "light", "node_stroke": "#7c3aed", "edge": "#7c3aed"})
```

The colors are `bg`, `node_fill`, `node_stroke`, `node_text`, `group_fill`, `group_stroke`, `edge`, `port`, `label_bg` and `label_text`.

## Requirements

Python 3.11 or newer, on Linux (x86-64, arm64), macOS 15 or newer (Apple silicon) or Windows (x86-64, arm64).

Docs and benchmarks: [github.com/tanishq-kumar/stratum](https://github.com/tanishq-kumar/stratum)
