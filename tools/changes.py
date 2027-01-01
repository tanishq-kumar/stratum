"""The code of the changelog, in every language. tools/guide.py puts it into changelog.html, at <!-- code v... -->."""

CHANGES = {}

CHANGES["v0.3.0"] = dict(
    js='''import { initStratum, layout, routeEdges } from "stratum-layout";

await initStratum();

const next = {
  idea: ["script"],
  script: ["money", "actors", "poster"],
  money: ["film it"],
  actors: ["film it"],
  "film it": ["cut", "music"],
  cut: ["cinema"],
  music: ["cinema"],
  poster: ["cinema"],
};
const names = [...Object.keys(next), "cinema"];
const edges = Object.entries(next).flatMap(([source, all]) => all.map((target) => ({ source, target })));

const { nodes, edges: lines } = layout(
  names.map((id) => ({ id, width: 88, height: 34 })),
  edges,
  { spacingNodeNode: 34, spacingBetweenLayers: 60 },
);
let paths = lines;

// call this at every step of a drag, and once more when the box is let go
function move(id, x, y, dragging) {
  Object.assign(nodes.find((n) => n.id === id), { x, y });
  paths = routeEdges(nodes, edges, { previous: paths, dragging }).edges;
  // draw each line: sourcePoint, then bends, then targetPoint
}''',
    py='''import stratum

after = {
    "idea": ["script"],
    "script": ["money", "actors", "poster"],
    "money": ["film it"],
    "actors": ["film it"],
    "film it": ["cut", "music"],
    "cut": ["cinema"],
    "music": ["cinema"],
    "poster": ["cinema"],
}
names = [*after, "cinema"]
edges = [{"source": a, "target": b} for a, steps in after.items() for b in steps]

result = stratum.layout(
    [{"id": n, "width": 88, "height": 34} for n in names],
    edges,
    spacing_node_node=34,
    spacing_node_between_layers=60,
)
nodes, paths = result["nodes"], result["edges"]

# someone moved a box. only the lines change
cinema = next(n for n in nodes if n["id"] == "cinema")
cinema["x"] -= 200
cinema["y"] += 90
paths = stratum.route_edges(nodes, edges, previous=paths)

for p in paths:
    print(p["source"], "to", p["target"], p["source_point"], p["bends"], p["target_point"])''',
    blood='''namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError, stratum_core.RouteError } {
    let names = ["idea", "script", "money", "actors", "film it", "cut", "music", "poster", "cinema"]
    let widths = Vec.filled(names.len(), 88.0f64)
    let heights = Vec.filled(names.len(), 34.0f64)
    let from = [0u32, 1, 1, 1, 2, 3, 4, 4, 5, 6, 7]
    let to = [1u32, 2, 3, 7, 4, 4, 5, 6, 8, 8, 8]

    let options = stratum_core.default_options()
    options.spacing_node_node = 34.0
    options.spacing_between_layers = 60.0
    let result = stratum_core.layout(widths, heights, from, to, options)?

    // someone moved cinema. only the lines change
    let x = [v for v in result.x]
    let y = [v for v in result.y]
    x[8] = x[8] - 200.0
    y[8] = y[8] + 90.0

    // call it again with the same router after the next move
    let router = stratum_core.router_new()
    let paths = stratum_core.route_paths(mut router, x, y, widths, heights, from, to)?

    for e in 0..paths.len() {
        let points = paths[e]
        std.sys.Stdio.write_out("${names[from[e].to_u64()]} to ${names[to[e].to_u64()]}:")?
        for p in points { std.sys.Stdio.write_out(" ${p.x},${p.y}")? }
        std.sys.Stdio.write_out("\\n")?
    }
}''',
)

