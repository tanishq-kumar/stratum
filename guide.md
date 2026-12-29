# Stratum guide

Stratum is a layered (Sugiyama) graph layout engine. It takes boxes with sizes and the lines between them, and returns positions, line routes and label places. It does not draw. Version 0.2.2, MIT license.

- JavaScript and TypeScript: `npm install stratum-layout`
- Python 3.11 or newer: `pip install strtm`, then `import stratum`

Every example below was run with version 0.2.2. The JavaScript and Python versions give the same positions.

## Pick a function

| You have | JavaScript | Python |
| --- | --- | --- |
| boxes and lines, no groups | `layout()` | `stratum.layout()` |
| boxes inside groups | `layoutCompound()` | `stratum.layout_compound()` |
| React Flow nodes and edges | `reactFlow()` | `stratum.react_flow()` |
| an Obsidian .canvas file | `jsonCanvas()` | `stratum.json_canvas()` |
| thousands of boxes, as arrays of numbers | `layoutBuffers()` | `stratum.layout_buffers()` |
| a NetworkX, DOT, PyTorch FX or ONNX graph | - | `from_networkx()`, `dot_layout()`, `from_pytorch_fx()`, `from_onnx()` |
| a graph without a direction | not supported, use another library | not supported |

## Rules

- In JavaScript, call `await initStratum()` once, before the first layout. After that every call is synchronous.
- Give every box a `width` and `height` in pixels, as large as you draw it. Leave out the size of a group: it grows to fit.
- `x` and `y` are the top left corner. `layout()` and `layoutCompound()` return absolute positions, `reactFlow()` returns positions relative to the parent.
- After an edit, pass the last result as `previous`, so boxes that share a layer keep their order. It is ignored in graphs with groups, like `layerConstraint`.
- Do not guess options. These are all of them that most apps need.

## Options

| JavaScript | Python | Values | Default | What it does |
| --- | --- | --- | --- | --- |
| direction | direction | RIGHT, LEFT, DOWN, UP | RIGHT | where the graph flows to |
| spacingNodeNode | spacing_node_node | pixels | 20 | space between boxes in one layer |
| spacingBetweenLayers | spacing_node_between_layers | pixels | 20 | space between layers. labels can make it bigger |
| padding | padding | pixels | 12 | space around the whole graph |
| layering | layering | longest_path, network_simplex | longest_path | network_simplex keeps lines short, and takes longer |
| nodePlacement | node_placement | simple, brandes_koepf | simple | brandes_koepf gives straighter lines |
| edgeRouting | edge_routing | ORTHOGONAL, POLYLINE, SPLINES | ORTHOGONAL | corners, straight lines or curves |
| previous | previous | the last result | none | keeps the order of boxes after an edit. only without groups |
| groupPadding | group_padding | pixels | 24 | space inside a group |
| groupHeaderHeight | group_header_height | pixels | 28 | room for the name of a group |

On a box:

| JavaScript | Python | What it is |
| --- | --- | --- |
| id | id | the name you use in edges |
| width, height | width, height | the size of the box, in pixels |
| parentId | parent_id | the group it is in. for layoutCompound() and reactFlow() |
| layerConstraint | layer_constraint | FIRST, LAST or NONE. only without groups |
| ports | ports | a list of { id, side, offset }. side is NORTH, SOUTH, EAST or WEST |

On a line:

| JavaScript | Python | What it is |
| --- | --- | --- |
| source, target | source, target | the ids of its two boxes |
| label | label | text that gets its own room |
| sourcePort, targetPort | source_port, target_port | the ids of the ports it uses |

What you get back:

| JavaScript | Python | What it is |
| --- | --- | --- |
| nodes[].x, y | nodes[]["x"], ["y"] | the top left corner of the box |
| edges[].bends | edges[]["bends"] | the corners of the line, as [x, y] |
| edges[].sourcePoint, targetPoint | edges[]["source_point"], ["target_point"] | where the line starts and ends. there with ports, or with corners in groups |
| edges[].labelPosition | edges[]["label_position"] | the box for the label, with its center in cx and cy |
| width, height | result["width"], ["height"] | the size of the whole graph |

In Python, `react_flow()` and `json_canvas()` keep the field names of React Flow and JSON Canvas.

## Examples

### your first layout

Live: https://tanishq-kumar.github.io/stratum/guide.html#first

