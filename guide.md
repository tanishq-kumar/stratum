# Stratum guide

Stratum is a layered (Sugiyama) graph layout engine. It takes boxes with sizes and the lines between them, and returns positions, line routes and label places. Drawing is up to you, except for `to_svg()` in Python and Blood and `--svg` in the terminal. Version 0.3.0, MIT license.

- JavaScript and TypeScript: `npm install stratum-layout`
- Python 3.11 or newer: `pip install strtm`, then `import stratum`
- Blood: `blood pkg add github:tanishq-kumar/stratum@v0.3.0 --path packages/stratum_core --caps Scheduler`

Every example below was run with version 0.3.0. Where an example has more than one language, all of them give the same positions.

## Pick a function

| You have | JavaScript | Python |
| --- | --- | --- |
| boxes and lines, no groups | `layout()` | `stratum.layout()` |
| boxes inside groups | `layoutCompound()` | `stratum.layout_compound()` |
| React Flow nodes and edges | `reactFlow()` | `stratum.react_flow()` |
| an Obsidian .canvas file | `jsonCanvas()` | `stratum.json_canvas()` |
| a box that someone dragged, and all places should stay | `routeEdges()`, `routeReactFlow()` | `stratum.route_edges()`, `stratum.route_react_flow()` |
| thousands of boxes, as arrays of numbers | `layoutBuffers()` | `stratum.layout_buffers()` |
| one big graph that is laid out again and again | `createGraph()` | `stratum.layout_buffers()` |
| a NetworkX, DOT, PyTorch FX or ONNX graph | - | `from_networkx()`, `dot_layout()`, `from_pytorch_fx()`, `from_onnx()` |
| a graph without a direction | not supported, use another library | not supported |

## Rules

- In JavaScript, call `await initStratum()` once, before the first layout. After that every call is synchronous.
- Give every box a `width` and `height` in pixels, as large as you draw it. Leave out the size of a group: it grows to fit.
- `x` and `y` are the top left corner. `layout()` and `layoutCompound()` return absolute positions, `reactFlow()` returns positions relative to the parent.
- After an edit, pass the last result as `previous`, so boxes that share a layer keep their order. It is ignored in graphs with groups, like `layerConstraint`.
- When someone drags a box, do not lay out again. Call `routeEdges()` with `previous` and `dragging: true` at every step, and once without `dragging` after the drop. No box moves.
- Do not guess options. The ones that most apps need are all listed here.

## Options

The first value is the default.

| JavaScript | Python | Blood | Values | What it does |
| --- | --- | --- | --- | --- |
| direction | direction | direction | RIGHT (0), DOWN (2), LEFT (1), UP (3) | where the graph flows to. right fits wide screens, down fits phones and trees. |
| spacingNodeNode | spacing_node_node | spacing_node_node | a number, 20 | pixels between two boxes in the same layer. |
| spacingBetweenLayers | spacing_node_between_layers | spacing_between_layers | a number, 20 | pixels between two layers. the lines bend here, so 30 or more looks calm. labels make it bigger by themselves. |
| padding | padding | padding | a number, 12 | empty pixels around the whole graph. |
| offset | offset | - | [x, y] | moves the whole result, for example to place it next to another graph. nothing by default. |
| edgeRouting | edge_routing | edge_routing | ORTHOGONAL (0), POLYLINE (1), SPLINES (2) | corners, straight lines, or curves. the boxes stay where they are. with groups, only corners go around every box. |
| layering | layering | layering | longest_path (0), network_simplex (1) | which layer a box goes on. network simplex keeps lines short and takes a bit longer. |
| nodePlacement | node_placement | node_placement | simple (0), brandes_koepf (1) | where a box sits inside its layer. brandes koepf gives straighter lines. |
| thoroughness | thoroughness | crossing_sweeps | a number, 7 | how often it goes over the graph to find fewer crossings. 0 barely looks, and is fastest. |
| randomSeed | random_seed | random_seed | 1 | a number for the shuffles it tries on graphs with many crossings. the same number always gives the same picture. |
| groupPadding | group_padding | group_padding | a number, 24 | pixels between the border of a group and what is in it. |
| groupHeaderHeight | group_header_height | group_header_height | a number, 28 | room at the top of a group, for its name. |
| previous | previous | previous | the last result | boxes that share a layer keep their order. only without groups. |

In Blood, start with `stratum_core.default_options()`, change its fields, and use the numbers. What only some graphs need is named in the call, such as `parents: parents`, `group_padding: 20.0` or `previous: previous`. `stratum_core.layout()` returns the whole result. To lay out graphs many times per second, use `layout_flat_with_workspace()`, which reuses its memory.

Only in some functions:

| JavaScript | Python | Blood | What it is |
| --- | --- | --- | --- |
| initStratum({ variant }) | - | - | "size" is the default. "fast" is a bit bigger and quicker. "layout" is the smallest, without routeEdges() |
| routeEdges({ direction }) | route_edges(direction) | route_paths(direction) | where most lines go. a line starts and ends on the sides that fit it |
| routeEdges({ previous }) | route_edges(previous) | the router | the last paths. lines that still fit stay as they are |
| routeEdges({ dragging }) | route_edges(dragging) | route_paths(dragging) | for every step of a drag: each call takes about the same time. leave it out once the box is let go |
| routeEdges({ flowOnly }) | route_edges(flow_only) | route_paths(flow_only) | lines only leave and enter on the two sides of the direction |
| routeEdges({ spacingEdgeNode }) | route_edges(spacing_edge_node) | route_paths(spacing_edge_node) | pixels that lines keep from boxes where there is room. 10 by default |
| reactFlow({ defaultWidth, defaultHeight }) | react_flow(default_width, default_height) | - | the size for boxes that have none yet |
| layoutCompound({ relativeChildren }) | layout_compound(relative_children) | - | positions start at the corner of the group instead of the whole graph |
| layoutCompound({ parentKey }) | layout_compound(parent_key) | - | the field with the group, if yours has another name |
| - | layout(parallel) | layout_components_parallel() | lays out separate parts of a big graph at the same time |
| - | layout(initial_positions, fixed_ids) | - | puts the boxes in fixed_ids at the places you give. the others do not make room for them |

On a box:

| JavaScript | Python | Blood | What it is |
| --- | --- | --- | --- |
| id | id | its place in the list | the name that lines use |
| width, height | width, height | widths, heights | the size in pixels, as large as you draw it. leave it out for a group |
| parentId | parent_id | parents | the group it is in. for functions with groups |
| layerConstraint | layer_constraint | constraints | keeps it in the first or last layer. only without groups |
| ports | ports | port_sides, port_offsets | where lines can plug in: a side, and pixels from the top or left corner |