CHANGES["v0.2.4"] = dict(
    js='''import { initStratum, layout } from "stratum-layout";

await initStratum();

const box = (id) => ({ id, width: 96, height: 36 });
const edges = [
  { source: "order", target: "packed", label: "paid" },
  { source: "packed", target: "on the way", label: "picked up" },
  { source: "on the way", target: "delivered", label: "signed" },
  { source: "delivered", target: "refund", label: "sent back" },
  { source: "on the way", target: "packed", label: "wrong address" },
];

const result = layout(
  ["order", "packed", "on the way", "delivered", "refund"].map(box),
  edges,
  { spacingNodeNode: 24, spacingBetweenLayers: 32 },
);

// where to write the words
result.edges.forEach((e, i) => console.log(edges[i].label, e.labelPosition));''',
    py='''import stratum

steps = [
    ("order", "packed", "paid"),
    ("packed", "on the way", "picked up"),
    ("on the way", "delivered", "signed"),
    ("delivered", "refund", "sent back"),
    ("on the way", "packed", "wrong address"),
]
names = ["order", "packed", "on the way", "delivered", "refund"]

result = stratum.layout(
    [{"id": n, "width": 96, "height": 36} for n in names],
    [{"source": a, "target": b, "label": word} for a, b, word in steps],
    spacing_node_node=24,
    spacing_node_between_layers=32,
)

with open("parcel.svg", "w") as f:
    f.write(stratum.to_svg(result))''',
    blood='''namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["order", "packed", "on the way", "delivered", "refund"]
    let widths = Vec.filled(names.len(), 96.0f64)
    let heights = Vec.filled(names.len(), 36.0f64)
    let from = [0u32, 1, 2, 3, 2]
    let to = [1u32, 2, 3, 4, 1]

    let words = ["paid", "picked up", "signed", "sent back", "wrong address"]
    let word_widths = [word.len().to_f64() * 7.2 + 12.0 for word in words]
    let word_heights = Vec.filled(words.len(), 20.0f64)

    let options = stratum_core.default_options()
    options.spacing_node_node = 24.0
    options.spacing_between_layers = 32.0

    let result = stratum_core.layout(
        widths, heights, from, to, options,
        label_widths: word_widths, label_heights: word_heights,
    )?

    // new: result.labels has the place of each word, and to_svg draws it all
    let svg = stratum_core.to_svg(
        result, names, from, to, options,
        .{ label_widths: word_widths, label_heights: word_heights }, words,
    )
    std.sys.Stdio.write_out(svg)?
}''',
)

CHANGES["v0.2.3"] = dict(
    js='''import { initStratum, layout } from "stratum-layout";

await initStratum();

const next = {
  commit: ["lint", "test", "build"],
  lint: ["review"],
  test: ["review"],
  build: ["publish"],
  review: ["publish"],
};
const names = [...Object.keys(next), "publish"];

const { nodes, edges } = layout(
  names.map((id) => ({ id, width: 88, height: 36 })),
  Object.entries(next).flatMap(([source, all]) => all.map((target) => ({ source, target }))),
  { edgeRouting: "SPLINES", spacingNodeNode: 24, spacingBetweenLayers: 56 },
);''',
    py='''import stratum

names = ["commit", "lint", "test", "build", "review", "publish"]
steps = [
    ("commit", "lint"), ("commit", "test"), ("commit", "build"),
    ("lint", "review"), ("test", "review"), ("build", "publish"), ("review", "publish"),
]
result = stratum.layout(
    [{"id": n, "width": 88, "height": 36} for n in names],
    [{"source": a, "target": b} for a, b in steps],
    edge_routing="SPLINES",
    spacing_node_node=24,
    spacing_node_between_layers=56,
)

# name the colors you want to change. the rest comes from the theme
blue = {"base": "blood", "node_stroke": "#7c9cff", "edge": "#7c9cff"}
with open("release.svg", "w") as f:
    f.write(stratum.to_svg(result, theme=blue))''',
    blood='''namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["commit", "lint", "test", "build", "review", "publish"]
    let widths = Vec.filled(names.len(), 88.0f64)
    let heights = Vec.filled(names.len(), 36.0f64)
    let from = [0u32, 0, 0, 1, 2, 3, 4]
    let to = [1u32, 2, 3, 4, 4, 5, 5]

    let options = stratum_core.default_options()
    options.edge_routing = 2 // curves
    options.spacing_node_node = 24.0
    options.spacing_between_layers = 56.0

    // new: one call returns the whole result
    let result = stratum_core.layout(widths, heights, from, to, options)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\\n")?
    }
}''',
)