give every box a size, say what leads where, and you get back a place for each box and a route for each line.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const box = (id) => ({ id, width: 120, height: 36 });

const nodes = [
  box("visit"),
  box("sign up"),
  box("confirm"),
  box("log in"),
  box("welcome"),
];
const edges = [
  { source: "visit", target: "sign up" },
  { source: "visit", target: "log in" },
  { source: "sign up", target: "confirm" },
  { source: "confirm", target: "welcome" },
  { source: "log in", target: "welcome" },
];

const result = layout(nodes, edges, {
  direction: "RIGHT",
  spacingNodeNode: 24,
  spacingBetweenLayers: 40,
});

const { id, x, y } = result.nodes[1];
console.log(id, "goes to", x, y);
```

```python
import stratum

names = ["visit", "sign up", "confirm", "log in", "welcome"]
nodes = [{"id": n, "width": 120, "height": 36} for n in names]
edges = [
    {"source": "visit", "target": "sign up"},
    {"source": "visit", "target": "log in"},
    {"source": "sign up", "target": "confirm"},
    {"source": "confirm", "target": "welcome"},
    {"source": "log in", "target": "welcome"},
]

result = stratum.layout(
    nodes,
    edges,
    direction="RIGHT",
    spacing_node_node=24,
    spacing_node_between_layers=40,
)

for n in result["nodes"]:
    print(n["id"], n["x"], n["y"])
```

### a tree, from the top down

Live: https://tanishq-kumar.github.io/stratum/guide.html#tree

an org chart, a file tree, a family tree. two options make it tidy: one keeps lines short, the other puts each box in the middle of what is below it.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const reports = {
  ceo: ["product", "tech", "sales"],
  product: ["design", "research"],
  tech: ["web", "data", "infra"],
  sales: ["europe", "asia"],
};

const names = [...new Set(Object.entries(reports).flat(2))];
const nodes = names.map((id) => ({ id, width: 96, height: 34 }));
const edges = Object.entries(reports).flatMap(([boss, team]) =>
  team.map((person) => ({ source: boss, target: person })),
);

layout(nodes, edges, {
  direction: "DOWN",
  layering: "network_simplex",
  nodePlacement: "brandes_koepf",
  edgeRouting: "ORTHOGONAL",
  spacingBetweenLayers: 44,
});
```

```python
import stratum

reports = {
    "ceo": ["product", "tech", "sales"],
    "product": ["design", "research"],
    "tech": ["web", "data", "infra"],
    "sales": ["europe", "asia"],
}

names = list(dict.fromkeys(n for boss, team in reports.items() for n in [boss, *team]))
nodes = [{"id": n, "width": 96, "height": 34} for n in names]
edges = [{"source": boss, "target": n} for boss, team in reports.items() for n in team]

result = stratum.layout(
    nodes,
    edges,
    direction="DOWN",
    layering="network_simplex",
    node_placement="brandes_koepf",
    edge_routing="ORTHOGONAL",
    spacing_node_between_layers=44,
)
```

### labels, loops and ways back

Live: https://tanishq-kumar.github.io/stratum/guide.html#labels

a support ticket can go back, or repeat a step. labels get their own room, so no text lands on a box.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const steps = [
  ["new", "in work", "pick up"],
  ["in work", "in work", "retry"],
  ["in work", "testing", "try it"],
  ["testing", "in work", "still broken"],
  ["testing", "solved", "works"],
];

const nodes = ["new", "in work", "testing", "solved"].map((id) => ({
  id, width: 100, height: 56,
}));
const edges = steps.map(([source, target, label]) => ({ source, target, label }));

const result = layout(nodes, edges, {
  direction: "RIGHT", spacingNodeNode: 30, spacingBetweenLayers: 30,
});

// labelPosition has x, y, width and height, and the center in cx and cy
const { cx, cy } = result.edges[0].labelPosition;
console.log("put 'pick up' at", cx, cy);
```

```python
import stratum

steps = [
    ("new", "in work", "pick up"),
    ("in work", "in work", "retry"),
    ("in work", "testing", "try it"),
    ("testing", "in work", "still broken"),
    ("testing", "solved", "works"),
]

nodes = [
    {"id": n, "width": 100, "height": 56}
    for n in ["new", "in work", "testing", "solved"]
]
edges = [{"source": a, "target": b, "label": text} for a, b, text in steps]