On a line:

| JavaScript | Python | Blood | What it is |
| --- | --- | --- | --- |
| source, target | source, target | from, to | the two boxes, in the direction of the flow |
| id | id | - | optional. without one, lines are called e0, e1 and so on |
| label | label | - | text that gets its own room |
| labelWidth, labelHeight | label_width, label_height | label_widths, label_heights | the size of that text. without it, it is a guess for 12 pixel text |
| sourcePort, targetPort | source_port, target_port | port_sides, port_offsets | the ports where the line starts and ends |

What you get back:

| JavaScript | Python | Blood | What it is |
| --- | --- | --- | --- |
| nodes[].x, y | nodes[]["x"], ["y"] | x[], y[] | the top left corner of a box |
| nodes[].width, height | nodes[]["width"], ["height"] | w[], h[] | the size of a box. a group has grown to fit |
| edges[].bends | edges[]["bends"] | bends[] | the corners of a line, one after the other |
| edges[].sourcePoint, targetPoint | edges[]["source_point"], ["target_point"] | - | where a line starts and ends. there with ports, or with corners in groups |
| edges[].labelPosition | edges[]["label_position"] | labels[] | the box for the text. JavaScript and Python also give its center, in cx and cy |
| width, height | result["width"], ["height"] | width, height | the size of the whole graph |

In Python, `react_flow()` and `json_canvas()` keep the field names of React Flow and JSON Canvas.

## Lessons

### Start here

Live: https://tanishq-kumar.github.io/stratum/guide/index.html

you have boxes and lines between them. Stratum tells you where each box goes, and which way each line takes. you draw them however you like.

- make boxes: every box needs an `id` and its size in pixels. use the size you really draw, or boxes will overlap.
- say what leads where: a line has a `source` and a `target`: the ids of its two boxes. the direction matters, because the graph flows that way.
- get places back: `x` and `y` are the top left corner of a box. each line comes back with `bends`, the corners to draw it through.
- start the engine once: in JavaScript, `await initStratum()` loads it. after that, a layout is a normal call that returns right away. Python and Blood do not need it.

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

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["visit", "sign up", "confirm", "log in", "welcome"]
    let widths = Vec.filled(names.len(), 120.0f64)
    let heights = Vec.filled(names.len(), 36.0f64)

    // a line is the numbers of its two boxes: 0 to 1 is visit to sign up
    let from = [0u32, 0, 1, 2, 3]
    let to = [1u32, 3, 2, 4, 4]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 1 left, 2 down, 3 up
    options.spacing_node_node = 24.0
    options.spacing_between_layers = 40.0

    let result = stratum_core.layout(widths, heights, from, to, options)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
}
```

### How it thinks

Live: https://tanishq-kumar.github.io/stratum/guide/how.html

you do not need to know this to use it. but it helps to know why a box ends up where it does.

- layers: each box goes one step after the boxes that lead to it. that is why the direction of a line matters.
- order: inside a layer, boxes trade places until as few lines as possible cross.
- places: each box moves close to the boxes it is connected to, and never on top of another.
- lines: lines go through the gaps between the layers, around boxes they do not belong to.
- the same every time: the same input gives the same picture, on every computer and in every language. nothing is random.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const steps = [
  ["alarm", "coffee"],
  ["alarm", "shower"],
  ["shower", "get dressed"],
  ["coffee", "breakfast"],
  ["get dressed", "leave"],
  ["pack bag", "leave"],
  ["alarm", "pack bag"],
  ["breakfast", "leave"],
];

const names = ["breakfast", "leave", "coffee", "alarm", "get dressed", "pack bag", "shower"];
const nodes = names.map((id) => ({ id, width: 116, height: 36 }));
const edges = steps.map(([source, target]) => ({ source, target }));

layout(nodes, edges, { direction: "RIGHT", spacingNodeNode: 24, spacingBetweenLayers: 44 });
```

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["breakfast", "leave", "coffee", "alarm", "get dressed", "pack bag", "shower"]
    let widths = Vec.filled(names.len(), 116.0f64)
    let heights = Vec.filled(names.len(), 36.0f64)
    let from = [3u32, 3, 6, 2, 4, 5, 3, 0]
    let to = [2u32, 6, 4, 0, 1, 1, 5, 1]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down
    options.spacing_node_node = 24.0
    options.spacing_between_layers = 44.0

    let result = stratum_core.layout(widths, heights, from, to, options)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
}
```

### Direction and space

Live: https://tanishq-kumar.github.io/stratum/guide/space.html

four directions and three distances. most graphs need nothing else.

- direction: where the graph flows to. right is good for wide screens, down for phones and trees.
- between boxes: `spacingNodeNode` is the space between boxes in one layer.
- between layers: `spacingBetweenLayers` is the space along the flow. lines bend here, so 30 or more looks calm. labels make it bigger by themselves.
- around it all: `padding` is the empty border around the graph. the result also has the `width` and `height` of everything, for your canvas or viewBox.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const plan = {
  idea: ["script"],
  script: ["casting", "locations"],
  casting: ["filming"],
  locations: ["filming"],
  filming: ["editing", "music"],
  editing: ["cinema"],
  music: ["cinema"],
};

const names = [...Object.keys(plan), "cinema"];
const nodes = names.map((id) => ({ id, width: 100, height: 36 }));
const edges = Object.entries(plan).flatMap(([source, next]) =>
  next.map((target) => ({ source, target })),
);

const { width, height } = layout(nodes, edges, {
  direction: "RIGHT",
  spacingNodeNode: 20,
  spacingBetweenLayers: 36,
  padding: 12,
});
console.log("the graph is", width, "by", height);
```