CHANGES["v0.2.2"] = dict(
    js='''import { initStratum, layoutCompound } from "stratum-layout";

await initStratum();

const size = { width: 100, height: 32 };
const { nodes, edges } = layoutCompound(
  [
    { id: "message", ...size },
    { id: "triage", ...size, ports: [
      { id: "ask", side: "EAST", offset: 9 },
      { id: "pay", side: "EAST", offset: 23 },
    ] },
    { id: "tools" }, // a group. it grows to fit
    { id: "search docs", parentId: "tools", ...size },
    { id: "refund", parentId: "tools", ...size },
    { id: "reply", ...size },
  ],
  [
    { source: "message", target: "triage" },
    { source: "triage", sourcePort: "ask", target: "search docs", label: "question" },
    { source: "triage", sourcePort: "pay", target: "refund", label: "money back" },
    { source: "search docs", target: "search docs", label: "try again" },
    { source: "search docs", target: "reply", label: "answer" },
    { source: "refund", target: "reply", label: "receipt" },
  ],
  { direction: "RIGHT", spacingNodeNode: 24, spacingBetweenLayers: 32 },
);
edges[1].labelPosition; // { x, y, width, height, cx, cy }''',
    py='''import stratum

size = {"width": 100, "height": 32}
result = stratum.layout_compound(
    [
        {"id": "message", **size},
        {"id": "triage", **size, "ports": [
            {"id": "ask", "side": "EAST", "offset": 9},
            {"id": "pay", "side": "EAST", "offset": 23},
        ]},
        {"id": "tools"},  # a group. it grows to fit
        {"id": "search docs", "parent_id": "tools", **size},
        {"id": "refund", "parent_id": "tools", **size},
        {"id": "reply", **size},
    ],
    [
        {"source": "message", "target": "triage"},
        {"source": "triage", "source_port": "ask", "target": "search docs", "label": "question"},
        {"source": "triage", "source_port": "pay", "target": "refund", "label": "money back"},
        {"source": "search docs", "target": "search docs", "label": "try again"},
        {"source": "search docs", "target": "reply", "label": "answer"},
        {"source": "refund", "target": "reply", "label": "receipt"},
    ],
    direction="RIGHT",
    spacing_node_node=24,
    spacing_node_between_layers=32,
)
result["edges"][1]["label_position"]  # x, y, width, height, cx, cy''',
    blood='''namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["message", "triage", "tools", "search docs", "refund", "reply"]
    let parents = [-1i32, -1, -1, 2, 2, -1] // tools is a group. it grows to fit
    let widths = [100.0f64, 100.0, 0.0, 100.0, 100.0, 100.0]
    let heights = [32.0f64, 32.0, 0.0, 32.0, 32.0, 32.0]
    let from = [0u32, 1, 1, 3, 3, 4]
    let to = [1u32, 3, 4, 3, 5, 5]

    let labels = ["", "question", "money back", "try again", "answer", "receipt"]
    let label_widths = [if label.is_empty() { 0.0f64 } else { label.len().to_f64() * 7.2 + 12.0 } for label in labels]
    let label_heights = [if label.is_empty() { 0.0f64 } else { 20.0 } for label in labels]

    // where each line starts and ends: 0 no port, 3 right
    let sides = [0u8, 0, 3, 0, 3, 0, 0, 0, 0, 0, 0, 0]
    let offsets = [0.0f64, 0.0, 9.0, 0.0, 23.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0]

    let options = stratum_core.default_options()
    options.spacing_node_node = 24.0
    options.spacing_between_layers = 32.0

    let result = stratum_core.layout(
        widths, heights, from, to, options, parents: parents,
        label_widths: label_widths, label_heights: label_heights,
        port_sides: sides, port_offsets: offsets,
    )?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}, ${result.w[i]} by ${result.h[i]}\\n")?
    }
}''',
)

CHANGES["v0.2.1"] = dict(
    js='''import { initStratum, layout } from "stratum-layout";

await initStratum();

const size = { width: 80, height: 48 };
const { nodes, edges } = layout(
  ["branch", "draft", "review", "merged"].map((id) => ({ id, ...size })),
  [
    { source: "branch", target: "draft" },
    { source: "draft", target: "review", label: "ready" },
    { source: "review", target: "draft", label: "needs work" },
    { source: "review", target: "merged", label: "approved" },
  ],
  { direction: "RIGHT", spacingBetweenLayers: 32 },
);''',
    py='''import stratum

result = stratum.layout(
    [{"id": n, "width": 80, "height": 48} for n in ["branch", "draft", "review", "merged"]],
    [
        {"source": "branch", "target": "draft"},
        {"source": "draft", "target": "review", "label": "ready"},
        {"source": "review", "target": "draft", "label": "needs work"},
        {"source": "review", "target": "merged", "label": "approved"},
    ],
    direction="RIGHT",
    spacing_node_between_layers=32,
)''',
    blood='''namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["branch", "draft", "review", "merged"]
    let widths = Vec.filled(names.len(), 80.0f64)
    let heights = Vec.filled(names.len(), 48.0f64)
    let from = [0u32, 1, 2, 2]
    let to = [1u32, 2, 1, 3]

    let labels = ["", "ready", "needs work", "approved"]
    let label_widths = [if label.is_empty() { 0.0f64 } else { label.len().to_f64() * 7.2 + 12.0 } for label in labels]
    let label_heights = [if label.is_empty() { 0.0f64 } else { 20.0 } for label in labels]

    let options = stratum_core.default_options()
    options.spacing_between_layers = 32.0

    let result = stratum_core.layout(
        widths, heights, from, to, options,
        label_widths: label_widths, label_heights: label_heights,
    )?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\\n")?
    }
}''',
)