result = stratum.layout(
    nodes, edges, direction="RIGHT", spacing_node_node=30, spacing_node_between_layers=30
)
print(result["edges"][0]["label_position"])
```

### boxes inside boxes

Live: https://tanishq-kumar.github.io/stratum/guide.html#groups

services inside a network, tasks inside a phase. set a parent, and the group grows to fit. leave out its size.

```js
import { initStratum, layoutCompound } from "stratum-layout";

await initStratum();

const nodes = [
  { id: "browser", width: 96, height: 36 },
  { id: "cloud" },
  { id: "api", parentId: "cloud", width: 80, height: 36 },
  { id: "worker", parentId: "cloud", width: 80, height: 36 },
  { id: "data" },
  { id: "postgres", parentId: "data", width: 96, height: 36 },
  { id: "redis", parentId: "data", width: 96, height: 36 },
];
const edges = [
  { source: "browser", target: "api" },
  { source: "api", target: "worker" },
  { source: "api", target: "redis" },
  { source: "worker", target: "postgres" },
];

layoutCompound(nodes, edges, {
  direction: "RIGHT",
  groupPadding: 20,
  groupHeaderHeight: 28,
  spacingBetweenLayers: 36,
});
```

```python
import stratum

nodes = [
    {"id": "browser", "width": 96, "height": 36},
    {"id": "cloud"},
    {"id": "api", "parent_id": "cloud", "width": 80, "height": 36},
    {"id": "worker", "parent_id": "cloud", "width": 80, "height": 36},
    {"id": "data"},
    {"id": "postgres", "parent_id": "data", "width": 96, "height": 36},
    {"id": "redis", "parent_id": "data", "width": 96, "height": 36},
]
edges = [
    {"source": "browser", "target": "api"},
    {"source": "api", "target": "worker"},
    {"source": "api", "target": "redis"},
    {"source": "worker", "target": "postgres"},
]

result = stratum.layout_compound(
    nodes,
    edges,
    direction="RIGHT",
    group_padding=20,
    group_header_height=28,
    spacing_node_between_layers=36,
)
```

### ports, for node editors

Live: https://tanishq-kumar.github.io/stratum/guide.html#ports

in a picture editor every wire plugs into its own socket. name the sockets, and lines start and end right on them.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const out = { id: "out", side: "EAST" };
const nodes = [
  { id: "photo", width: 90, height: 36, ports: [out] },
  { id: "find edges", width: 120, height: 36, ports: [{ id: "in", side: "WEST" }, out] },
  { id: "blur", width: 90, height: 36, ports: [{ id: "in", side: "WEST" }, out] },
  {
    id: "blend", width: 96, height: 60,
    // offset is in pixels from the top, or from the left for NORTH and SOUTH
    ports: [
      { id: "image", side: "WEST", offset: 16 },
      { id: "mask", side: "WEST", offset: 44 },
      out,
    ],
  },
  { id: "save", width: 80, height: 36, ports: [{ id: "in", side: "WEST" }] },
];
const wire = (source, target, targetPort) => ({
  source, target, sourcePort: "out", targetPort,
});

layout(nodes, [
  wire("photo", "blur", "in"),
  wire("photo", "find edges", "in"),
  wire("blur", "blend", "image"),
  wire("find edges", "blend", "mask"),
  wire("blend", "save", "in"),
], { direction: "RIGHT", spacingNodeNode: 30, spacingBetweenLayers: 40 });
```

```python
import stratum

out = {"id": "out", "side": "EAST"}
into = {"id": "in", "side": "WEST"}
nodes = [
    {"id": "photo", "width": 90, "height": 36, "ports": [out]},
    {"id": "find edges", "width": 120, "height": 36, "ports": [into, out]},
    {"id": "blur", "width": 90, "height": 36, "ports": [into, out]},
    {
        "id": "blend", "width": 96, "height": 60,
        "ports": [
            {"id": "image", "side": "WEST", "offset": 16},
            {"id": "mask", "side": "WEST", "offset": 44},
            out,
        ],
    },
    {"id": "save", "width": 80, "height": 36, "ports": [into]},
]
wires = [
    ("photo", "blur", "in"),
    ("photo", "find edges", "in"),
    ("blur", "blend", "image"),
    ("find edges", "blend", "mask"),
    ("blend", "save", "in"),
]
edges = [
    {"source": a, "target": b, "source_port": "out", "target_port": port}
    for a, b, port in wires
]

result = stratum.layout(
    nodes, edges, direction="RIGHT", spacing_node_node=30, spacing_node_between_layers=40
)
```