```python
import stratum

plan = {
    "idea": ["script"],
    "script": ["casting", "locations"],
    "casting": ["filming"],
    "locations": ["filming"],
    "filming": ["editing", "music"],
    "editing": ["cinema"],
    "music": ["cinema"],
}

nodes = [{"id": n, "width": 100, "height": 36} for n in [*plan, "cinema"]]
edges = [{"source": a, "target": b} for a, after in plan.items() for b in after]

result = stratum.layout(
    nodes,
    edges,
    direction="RIGHT",
    spacing_node_node=20,
    spacing_node_between_layers=36,
    padding=12,
)
print("the graph is", result["width"], "by", result["height"])
```

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["idea", "script", "casting", "locations", "filming", "editing", "music", "cinema"]
    let widths = Vec.filled(names.len(), 100.0f64)
    let heights = Vec.filled(names.len(), 36.0f64)
    let from = [0u32, 1, 1, 2, 3, 4, 4, 5, 6]
    let to = [1u32, 2, 3, 4, 4, 5, 6, 7, 7]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 1 left, 2 down, 3 up
    options.spacing_node_node = 20.0
    options.spacing_between_layers = 36.0
    options.padding = 12.0

    let result = stratum_core.layout(widths, heights, from, to, options)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
    std.sys.Stdio.write_out("the graph is ${result.width} by ${result.height}\n")?
}
```

### A tree, from the top down

Live: https://tanishq-kumar.github.io/stratum/guide/tree.html

an org chart, a file tree, a family tree. two options turn a correct tree into a tidy one.

- short lines: `network_simplex` puts boxes on the layers that keep lines short. it takes a little longer.
- straight lines: `brandes_koepf` puts a box in the middle of what is below it, so lines bend less.
- more than one parent: this is not only for trees. if someone has two bosses, add the second line and it still works.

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

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = [
        "ceo", "product", "tech", "sales", "design", "research",
        "web", "data", "infra", "europe", "asia",
    ]
    let widths = Vec.filled(names.len(), 96.0f64)
    let heights = Vec.filled(names.len(), 34.0f64)
    let from = [0u32, 0, 0, 1, 1, 2, 2, 2, 3, 3]
    let to = [1u32, 2, 3, 4, 5, 6, 7, 8, 9, 10]

    let options = stratum_core.default_options()
    options.direction = 2 // 0 right, 2 down, 3 up
    options.layering = 1 // network simplex: short lines
    options.node_placement = 1 // brandes koepf: straight lines
    options.spacing_between_layers = 44.0

    let result = stratum_core.layout(widths, heights, from, to, options)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
}
```

### Labels, loops and ways back

Live: https://tanishq-kumar.github.io/stratum/guide/labels.html

real processes go back, and repeat a step. and lines often need a word on them.

- labels get room: give a line a `label`, and the layers move apart until the text fits.
- where to write it: `labelPosition` is the box for the text, with its center in `cx` and `cy`.
- your own font: the size is a guess for 12 pixel text. set `labelWidth` and `labelHeight` if yours is different.
- loops and ways back: a line may point to its own box, or back to an earlier one. there is nothing to switch on.
- in Blood: you give the size of each text, and `labels` has the box for it, at the same place as in JavaScript and Python.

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

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["new", "in work", "testing", "solved"]
    let widths = Vec.filled(names.len(), 100.0f64)
    let heights = Vec.filled(names.len(), 56.0f64)
    let from = [0u32, 1, 1, 2, 2]
    let to = [1u32, 1, 2, 1, 3]

    // how much room each text needs, in pixels
    let labels = ["pick up", "retry", "try it", "still broken", "works"]
    let label_widths = [label.len().to_f64() * 7.2 + 12.0 for label in labels]
    let label_heights = Vec.filled(labels.len(), 20.0f64)

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down
    options.spacing_node_node = 30.0
    options.spacing_between_layers = 30.0

    let result = stratum_core.layout(
        widths, heights, from, to, options,
        label_widths: label_widths, label_heights: label_heights,
    )?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
    // the box for each text, with its top left corner in x and y
    for i in 0..labels.len() {
        std.sys.Stdio.write_out("${labels[i]}: ${result.labels[i].x}, ${result.labels[i].y}\n")?
    }
}
```

### Boxes inside boxes

Live: https://tanishq-kumar.github.io/stratum/guide/groups.html

services in a network, tasks in a phase, steps in a stage. a group is a box that holds other boxes.

- set a parent: `parentId` says which group a box is in. a group can be in a group too.
- leave out the size: a group grows to fit what is in it. `groupPadding` is the space inside, and `groupHeaderHeight` is the room for its name.
- lines may cross borders: connect any box to any other, also from one group into another.
- not with groups: `previous` and `layerConstraint` only work in graphs without groups for now.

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

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["browser", "cloud", "api", "worker", "data", "postgres", "redis"]
    let parents = [-1i32, -1, 1, 1, -1, 4, 4] // the number of its group, or -1
    let widths = [96.0f64, 0.0, 80.0, 80.0, 0.0, 96.0, 96.0]
    let heights = [36.0f64, 0.0, 36.0, 36.0, 0.0, 36.0, 36.0]
    let from = [0u32, 2, 2, 3]
    let to = [2u32, 3, 6, 5]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down
    options.spacing_between_layers = 36.0

    let result = stratum_core.layout(widths, heights, from, to, options, parents: parents, group_padding: 20.0)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}, ${result.w[i]} by ${result.h[i]}\n")?
    }
}
```

### Ports, for node editors

Live: https://tanishq-kumar.github.io/stratum/guide/ports.html

in a picture editor every wire plugs into its own socket. name the sockets, and lines start and end right on them.

- a port has a side: `NORTH`, `SOUTH`, `EAST` or `WEST`, and an `offset` in pixels from the top or left corner. without one, it sits in the middle.
- use it in a line: `sourcePort` and `targetPort` are the ids of the ports.
- fewer crossings: boxes are ordered by the ports they use. swap the two inputs and see the boxes trade places.
- what comes back: each port gets an `x` and `y`, and each line a `sourcePoint` and `targetPoint`.
- in Blood: ports belong to the lines: two for each, one for the start and one for the end.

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

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["photo", "find edges", "blur", "blend", "save"]
    let widths = [90.0f64, 120.0, 90.0, 96.0, 80.0]
    let heights = [36.0f64, 36.0, 36.0, 60.0, 36.0]
    let from = [0u32, 0, 2, 1, 3]
    let to = [2u32, 1, 3, 3, 4]

    // two ports for each line, where it starts and where it ends
    // 1 top, 2 bottom, 3 right, 4 left, and the pixels from the top or left corner
    let sides = [3u8, 4, 3, 4, 3, 4, 3, 4, 3, 4]
    let offsets = [18.0f64, 18.0, 18.0, 18.0, 18.0, 16.0, 18.0, 44.0, 30.0, 18.0]

    let options = stratum_core.default_options()
    options.spacing_node_node = 30.0
    options.spacing_between_layers = 40.0

    let result = stratum_core.layout(
        widths, heights, from, to, options,
        port_sides: sides, port_offsets: offsets,
    )?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
}
```

### Keep some boxes first or last

Live: https://tanishq-kumar.github.io/stratum/guide/pins.html

where data comes from belongs at the start. where it ends up belongs at the end, however short the way is.

- first and last: `layerConstraint` puts a box in the first or the last layer.
- when you need it: without it, a box goes right after what leads to it. here, alerts would sit in the middle.
- only without groups: in graphs with groups it is ignored for now.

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

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["web logs", "payments", "clean", "join", "score", "dashboard", "alerts"]
    let widths = Vec.filled(names.len(), 104.0f64)
    let heights = Vec.filled(names.len(), 34.0f64)
    let from = [0u32, 2, 1, 3, 4, 2]
    let to = [2u32, 3, 3, 4, 5, 6]
    let ends = [1u8, 1, 0, 0, 0, 2, 2] // 1 first, 2 last, 0 anywhere

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down
    options.layering = 1 // network simplex
    options.spacing_node_node = 24.0
    options.spacing_between_layers = 36.0

    let result = stratum_core.layout(widths, heights, from, to, options, constraints: ends)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
}
```