CHANGES["v0.2.0"] = dict(
    js='''import { initStratum, layout } from "stratum-layout";

await initStratum();

const box = (id) => ({ id, width: 80, height: 32 });
const line = (source, target) => ({ source, target });
const options = { layering: "network_simplex" };

const nodes = ["orders", "stock", "sales", "email", "report"].map(box);
const start = [line("orders", "sales"), line("stock", "sales"), line("orders", "email")];
const last = layout(nodes, [...start, line("sales", "report")], options);

// put a review between sales and report
const next = layout(
  [...nodes, box("review")],
  [...start, line("sales", "review"), line("review", "report")],
  { ...options, previous: last },
);''',
    py='''import stratum

def box(name):
    return {"id": name, "width": 80, "height": 32}

def line(source, target):
    return {"source": source, "target": target}

nodes = [box(n) for n in ["orders", "stock", "sales", "email", "report"]]
start = [line("orders", "sales"), line("stock", "sales"), line("orders", "email")]
last = stratum.layout(nodes, [*start, line("sales", "report")], layering="network_simplex")

# put a review between sales and report
result = stratum.layout(
    [*nodes, box("review")],
    [*start, line("sales", "review"), line("review", "report")],
    layering="network_simplex",
    previous=last,
)''',
    blood='''namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["orders", "stock", "sales", "email", "report", "review"]
    let widths = Vec.filled(names.len(), 80.0f64)
    let heights = Vec.filled(names.len(), 32.0f64)
    let from = [0u32, 1, 0, 2, 5]
    let to = [2u32, 2, 3, 4, 4]

    let options = stratum_core.default_options()
    options.layering = 1 // network simplex

    // the first five boxes and four lines
    let last = stratum_core.layout(widths[0..5], heights[0..5], from[0..4], to[0..4], options)?

    // where the middle of each box was, across the flow. the review has none
    let previous = [if i < 5 { last.y[i] + heights[i] / 2.0 } else { std.f64.NAN } for i in 0..names.len()]

    // put a review between sales and report
    to[3] = 5
    let result = stratum_core.layout(widths, heights, from, to, options, previous: previous)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\\n")?
    }
}''',
)

CHANGES["v0.1.0"] = dict(
    js='''import { initStratum, layout } from "stratum-layout";

await initStratum();

const needs = {
  "web app": ["api", "ui kit"],
  worker: ["api", "queue"],
  api: ["database", "auth"],
  queue: ["database"],
};
const names = [...new Set([...Object.keys(needs), ...Object.values(needs).flat()])].sort();

const { nodes, edges } = layout(
  names.map((id) => ({ id, width: 90, height: 32 })),
  Object.entries(needs).flatMap(([source, all]) => all.map((target) => ({ source, target }))),
  { direction: "DOWN" },
);''',
    py='''import stratum

needs = {
    "web app": ["api", "ui kit"],
    "worker": ["api", "queue"],
    "api": ["database", "auth"],
    "queue": ["database"],
}
names = sorted({*needs, *(d for deps in needs.values() for d in deps)})

result = stratum.layout(
    [{"id": n, "width": 90, "height": 32} for n in names],
    [{"source": a, "target": b} for a, deps in needs.items() for b in deps],
    direction="DOWN",
)
with open("needs.svg", "w") as f:
    f.write(stratum.to_svg(result, theme="light"))''',
    blood='''namespace hello

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {
    let names = ["api", "auth", "database", "queue", "ui kit", "web app", "worker"]
    let widths = Vec.filled(names.len(), 90.0f64)
    let heights = Vec.filled(names.len(), 32.0f64)

    // what needs what, by its place in the list: 5 to 0 is web app to api
    let from = [5u32, 5, 6, 6, 0, 0, 3]
    let to = [0u32, 4, 0, 3, 2, 1, 2]

    let options = stratum_core.default_options()
    options.direction = 2 // down

    let result = stratum_core.layout(widths, heights, from, to, options)?

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${result.x[i]}, ${result.y[i]}\\n")?
    }
}''',
)