### keep some boxes first or last

Live: https://tanishq-kumar.github.io/stratum/guide.html#pins

where data comes from belongs at the start, and where it ends up at the end, however short the way is.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const ends = { "web logs": "FIRST", payments: "FIRST", dashboard: "LAST", alerts: "LAST" };

const names = ["web logs", "payments", "clean", "join", "score", "dashboard", "alerts"];
const nodes = names.map((id) => ({
  id, width: 104, height: 34, layerConstraint: ends[id] ?? "NONE",
}));
const edges = [
  ["web logs", "clean"],
  ["clean", "join"],
  ["payments", "join"],
  ["join", "score"],
  ["score", "dashboard"],
  ["clean", "alerts"],
].map(([source, target]) => ({ source, target }));

layout(nodes, edges, {
  direction: "RIGHT",
  layering: "network_simplex",
  spacingNodeNode: 24,
  spacingBetweenLayers: 36,
});
```

```python
import stratum

ends = {"web logs": "FIRST", "payments": "FIRST", "dashboard": "LAST", "alerts": "LAST"}

names = ["web logs", "payments", "clean", "join", "score", "dashboard", "alerts"]
nodes = [
    {"id": n, "width": 104, "height": 34, "layer_constraint": ends.get(n, "NONE")}
    for n in names
]
edges = [
    {"source": a, "target": b}
    for a, b in [
        ("web logs", "clean"),
        ("clean", "join"),
        ("payments", "join"),
        ("join", "score"),
        ("score", "dashboard"),
        ("clean", "alerts"),
    ]
]

result = stratum.layout(
    nodes,
    edges,
    direction="RIGHT",
    layering="network_simplex",
    spacing_node_node=24,
    spacing_node_between_layers=36,
)
```

### corners, straight lines or curves

Live: https://tanishq-kumar.github.io/stratum/guide.html#lines

one course plan, three looks. the boxes stay where they are, only the lines change.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const needs = {
  algebra: [],
  coding: [],
  calculus: ["algebra"],
  statistics: ["algebra"],
  databases: ["coding"],
  "machine learning": ["calculus", "statistics", "coding"],
  "final project": ["machine learning", "databases"],
};

const nodes = Object.keys(needs).map((id) => ({ id, width: id.length * 9 + 24, height: 34 }));
const edges = Object.entries(needs).flatMap(([course, before]) =>
  before.map((id) => ({ source: id, target: course })),
);

layout(nodes, edges, {
  direction: "RIGHT",
  edgeRouting: "SPLINES", // or "ORTHOGONAL", or "POLYLINE"
  spacingNodeNode: 26,
  spacingBetweenLayers: 60,
});
```

```python
import stratum

needs = {
    "algebra": [],
    "coding": [],
    "calculus": ["algebra"],
    "statistics": ["algebra"],
    "databases": ["coding"],
    "machine learning": ["calculus", "statistics", "coding"],
    "final project": ["machine learning", "databases"],
}

nodes = [{"id": n, "width": len(n) * 9 + 24, "height": 34} for n in needs]
edges = [{"source": b, "target": n} for n, before in needs.items() for b in before]

result = stratum.layout(
    nodes,
    edges,
    direction="RIGHT",
    edge_routing="SPLINES",  # or "ORTHOGONAL", or "POLYLINE"
    spacing_node_node=26,
    spacing_node_between_layers=60,
)
```

### an AI agent at work, step by step

Live: https://tanishq-kumar.github.io/stratum/guide.html#agent

the graph grows while the agent works. hand in the last result as previous, and boxes that share a layer keep their order.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

// what the agent reports: a step, and the steps it came from
const run = [
  ["fix the bug", []],
  ["search code", ["fix the bug"]],
  ["read logs", ["fix the bug"]],
  ["open file", ["search code"]],
  ["find cause", ["read logs", "open file"]],
  ["ask a human", ["fix the bug"]],
  ["edit code", ["find cause", "ask a human"]],
  ["write tests", ["edit code"]],
  ["done", ["write tests"]],
];

const nodes = [];
const edges = [];
let last;

for (const [id, from] of run) {
  nodes.push({ id, width: 116, height: 34 });
  for (const source of from) edges.push({ source, target: id });
  last = layout(nodes, edges, { direction: "RIGHT", spacingBetweenLayers: 32, previous: last });
}
```

```python
import stratum