### Corners, straight lines or curves

Live: https://tanishq-kumar.github.io/stratum/guide/lines.html

the boxes stay where they are. only the lines change.

- corners: `ORTHOGONAL` is the default. follow the `bends` one by one.
- straight: `POLYLINE` goes straight, and only bends around boxes that are in the way.
- curves: `SPLINES` gives two bends that pull the line into a curve, for the `C` command in SVG. a longer line has more bends: go through them.
- the ends: without a `sourcePoint`, start in the middle of the box and draw the box on top.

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
  edgeRouting: "SPLINES",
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
    edge_routing="SPLINES",
    spacing_node_node=26,
    spacing_node_between_layers=60,
)
```

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = [
        "algebra", "coding", "calculus", "statistics",
        "databases", "machine learning", "final project",
    ]
    let widths = [name.len().to_f64() * 9.0 + 24.0 for name in names]
    let heights = Vec.filled(names.len(), 34.0f64)
    let from = [0u32, 0, 1, 2, 3, 1, 5, 4]
    let to = [2u32, 3, 4, 5, 5, 5, 6, 6]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down
    options.edge_routing = 2 // 0 corners, 1 straight, 2 curves
    options.spacing_node_node = 26.0
    options.spacing_between_layers = 60.0

    let result = stratum_core.layout(widths, heights, from, to, options)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
    for e in 0..from.len() {
        for bend in result.bends[e] {
            std.sys.Stdio.write_out("line $e bends at ${bend.x}, ${bend.y}\n")?
        }
    }
}
```

### An AI agent at work

Live: https://tanishq-kumar.github.io/stratum/guide/agent.html

the graph grows while the agent works. people are already reading it, so what is there should not jump around.

- lay out again on every step: a layout of a graph like this takes well under a millisecond. there is no need to wait or to save up steps.
- hand in the last one: `previous` is the last result. boxes that share a layer keep their order.
- what can still move: boxes shift to make room, but they do not trade places. animate `x` and `y`, and it looks calm.
- only the color changed?: when a step turns from running to done, nothing needs a new layout. only draw it again.
- in Blood: `previous` is one number for each box: where its middle was, across the flow.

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

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    // what the agent reports: a step, and the steps it came from
    let names = [
        "fix the bug", "search code", "read logs", "open file", "find cause",
        "ask a human", "edit code", "write tests", "done",
    ]
    let widths = Vec.filled(names.len(), 116.0f64)
    let heights = Vec.filled(names.len(), 34.0f64)
    let from = [0u32, 0, 1, 2, 3, 0, 4, 5, 6, 7]
    let to = [1u32, 2, 3, 4, 4, 5, 6, 6, 7, 8]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down
    options.spacing_between_layers = 32.0

    // the first step, on its own
    let result = stratum_core.layout(widths[0..1], heights[0..1], [], [], options)?
    let lines = 0u64

    for boxes in 2..names.len() + 1 {
        while lines < to.len() && to[lines].to_u64() < boxes { lines = lines + 1 }
        // where the middle of each box was, across the flow. the new box has none
        let previous = [if i < boxes - 1 { result.y[i] + heights[i] / 2.0 } else { std.f64.NAN } for i in 0..boxes]
        result = stratum_core.layout(
            widths[0..boxes], heights[0..boxes], from[0..lines], to[0..lines], options,
            previous: previous,
        )?
    }

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\n")?
    }
}
```

### A website, found page by page

Live: https://tanishq-kumar.github.io/stratum/guide/crawler.html

some graphs grow for minutes. every new page gets a full new layout here, one after the other.

- full layouts: nothing is patched. the whole graph is laid out again for every page, so it never gets messy over time.
- in a real app: call it when a message comes in. if hundreds arrive at once, do one layout per frame.
- very big graphs: above a few thousand boxes, use plain arrays, or run it in a worker.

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

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let pages = 30u64
    let seed = 7u64
    let widths = Vec.filled(pages, 44.0f64)
    let heights = Vec.filled(pages, 28.0f64)

    // every new page has a link from one of the first 12
    let from = Vec.new<u32>()
    let to = [page.to_u32() for page in 1..pages]
    for page in 1..pages {
        seed = seed * 16807 % 2147483647
        from.push((seed.to_f64() / 2147483647.0 * std.num.min(page, 12).to_f64()).to_u32())
    }

    let options = stratum_core.default_options()
    options.direction = 2 // 2 down, 0 right
    options.layering = 1 // network simplex
    options.node_placement = 1 // brandes koepf
    options.spacing_between_layers = 40.0

    // the first page, on its own
    let result = stratum_core.layout(widths[0..1], heights[0..1], [], [], options)?

    for boxes in 2..pages + 1 {
        // where the middle of each box was, across the flow. the new box has none
        let previous = [if i < boxes - 1 { result.x[i] + widths[i] / 2.0 } else { std.f64.NAN } for i in 0..boxes]
        result = stratum_core.layout(
            widths[0..boxes], heights[0..boxes], from[0..boxes - 1], to[0..boxes - 1], options,
            previous: previous,
        )?
    }

    for i in 0..pages {
        std.sys.Stdio.write_out("page $i: ${result.x[i]}, ${result.y[i]}\n")?
    }
}
```

### When someone drags a box

Live: https://tanishq-kumar.github.io/stratum/guide/drag.html

a new layout would move boxes that somebody put in place. this only finds new paths for the lines, and every box stays where it is.

