"""The code of the changelog, in every language. tools/guide.py puts it into changelog.html, at <!-- code v... -->."""

CHANGES = {}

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

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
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

    // you own the memory that the answer goes into. ports need 6 more bends per line
    let bends = stratum_core.max_bend_count_compound(parents, from, to) + 6 * from.len()
    let x = Vec.filled(names.len(), 0.0f64)
    let y = Vec.filled(names.len(), 0.0f64)
    let w = Vec.filled(names.len(), 0.0f64)
    let h = Vec.filled(names.len(), 0.0f64)
    let bend_start = Vec.filled(from.len(), 0u32)
    let bend_len = Vec.filled(from.len(), 0u32)
    let bend_x = Vec.filled(bends, 0.0f64)
    let bend_y = Vec.filled(bends, 0.0f64)
    let label_room = Vec.filled(4 * from.len(), 0.0f64)
    let workspace = stratum_core.workspace_new()

    stratum_core.layout_compound_ex_with_workspace(
        mut workspace, widths, heights, parents, from, to, options,
        24.0, 28.0, // room inside a group, and for its name
        label_widths, label_heights, sides, offsets,
        mut x, mut y, mut w, mut h,
        mut bend_start, mut bend_len, mut bend_x, mut bend_y, mut label_room,
    )

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${x[i]}, ${y[i]}, ${w[i]} by ${h[i]}\\n")?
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

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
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

    // you own the memory that the answer goes into
    let bends = stratum_core.max_bend_count(names.len(), from, to)
    let x = Vec.filled(names.len(), 0.0f64)
    let y = Vec.filled(names.len(), 0.0f64)
    let bend_start = Vec.filled(from.len(), 0u32)
    let bend_len = Vec.filled(from.len(), 0u32)
    let bend_x = Vec.filled(bends, 0.0f64)
    let bend_y = Vec.filled(bends, 0.0f64)
    let room_start = Vec.filled(labels.len(), 0.0f64)
    let room_end = Vec.filled(labels.len(), 0.0f64)
    let workspace = stratum_core.workspace_new()

    // [] is for what this graph does not use: first and last, ports, previous
    stratum_core.layout_flat_ex_with_workspace(
        mut workspace, widths, heights, from, to,
        [], label_widths, label_heights, [], [], [], options,
        mut x, mut y, mut bend_start, mut bend_len, mut bend_x, mut bend_y,
        mut room_start, mut room_end,
    )

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${x[i]}, ${y[i]}\\n")?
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

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    let names = ["orders", "stock", "sales", "email", "report", "review"]
    let widths = Vec.filled(names.len(), 80.0f64)
    let heights = Vec.filled(names.len(), 32.0f64)
    let from = [0u32, 1, 0, 2, 5]
    let to = [2u32, 2, 3, 4, 4]

    let options = stratum_core.default_options()
    options.layering = 1 // network simplex

    // you own the memory that the answer goes into
    let bends = stratum_core.max_bend_count(names.len(), from, to)
    let x = Vec.filled(names.len(), 0.0f64)
    let y = Vec.filled(names.len(), 0.0f64)
    let bend_start = Vec.filled(from.len(), 0u32)
    let bend_len = Vec.filled(from.len(), 0u32)
    let bend_x = Vec.filled(bends, 0.0f64)
    let bend_y = Vec.filled(bends, 0.0f64)
    let room_start = Vec.new<f64>() // only for labels
    let room_end = Vec.new<f64>()
    let workspace = stratum_core.workspace_new()

    // the first five boxes and four lines
    stratum_core.layout_flat_with_workspace(
        mut workspace, widths[0..5], heights[0..5], from[0..4], to[0..4], options,
        mut x, mut y, mut bend_start, mut bend_len, mut bend_x, mut bend_y,
    )

    // where the middle of each box was, across the flow. the review has none
    let previous = [if i < 5 { y[i] + heights[i] / 2.0 } else { std.f64.NAN } for i in 0..names.len()]

    // put a review between sales and report
    to[3] = 5
    stratum_core.layout_flat_ex_with_workspace(
        mut workspace, widths, heights, from, to,
        [], [], [], [], [], previous, options,
        mut x, mut y, mut bend_start, mut bend_len, mut bend_x, mut bend_y,
        mut room_start, mut room_end,
    )

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${x[i]}, ${y[i]}\\n")?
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

pub fn main() needs { std.sys.Stdio } fails { std.sys.IoError } {
    let names = ["api", "auth", "database", "queue", "ui kit", "web app", "worker"]
    let widths = Vec.filled(names.len(), 90.0f64)
    let heights = Vec.filled(names.len(), 32.0f64)

    // what needs what, by its place in the list: 5 to 0 is web app to api
    let from = [5u32, 5, 6, 6, 0, 0, 3]
    let to = [0u32, 4, 0, 3, 2, 1, 2]

    let options = stratum_core.default_options()
    options.direction = 2 // down

    // you own the memory that the answer goes into
    let bends = stratum_core.max_bend_count(names.len(), from, to)
    let x = Vec.filled(names.len(), 0.0f64)
    let y = Vec.filled(names.len(), 0.0f64)
    let bend_start = Vec.filled(from.len(), 0u32)
    let bend_len = Vec.filled(from.len(), 0u32)
    let bend_x = Vec.filled(bends, 0.0f64)
    let bend_y = Vec.filled(bends, 0.0f64)

    stratum_core.layout_flat(
        widths, heights, from, to, options,
        mut x, mut y, mut bend_start, mut bend_len, mut bend_x, mut bend_y,
    )

    for i in 0..names.len() {
        std.sys.Stdio.write_out("${names[i]}: ${x[i]}, ${y[i]}\\n")?
    }
}''',
)