# what the agent reports: a step, and the steps it came from
run = [
    ("fix the bug", []),
    ("search code", ["fix the bug"]),
    ("read logs", ["fix the bug"]),
    ("open file", ["search code"]),
    ("find cause", ["read logs", "open file"]),
    ("ask a human", ["fix the bug"]),
    ("edit code", ["find cause", "ask a human"]),
    ("write tests", ["edit code"]),
    ("done", ["write tests"]),
]

nodes, edges, last = [], [], None

for name, sources in run:
    nodes.append({"id": name, "width": 116, "height": 34})
    edges += [{"source": s, "target": name} for s in sources]
    last = stratum.layout(
        nodes, edges, direction="RIGHT", spacing_node_between_layers=32, previous=last
    )
```

### a website, found page by page

Live: https://tanishq-kumar.github.io/stratum/guide.html#crawler

a crawler finds a page, and the map makes room. every page is a full new layout, and still quick enough to run on each message.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const pages = 30;
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const nodes = [{ id: "/", width: 44, height: 28 }];
const edges = [];
let last;

for (let i = 1; i < pages; i++) {
  const id = `/${i}`;
  const parent = nodes[Math.floor(random() * Math.min(i, 12))].id;
  nodes.push({ id, width: 44, height: 28 });
  edges.push({ source: parent, target: id });
  last = layout(nodes, edges, {
    direction: "DOWN",
    layering: "network_simplex",
    nodePlacement: "brandes_koepf",
    spacingBetweenLayers: 40,
    previous: last,
  });
}

console.log(nodes.length, "pages");
```

```python
import stratum

pages, seed = 30, 7


def random():
    global seed
    seed = seed * 16807 % 2147483647
    return seed / 2147483647


nodes, edges, last = [{"id": "/", "width": 44, "height": 28}], [], None

for i in range(1, pages):
    parent = nodes[int(random() * min(i, 12))]["id"]
    nodes.append({"id": f"/{i}", "width": 44, "height": 28})
    edges.append({"source": parent, "target": f"/{i}"})
    last = stratum.layout(
        nodes,
        edges,
        direction="DOWN",
        layering="network_simplex",
        node_placement="brandes_koepf",
        spacing_node_between_layers=40,
        previous=last,
    )
```

### react flow nodes, in and out

Live: https://tanishq-kumar.github.io/stratum/guide.html#react-flow

hand in the nodes and edges you already have. they come back with a position, relative to the parent, as React Flow expects.

```js
import { initStratum, reactFlow } from "stratum-layout";

await initStratum();

const block = (id, label, more) => ({
  id, data: { label }, position: { x: 0, y: 0 }, width: 120, height: 40, ...more,
});
const nodes = [
  block("start", "every morning"),
  { id: "work", type: "group", data: { label: "work" }, position: { x: 0, y: 0 } },
  block("fetch", "get sales", { parentId: "work" }),
  block("check", "check totals", { parentId: "work" }),
  block("report", "send report"),
];
const edges = [
  { id: "e1", source: "start", target: "fetch" },
  { id: "e2", source: "fetch", target: "check" },
  { id: "e3", source: "check", target: "fetch", label: "wrong" },
  { id: "e4", source: "check", target: "report" },
];

const next = reactFlow(nodes, edges, { direction: "RIGHT", spacingBetweenLayers: 40 });

// in your component: setNodes(next.nodes); setEdges(next.edges);
console.log(next.nodes[2].position);
```

```python
import stratum


def block(name, label, **more):
    return {
        "id": name, "data": {"label": label}, "position": {"x": 0, "y": 0},
        "width": 120, "height": 40, **more,
    }


nodes = [
    block("start", "every morning"),
    {"id": "work", "type": "group", "data": {"label": "work"}, "position": {"x": 0, "y": 0}},
    block("fetch", "get sales", parentId="work"),
    block("check", "check totals", parentId="work"),
    block("report", "send report"),
]
edges = [
    {"id": "e1", "source": "start", "target": "fetch"},
    {"id": "e2", "source": "fetch", "target": "check"},
    {"id": "e3", "source": "check", "target": "fetch", "label": "wrong"},
    {"id": "e4", "source": "check", "target": "report"},
]

# a backend can send these two lists straight to React Flow
next_nodes, next_edges = stratum.react_flow(
    nodes, edges, direction="RIGHT", spacing_node_between_layers=40
)
print(next_nodes[2]["position"])
```