- places go in: `routeEdges()` takes boxes with their `x` and `y`, for example from your last layout. it gives back only lines.
- the last paths: hand them in as `previous`. lines that still fit stay as they are, so the picture stays calm.
- while it moves: `dragging` keeps every step about equally quick. call it once more without it when the box is let go, and hard lines get their best path too. over 1,000 boxes that last call can be slow.
- with groups: give a box its `parentId`. all positions are absolute, also in groups. lines go around groups they do not belong to.
- in React Flow: `routeReactFlow(nodes, edges, { previous })` does the same in `onNodesChange`. it sees by itself which box is being dragged.
- try it: there is a graph to drag on the main page, and free move in the playground uses it too.

```js
import { initStratum, layout, routeEdges } from "stratum-layout";

await initStratum();

const edges = [
  { source: "soil sensor", target: "decide" },
  { source: "forecast", target: "decide" },
  { source: "decide", target: "pump" },
  { source: "decide", target: "phone" },
  { source: "pump", target: "log" },
  { source: "phone", target: "log" },
];
const names = ["soil sensor", "forecast", "decide", "pump", "phone", "log"];

let { nodes, edges: paths } = layout(
  names.map((id) => ({ id, width: 108, height: 36 })),
  edges,
  { direction: "RIGHT", spacingNodeNode: 50, spacingBetweenLayers: 60 },
);

// someone drags a box, a bit further at every step
for (let step = 0; step < 16; step++) {
  nodes = nodes.map((n) => (n.id === "decide" ? { ...n, y: n.y + 10 } : n));
  paths = routeEdges(nodes, edges, {
    direction: "RIGHT",
    previous: paths,
    dragging: true,
  }).edges;
}

// and lets it go
paths = routeEdges(nodes, edges, { direction: "RIGHT", previous: paths }).edges;
```

```python
import stratum

edges = [
    {"source": "soil sensor", "target": "decide"},
    {"source": "forecast", "target": "decide"},
    {"source": "decide", "target": "pump"},
    {"source": "decide", "target": "phone"},
    {"source": "pump", "target": "log"},
    {"source": "phone", "target": "log"},
]
names = ["soil sensor", "forecast", "decide", "pump", "phone", "log"]

result = stratum.layout(
    [{"id": n, "width": 108, "height": 36} for n in names],
    edges,
    direction="RIGHT",
    spacing_node_node=50,
    spacing_node_between_layers=60,
)
nodes, paths = result["nodes"], result["edges"]

# someone drags a box, a bit further at every step
box = next(n for n in nodes if n["id"] == "decide")
for step in range(16):
    box["y"] += 10
    paths = stratum.route_edges(
        nodes, edges, direction="RIGHT", previous=paths, dragging=True
    )

# and lets it go
paths = stratum.route_edges(nodes, edges, direction="RIGHT", previous=paths)
```

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError, stratum_core.RouteError } {
    let names = ["soil sensor", "forecast", "decide", "pump", "phone", "log"]
    let widths = Vec.filled(names.len(), 108.0f64)
    let heights = Vec.filled(names.len(), 36.0f64)
    let from = [0u32, 1, 2, 2, 3, 4]
    let to = [2u32, 2, 3, 4, 5, 5]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down
    options.spacing_node_node = 50.0
    options.spacing_between_layers = 60.0

    let result = stratum_core.layout(widths, heights, from, to, options)?
    let x = [v for v in result.x]
    let y = [v for v in result.y]

    // the router remembers the last paths by itself
    let router = stratum_core.router_new()

    // someone drags a box, a bit further at every step
    for step in 0..16 {
        y[2] = y[2] + 10.0
        let moving = stratum_core.route_paths(
            mut router, x, y, widths, heights, from, to, direction: 0, dragging: true,
        )?
    }

    // and lets it go
    let paths = stratum_core.route_paths(mut router, x, y, widths, heights, from, to, direction: 0)?
    for e in 0..paths.len() {
        std.sys.Stdio.write_out("${names[from[e].to_u64()]} to ${names[to[e].to_u64()]}: ${paths[e].len()} points\n")?
    }
}
```

### React Flow

Live: https://tanishq-kumar.github.io/stratum/guide/react-flow.html

hand in the nodes and edges you already have. they come back with positions, ready for React Flow.

- positions: are relative to the parent, as React Flow expects. everything else on your nodes stays as it was.
- sizes: React Flow measures your nodes after the first render. lay out after that, or set `width` and `height` yourself.
- groups: give a group the size that came back: `style: { ...node.style, ...node.measured }`.
- lines: React Flow draws its own. to show the ones from Stratum, use a custom edge: the full example has it.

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

### Draw it as an SVG

Live: https://tanishq-kumar.github.io/stratum/guide/svg.html

Stratum gives you numbers. here is all it takes to turn them into a picture, for a website, a README or a report.

- lines first, then boxes: each line runs from the middle of one box to the middle of the next. boxes are drawn on top, so the ends are hidden.
- the size is known: `width` and `height` of the result go right into the `viewBox`.
- in Python and Blood it is one call: `to_svg()` draws it for you, with arrowheads. pick one of three themes, or use your own colors.
- names from people: in JavaScript, escape `<` and `&` in the names before you put them into an SVG. `to_svg()` does that for you.

```js
import { initStratum, layout } from "stratum-layout";

await initStratum();

const nodes = ["write", "stamp", "post box", "plane", "train", "home"].map((id) => ({
  id, width: 96, height: 40,
}));
const edges = [
  ["write", "stamp"], ["stamp", "post box"], ["post box", "plane"],
  ["post box", "train"], ["plane", "home"], ["train", "home"],
].map(([source, target]) => ({ source, target }));

const { width, height, ...result } = layout(nodes, edges, {
  direction: "RIGHT", spacingNodeNode: 24, spacingBetweenLayers: 36,
});

const box = new Map(result.nodes.map((n) => [n.id, n]));
const middle = (n) => [n.x + n.width / 2, n.y + n.height / 2];

const lines = result.edges.map((e) => {
  const points = [middle(box.get(e.source)), ...e.bends, middle(box.get(e.target))];
  return `<polyline points="${points.join(" ")}" fill="none" stroke="#ff4258" stroke-width="2"/>`;
});
const boxes = result.nodes.map((n) => `
  <rect x="${n.x}" y="${n.y}" width="96" height="40" rx="4" fill="#1c1a19" stroke="#ff4258"/>
  <text x="${n.x + 48}" y="${n.y + 25}" text-anchor="middle" fill="#ffffff">${n.id}</text>`);

console.log(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="monospace" font-size="14">
${lines.join("")}${boxes.join("")}
</svg>`);
```

```python
import stratum

names = ["write", "stamp", "post box", "plane", "train", "home"]
nodes = [{"id": n, "width": 96, "height": 40} for n in names]
edges = [
    {"source": a, "target": b}
    for a, b in [
        ("write", "stamp"), ("stamp", "post box"), ("post box", "plane"),
        ("post box", "train"), ("plane", "home"), ("train", "home"),
    ]
]

result = stratum.layout(
    nodes,
    edges,
    direction="RIGHT",
    spacing_node_node=24,
    spacing_node_between_layers=36,
)

with open("letter.svg", "w") as f:
    f.write(stratum.to_svg(result, theme="blood"))
```

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["write", "stamp", "post box", "plane", "train", "home"]
    let widths = Vec.filled(names.len(), 96.0f64)
    let heights = Vec.filled(names.len(), 40.0f64)
    let from = [0u32, 1, 2, 2, 3, 4]
    let to = [1u32, 2, 3, 4, 5, 5]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down
    options.spacing_node_node = 24.0
    options.spacing_between_layers = 36.0

    let result = stratum_core.layout(widths, heights, from, to, options)?

    // .{} stands for groups, labels and ports, and [] for the texts of the labels. this graph has none
    let svg = stratum_core.to_svg(
        result, names, from, to, options, .{}, [],
        theme: .Blood,
    )
    std.sys.Stdio.write_out(svg)?
}
```

### Tidy an Obsidian canvas

Live: https://tanishq-kumar.github.io/stratum/guide/canvas.html

a .canvas file is plain JSON. read it, hand it in, and write the result back.

- what changes: only `x` and `y` of the cards. text, colors and links stay.
- the lines: Obsidian draws its own curves between the cards.
- try it on a copy: keep a copy of the file the first time, and close it in Obsidian before you write to it.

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

### Thousands of boxes

Live: https://tanishq-kumar.github.io/stratum/guide/big.html

for big graphs, skip the objects and hand in plain arrays of numbers. the engine works on those directly.

- an edge is two numbers: the index of its two boxes. there are no ids to look up.
- what comes back: `x` and `y` are arrays too. box 7 is at `x[7]`, `y[7]`.
- the lines: `bendX` and `bendY` hold the corners of all lines, one after the other. line 3 starts at `bendStart[3]` and has `bendLen[3]` of them.
- faster still: `initStratum({ variant: "fast" })` loads a build that is a bit bigger and quicker. this page uses it.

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
    stratum.LayoutOptions(direction="RIGHT"),
)
print("the last box is at", result.x[-1], result.y[-1])
```

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let count = 2000u64
    let widths = Vec.filled(count, 60.0f64)
    let heights = Vec.filled(count, 24.0f64)

    // every box points at a later one, close to it
    let from = [(i - 1 - std.num.min(i - 1, i * 7919 % 40)).to_u32() for i in 1..count]
    let to = [i.to_u32() for i in 1..count]

    let options = stratum_core.default_options()
    options.direction = 0 // 0 right, 2 down

    let result = stratum_core.layout(widths, heights, from, to, options)?

    std.sys.Stdio.write_out("the last box: ${result.x[count - 1]}, ${result.y[count - 1]}\n")?
}
```

### Lay out the same graph again and again

Live: https://tanishq-kumar.github.io/stratum/guide/memory.html

a slider, a live size, a growing box: when you lay out one big graph many times, keep it in the memory of the engine. nothing is copied in or out.

- write into it: `createGraph()` gives you empty arrays for the sizes and lines. fill them once, and later change only what changed.
- read from it: after `layout()`, the places are in `graph.x` and `graph.y`. they stay until the next layout of this graph.
- always ask the graph: write `graph.x[i]`, and do not keep `const x = graph.x`. when the memory grows, old arrays are empty.
- give it back: `graph.free()` when you no longer need it. JavaScript does not clean up this memory for you.
- when it is worth it: for 10,000 boxes, work around the layout takes 0.03 ms instead of 1.9 ms with `layout()`. for small graphs, `layout()` is easier and just as good.
- only in JavaScript: Blood has nothing to copy, and Python reads your arrays directly with `layout_buffers()`. groups do not work here yet.

```js
import { initStratum, createGraph } from "stratum-layout";

await initStratum();

const count = 60;
const graph = createGraph(count, count - 1);
graph.widths.fill(60);
graph.heights.fill(24);

// a tree: each box leads to two more
for (let i = 1; i < count; i++) {
  graph.from[i - 1] = (i - 1) >> 1;
  graph.to[i - 1] = i;
}

for (const space of [10, 20, 30, 40, 50]) {
  graph.layout({ direction: "RIGHT", spacingBetweenLayers: space });
}
console.log("the last box is at", graph.x[count - 1], graph.y[count - 1]);

graph.free(); // when you no longer need it
```

### Coming from elkjs

Live: https://tanishq-kumar.github.io/stratum/guide/elkjs.html

change one import, and keep the graph you already build. it covers common layered graphs, not all of ELK.

- one line changes: `stratum-layout/elk` takes the same JSON, and gives it back with `x`, `y` and `sections`. the first `layout()` loads the engine by itself.
- a new graph comes back: elkjs writes into the graph you hand in. Stratum leaves it alone, so read the result, not the input.
- not the same drawing: it is another engine. boxes and lines can end up in other places than before, so look at your own graphs before you ship it.

Works:

- boxes, edges, ports and edge labels, also with `children` inside `children`
- direction, padding, and the space between boxes and layers
- the three edge routings: orthogonal, polyline and splines
- network simplex and longest path layers, Brandes-Köpf and simple placement, thoroughness
- option names with `elk.` or `org.eclipse.elk.`, and `defaultLayoutOptions`

Different or missing:

- only the layered algorithm. force, stress, radial and mrtree are missing
- `cytoscape-elk` does not work with it, because it reads the graph it handed in
- only the first label of an edge is placed
- fixed port positions are ignored, and `elk.padding` uses its largest side for all four
- with groups, polylines and splines can cross other boxes
- a box without a size is 100 by 40. in elkjs it is 0 by 0

```js
// before: import ELK from "elkjs/lib/elk.bundled.js";
import ELK from "stratum-layout/elk";

const elk = new ELK();