### tidy an Obsidian canvas

Live: https://tanishq-kumar.github.io/stratum/guide.html#canvas

a .canvas file is JSON. hand it in, and write the result back to the file. Obsidian draws its own lines.

```js
import { initStratum, jsonCanvas } from "stratum-layout";

await initStratum();

const card = (id, text) => ({
  id, type: "text", text, x: 0, y: 0, width: 150, height: 48,
});
const canvas = {
  nodes: [
    card("1", "book idea"),
    card("2", "characters"),
    card("3", "places"),
    card("4", "first chapter"),
    card("5", "feedback"),
  ],
  edges: [
    { id: "a", fromNode: "1", toNode: "2" },
    { id: "b", fromNode: "1", toNode: "3" },
    { id: "c", fromNode: "2", toNode: "4" },
    { id: "d", fromNode: "3", toNode: "4" },
    { id: "e", fromNode: "4", toNode: "5" },
  ],
};

const tidy = jsonCanvas(canvas, {
  direction: "RIGHT", spacingNodeNode: 30, spacingBetweenLayers: 60,
});
console.log(JSON.stringify(tidy.nodes[1]));
```

```python
import json
import stratum

with open("ideas.canvas") as f:
    canvas = json.load(f)

tidy = stratum.json_canvas(
    canvas, direction="RIGHT", spacing_node_node=30, spacing_node_between_layers=60
)

with open("ideas.canvas", "w") as f:
    json.dump(tidy, f, indent=2)
```

### thousands of boxes

Live: https://tanishq-kumar.github.io/stratum/guide.html#big

for big graphs, skip the objects and hand in plain arrays of numbers. an edge is the index of its two boxes.

```js
import { initStratum, layoutBuffers } from "stratum-layout";

await initStratum();

const count = 2000;
const widths = new Float64Array(count).fill(60);
const heights = new Float64Array(count).fill(24);

// every box points at a later one, close to it
const from = new Uint32Array(count - 1);
const to = new Uint32Array(count - 1);
for (let i = 1; i < count; i++) {
  from[i - 1] = Math.max(0, i - 1 - ((i * 7919) % 40));
  to[i - 1] = i;
}

const { x, y } = layoutBuffers(widths, heights, from, to, { direction: "RIGHT" });
console.log("the last box is at", x.at(-1), y.at(-1));
```

```python
from array import array
import stratum

count = 2000
sources = [max(0, i - 1 - i * 7919 % 40) for i in range(1, count)]

result = stratum.layout_buffers(
    array("d", [60.0] * count),
    array("d", [24.0] * count),
    array("I", sources),
    array("I", range(1, count)),
)
print("the last box is at", result.x[-1], result.y[-1])
```

## Only in Python

### a NetworkX graph

any directed graph from NetworkX works as it is.

```python
import networkx as nx
import stratum

g = nx.DiGraph()
nx.add_path(g, ["flour", "dough", "bake", "bread"])
nx.add_path(g, ["water", "dough"])
nx.add_path(g, ["yeast", "dough"])
nx.add_path(g, ["butter", "sandwich"])
nx.add_path(g, ["bread", "sandwich"])

result = stratum.from_networkx(g, default_width=88, default_height=34)

with open("recipe.svg", "w") as f:
    f.write(stratum.to_svg(result, theme="blood"))
```

### a Graphviz file

reads DOT text, so an old .dot file gets a new look.

```python
import stratum

result = stratum.dot_layout("""
digraph {
  rankdir=LR;
  commit -> build -> test -> deploy;
  build -> scan -> deploy;
}
""", default_width=84, default_height=34)

with open("build.svg", "w") as f:
    f.write(stratum.to_svg(result, theme="blood"))
```

### a PyTorch model

trace a module with torch.fx and see how the data flows through it.

```python
import torch
import stratum


class Block(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.wide = torch.nn.Linear(16, 32)
        self.gate = torch.nn.Linear(16, 32)
        self.down = torch.nn.Linear(32, 16)

    def forward(self, x):
        return x + self.down(self.wide(x) * self.gate(x).sigmoid())


model = torch.fx.symbolic_trace(Block())
result = stratum.from_pytorch_fx(model, direction="RIGHT", default_width=96, default_height=34)

with open("model.svg", "w") as f:
    f.write(stratum.to_svg(result, theme="blood"))
```

### an ONNX model