const box = (id) => ({ id, width: 100, height: 36 });
const line = (a, b) => ({ id: `${a} to ${b}`, sources: [a], targets: [b] });

const graph = await elk.layout({
  id: "root",
  layoutOptions: {
    "elk.algorithm": "layered",
    "elk.hierarchyHandling": "INCLUDE_CHILDREN",
    "elk.direction": "RIGHT",
    "elk.spacing.nodeNode": "24",
    "elk.layered.spacing.nodeNodeBetweenLayers": "40",
  },
  children: [
    box("upload"),
    { id: "checks", children: [box("virus scan"), box("file type")] },
    box("resize"),
    box("save"),
  ],
  edges: [
    line("upload", "virus scan"), line("upload", "file type"),
    line("virus scan", "resize"), line("file type", "resize"),
    line("resize", "save"),
  ],
});

graph.children[0].x; // the top left corner, as before
```

### Coming from dagre

Live: https://tanishq-kumar.github.io/stratum/guide/dagre.html

change the import and load the engine once. your graph code stays as it is.

- two lines change: `stratum-layout/dagre` has the same `Graph` and `layout()`. the engine is WebAssembly, so call `initStratum()` once, before the first layout.
- x and y are the center: as in dagre. code that does `x - width / 2` keeps working.
- set the ranker: dagre uses `network-simplex` by itself. Stratum uses the faster longest path unless you ask for it.
- with React Flow: if dagre only sits in a helper for React Flow, you do not need it. reactFlow() takes your nodes and edges directly, also with groups.

Works:

- nodes, edges, groups with `setParent()`, and more than one edge between two nodes
- `rankdir`, `nodesep`, `ranksep`, `marginx`, `marginy` and `ranker`
- edge labels with a `width` and `height` get their own room
- edge `points`, from border to border

Different or missing:

- `minlen`, `weight`, `labelpos`, `edgesep`, `align` and `acyclicer` are ignored
- some `Graph` methods are missing, such as `removeEdge`, `hasEdge`, `successors`, `predecessors` and `setPath`
- `graphlib.alg` is missing
- edges have mostly right angles. dagre gives points for a curve

```js
// before: import dagre from "@dagrejs/dagre";
import dagre from "stratum-layout/dagre";

await dagre.initStratum(); // new: once, before the first layout

const g = new dagre.graphlib.Graph();
g.setGraph({ rankdir: "LR", nodesep: 24, ranksep: 44, ranker: "network-simplex" });
g.setDefaultEdgeLabel(() => ({}));

for (const id of ["question", "search", "memory", "model", "check", "answer"]) {
  g.setNode(id, { width: 92, height: 36 });
}
g.setEdge("question", "search");
g.setEdge("question", "memory");
g.setEdge("search", "model");
g.setEdge("memory", "model");
g.setEdge("model", "check");
g.setEdge("check", "search"); // not sure yet, so look again
g.setEdge("check", "answer");

dagre.layout(g);

g.node("answer").x; // the center of the box, as before
```

### A NetworkX graph

Live: https://tanishq-kumar.github.io/stratum/guide/networkx.html

if your graph already lives in NetworkX, there is nothing to convert.

- sizes: `default_width` and `default_height` are used for all boxes. a node with its own `width` and `height` keeps them.
- only the positions: `return_positions_only=True` gives the positions alone, for `nx.draw()`.

```python
import networkx as nx
import stratum

g = nx.DiGraph()
nx.add_path(g, ["flour", "dough", "bake", "bread"])
nx.add_path(g, ["water", "dough"])
nx.add_path(g, ["yeast", "dough"])
nx.add_path(g, ["butter", "sandwich"])
nx.add_path(g, ["bread", "sandwich"])

result = stratum.from_networkx(g, direction="RIGHT", default_width=88, default_height=34)
```

### A Graphviz file

Live: https://tanishq-kumar.github.io/stratum/guide/dot.html

an old .dot file, laid out again. Graphviz itself does not have to be installed.

- what is read: boxes, lines, labels and `rankdir`. colors and fonts are yours to draw.
- from a file: read the text first: `stratum.dot_layout(open("build.dot").read())`.

```python
import stratum

result = stratum.dot_layout("""
digraph {
  rankdir=LR;
  commit -> build -> test -> deploy;
  build -> scan -> deploy;
}
""", default_width=84, default_height=34)
```

### A PyTorch model

Live: https://tanishq-kumar.github.io/stratum/guide/pytorch.html

see how the data really flows through a model, with every skip and every gate.

- traced, not guessed: `torch.fx` follows the real operations in `forward()`.
- no extra packages: Stratum itself does not need PyTorch. it only reads the traced graph.
- big models: for a taste of whole models, see the model graphs.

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
```

### An ONNX model

Live: https://tanishq-kumar.github.io/stratum/guide/onnx.html

give it the path of an .onnx file. here a tiny model is made first, so you can run this as it is.

- one box per operation: its name is the kind of operation, and the name it has in the file.
- weights: are left out, because they would hide the shape of the model. `include_initializers=True` shows them.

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
```

### Out to Mermaid and Graphviz

Live: https://tanishq-kumar.github.io/stratum/guide/mermaid.html

sometimes you want text instead: for a README on GitHub, or for a tool that reads DOT.

- they lay it out themselves: only the boxes and lines go over, not the positions.
- in a README: put the text in a code block with the language `mermaid`, and GitHub draws it.

```python
import stratum

nodes = [{"id": n, "width": 80, "height": 34} for n in ["idea", "draft", "post"]]
edges = [{"source": "idea", "target": "draft"}, {"source": "draft", "target": "post"}]
result = stratum.layout(nodes, edges)

print(stratum.to_mermaid(nodes, edges))
```

### From the terminal

Live: https://tanishq-kumar.github.io/stratum/guide/terminal.html

one small program, nothing to install. JSON in, a picture out. good for scripts and CI.

- other computers: there are also downloads for linux-arm64, macos-arm64 and Windows on the releases page.
- sizes: a box without a size is 100 by 40.
- what it cannot do yet: groups, ports and labels. use JavaScript or Python for those.

```bash
curl -fL https://github.com/tanishq-kumar/stratum/releases/latest/download/stratum-linux-x86_64.tar.gz | tar xz
cd stratum-linux-x86_64

echo '{
  "nodes": [{"id": "push"}, {"id": "test"}, {"id": "lint"}, {"id": "ship"}],
  "edges": [
    {"source": "push", "target": "test"}, {"source": "push", "target": "lint"},
    {"source": "test", "target": "ship"}, {"source": "lint", "target": "ship"}
  ]
}' | ./stratum layout - --direction RIGHT --routing orthogonal --svg ship.svg
```

### From C

Live: https://tanishq-kumar.github.io/stratum/guide/c.html

and from every language that can call C: Rust, Go, Zig, Swift. the library and its header are in the same download as the terminal program.

- you own the memory: you hand in the arrays that the answer goes into. nothing has to be freed by Stratum.
- ask for the size: `stratum_max_bends()` says how much room the lines can need.
- check the status: `size.status` is 0 when all went well.

```c
#include <stdio.h>
#include <stdlib.h>
#include "stratum.h"

int main(void) {
    double w[] = {100, 100, 100}, h[] = {40, 40, 40};
    uint32_t from[] = {0, 0}, to[] = {1, 2};
    stratum_core_StratumOptions options = {
        .direction = 0, // 0 right, 2 down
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

### From Blood

Live: https://tanishq-kumar.github.io/stratum/guide/blood.html

the engine itself, without anything in between. this is the language that Stratum is written in.

- one call is enough: `layout()` returns the whole result, as in the other examples. use this page if you lay out graphs many times per second.
- a workspace: keeps its memory between layouts. once it is warm, laying out again needs no new memory.
- start small: start here, tree, groups and first and last have a Blood tab with a full program.
- the capability: `Scheduler` is for laying out separate parts of a graph at the same time.

```blood
namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    let count = 31u64
    let widths = Vec.filled(count, 40.0f64)
    let heights = Vec.filled(count, 24.0f64)
    let from = [((i - 1) / 2).to_u32() for i in 1..count]
    let to = [i.to_u32() for i in 1..count]

    let options = stratum_core.default_options()
    options.direction = 2 // 2 down, 0 right

    // you own the memory that the answer goes into
    let bends = stratum_core.max_bend_count(count, from, to)
    let x = Vec.filled(count, 0.0f64)
    let y = Vec.filled(count, 0.0f64)
    let bend_start = Vec.filled(from.len(), 0u32)
    let bend_len = Vec.filled(from.len(), 0u32)
    let bend_x = Vec.filled(bends, 0.0f64)
    let bend_y = Vec.filled(bends, 0.0f64)

    // the workspace keeps its memory, so the next layouts reuse it
    let workspace = stratum_core.workspace_new()

    for step in 1..6 {
        options.spacing_node_node = step.to_f64() * 10.0
        let size = stratum_core.layout_flat_with_workspace(
            mut workspace, widths, heights, from, to, options,
            mut x, mut y, mut bend_start, mut bend_len, mut bend_x, mut bend_y,
        )
        std.sys.Stdio.write_out("space $step: ${size.width} by ${size.height}\n")?
    }
}
```

## Limits and compatibility

|  | JavaScript | Python | Blood | C | terminal |
| --- | --- | --- | --- | --- | --- |
| boxes, lines and self-loops | yes | yes | yes | yes | yes |
| corners, straight lines and curves | yes | yes | yes | yes | yes |
| first and last layer | yes | yes | yes | yes | yes |
| groups | yes | yes | yes | yes | no |
| ports | yes | yes | yes | yes | no |
| room for edge labels | yes | yes | yes | yes | no |
| places edge labels for you | yes | yes | yes | yes | no |
| previous | yes | yes | yes | yes | no |
| new paths while you drag | yes | yes | yes | yes | no |
| draws an SVG | no | yes | yes | yes | yes |

- layered is the only layout: it is made for graphs with a direction. for networks like friends of friends, or for radial and circular pictures, use another library.
- it does not draw: you get positions, line routes and label places. Python, Blood, C and the terminal can also draw an SVG.
- first and last layer, and previous: they are ignored in graphs with groups. they only work without groups for now.
- straight lines and curves: they can cross other boxes. corners go around every box.
- previous keeps the order, not the place: boxes that share a layer do not swap. they can still move a little to make room. to keep every place, find new paths instead of a new layout.
- new paths are corners only: straight lines and curves only come from a layout.
- very tight places: lines that share a way run side by side. where there is almost no room, they can still share a part. if boxes lie on top of each other, some lines have to cross a box.
- letting go of a box in a big graph: every step of a drag is quick, but the call after it looks at all lines again. for 1,000 boxes it takes 0.1 to 0.4 seconds, and for 2,000 up to 3 seconds if many lines are long. there, keep `dragging` on, or make that call in a worker.
- long lines over 2,048 boxes: the engine then stops saving room for every long line. those lines still go around the boxes, but some take a detour past the outside.
- common graphs work, not everything: each page has the full list: from elkjs and from dagre.
- the picture will be different: it is another engine. the same graph gets other positions.
- JavaScript: everywhere with WebAssembly: browsers, Node, Bun and Deno. Vite 8 works as it is. Vite 5 to 7 need one line in their config.
- Python: 3.11 or newer.
- Python, C and terminal: Linux with glibc 2.28 or newer and Windows, on x86-64 and arm64. macOS 15 or newer on Apple silicon. not Alpine Linux or Intel Macs.

## When it goes wrong

- it says Stratum WASM is not initialized: load the engine once, before the first layout. `await initStratum();`
- boxes overlap in my app: the sizes you hand in are smaller than what you draw. measure your boxes first. `const width = element.offsetWidth;` `const height = element.offsetHeight;` `const node = { id: "a", width, height };`
- groups are ignored: layout() is for graphs without groups. there is another function for those. `layoutCompound(nodes, edges);` `reactFlow(nodes, edges); // for React Flow`
- the lines look different in React Flow: React Flow draws its own lines. draw them with a custom edge, from these three. `const { sourcePoint, bendPoints, targetPoint } = edge;`
- a group in React Flow has no size: give it the size that came back. `style: { ...node.style, ...node.measured }`
- the WASM file is not found in Vite 5, 6 or 7: add one line to vite.config.js. Vite 8 does not need it. `optimizeDeps: { exclude: ["stratum-layout"] }`
- boxes still move a little with previous: it keeps their order, not their exact place. to keep every place, find new paths for the lines instead. `const { edges: paths } = routeEdges(nodes, edges, { previous: last });`
- my graph has no direction: Stratum only does layers for now. for friends of friends, use another library.

## More

- [React Flow, with ports, drawn routes and labels](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/docs/react-flow.md)
- [TypeScript types](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/packages/js/src/index.d.ts)
- [README](https://raw.githubusercontent.com/tanishq-kumar/stratum/main/README.md)