give it the path of an .onnx file. here a tiny model is made first, so you can run this as it is.

```python
from onnx import TensorProto, helper
import stratum

x = helper.make_tensor_value_info("x", TensorProto.FLOAT, [1, 8])
y = helper.make_tensor_value_info("y", TensorProto.FLOAT, [1, 8])
steps = [
    helper.make_node("Relu", ["x"], ["a"], name="relu"),
    helper.make_node("Sigmoid", ["x"], ["b"], name="sigmoid"),
    helper.make_node("Mul", ["a", "b"], ["c"], name="multiply"),
    helper.make_node("Add", ["c", "x"], ["y"], name="add"),
]
model = helper.make_model(helper.make_graph(steps, "tiny", [x], [y]))

# or: stratum.from_onnx("model.onnx")
result = stratum.from_onnx(model, direction="RIGHT", default_width=96, default_height=34)

with open("onnx.svg", "w") as f:
    f.write(stratum.to_svg(result, theme="blood"))
```

### to Mermaid and Graphviz

```python
import stratum

nodes = [{"id": n, "width": 80, "height": 34} for n in ["idea", "draft", "post"]]
edges = [{"source": "idea", "target": "draft"}, {"source": "draft", "target": "post"}]

print(stratum.to_mermaid(nodes, edges))
print(stratum.to_dot(nodes, edges))
```

## Terminal, C and Blood

The terminal program takes flat graphs: no groups, ports or labels yet.

```bash
curl -fL https://github.com/tanishq-kumar/stratum/releases/latest/download/stratum-linux-x86_64.tar.gz | tar xz
cd stratum-linux-x86_64

echo '{
  "nodes": [{"id": "push"}, {"id": "test"}, {"id": "lint"}, {"id": "ship"}],
  "edges": [
    {"source": "push", "target": "test"}, {"source": "push", "target": "lint"},
    {"source": "test", "target": "ship"}, {"source": "lint", "target": "ship"}
  ]
}' | ./stratum layout - --direction RIGHT --svg ship.svg
```

```c
#include <stdio.h>
#include <stdlib.h>
#include "stratum.h"

int main(void) {
    double w[] = {100, 100, 100}, h[] = {40, 40, 40};
    uint32_t from[] = {0, 0}, to[] = {1, 2};
    stratum_core_StratumOptions options = {
        .crossing_sweeps = 4, .spacing_node_node = 20,
        .spacing_between_layers = 40, .padding = 12,
    };

    // ask how much room the lines can need
    size_t room = stratum_max_bends(3, from, 2, to, 2, 0);
    double x[3], y[3], *bend_x = malloc(room * 8), *bend_y = malloc(room * 8);
    uint32_t bend_start[2], bend_len[2];

    stratum_core_StratumBounds size = stratum_layout_flat(
        w, 3, h, 3, from, 2, to, 2, &options, x, 3, y, 3,
        bend_start, 2, bend_len, 2, bend_x, room, bend_y, room);
    if (size.status != 0) return 1;

    for (int i = 0; i < 3; i++) printf("%d: %g %g\n", i, x[i], y[i]);
    free(bend_x);
    free(bend_y);
}
// cc tree.c -I. -L. -lstratum -Wl,-rpath,. -o tree && ./tree
```

```bash
blood pkg add github:tanishq-kumar/stratum@v0.2.2 --path packages/stratum_core --caps Scheduler
```

## When it goes wrong

- it says Stratum WASM is not initialized: call await initStratum() once, before the first layout.
- boxes overlap in my app: the sizes you hand in are smaller than what you draw. measure your boxes first.
- groups are ignored: layout() is for flat graphs. use layoutCompound(), or reactFlow() for React Flow nodes.
- the lines look different in React Flow: React Flow draws its own lines. use a custom edge with sourcePoint, bendPoints and targetPoint.
- a group in React Flow has no size: give it the size that came back: style: { ...node.style, ...node.measured }.
- the WASM file is not found in Vite 5, 6 or 7: add optimizeDeps: { exclude: ["stratum-layout"] } to the Vite config.
- boxes still move a little with previous: it keeps their order, not their exact place. they shift to make room.
- my graph has no direction: Stratum only does layers for now. for friends of friends, use another library.

## More

- [React Flow, with ports, drawn routes and labels](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/docs/react-flow.md)
- [TypeScript types](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/packages/js/src/index.d.ts)
- [README](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/README.md)
