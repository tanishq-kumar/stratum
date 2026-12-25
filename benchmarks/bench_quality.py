"""Side-by-side Layout Quality + Speed Pareto Benchmark:
Stratum (Blood NS+BK & LP+Simple) vs py-layerd (Rust) vs elkjs vs dagre.

Measures exact geometric layout quality metrics alongside wall-time:
  - Node-node overlaps (AABB intersections — must be 0)
  - Geometric edge crossings (proper segment-segment intersections between non-incident edges)
  - Total routed edge length (Euclidean sum in px)
  - Bounding-box area (compactness in kpx^2)
  - Median wall-time (ms)

Run via:
    just bench-quality
"""

from __future__ import annotations

import json
import math
import random
import statistics
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
PY_LAYERD_PY = REPO_ROOT.parent / "py-layerd" / ".venv" / "bin" / "python"
JS_BENCH_DIR = Path("/tmp/stratum-js-bench")


def _build_fixtures() -> list[tuple[str, list[dict[str, Any]], list[dict[str, Any]]]]:
    fixtures: list[tuple[str, list[dict[str, Any]], list[dict[str, Any]]]] = []

    # 1. Pipeline-24 (realistic multi-stage workflow DAG with skip edges)
    n = 24
    nodes = [{"id": str(i), "width": 110.0, "height": 42.0} for i in range(n)]
    edges: list[dict[str, Any]] = []
    for i in range(n - 1):
        edges.append({"id": f"e{len(edges)}", "source": str(i), "target": str(i + 1)})
        if i % 3 == 0 and i + 4 < n:
            edges.append({"id": f"e{len(edges)}", "source": str(i), "target": str(i + 4)})
    fixtures.append(("pipeline-24", nodes, edges))

    # 2. Binary tree (63 nodes)
    n = 63
    nodes = [{"id": str(i), "width": 80.0, "height": 34.0} for i in range(n)]
    edges = [{"id": f"e{i}", "source": str(i // 2), "target": str(i)} for i in range(1, n)]
    fixtures.append(("tree-63", nodes, edges))

    # 3. Grid 8x8 (64 nodes, 112 edges)
    side = 8
    nodes = [{"id": str(i), "width": 70.0, "height": 32.0} for i in range(side * side)]
    edges = []
    for r in range(side):
        for c in range(side):
            u = r * side + c
            if c + 1 < side:
                edges.append({"id": f"e{len(edges)}", "source": str(u), "target": str(u + 1)})
            if r + 1 < side:
                edges.append({"id": f"e{len(edges)}", "source": str(u), "target": str(u + side)})
    fixtures.append(("grid-8x8", nodes, edges))

    # 4. Tangled bipartite 10x10 (20 nodes, 40 crossed edges)
    rng = random.Random(42)
    nodes = [{"id": str(i), "width": 64.0, "height": 28.0} for i in range(20)]
    pair_set: set[tuple[int, int]] = set()
    while len(pair_set) < 40:
        pair_set.add((rng.randint(0, 9), rng.randint(10, 19)))
    edges = [
        {"id": f"e{idx}", "source": str(u), "target": str(v)}
        for idx, (u, v) in enumerate(sorted(pair_set))
    ]
    fixtures.append(("bipartite-10x10", nodes, edges))

    # 5. Random layered DAG (99 nodes, 220 edges)
    rng = random.Random(7)
    n = 100
    nodes = [{"id": str(i), "width": 84.0, "height": 36.0} for i in range(n)]
    pair_set = set()
    while len(pair_set) < 220:
        u = rng.randint(0, n - 2)
        v = rng.randint(u + 1, min(n - 1, u + 18))
        pair_set.add((u, v))
    edges = [
        {"id": f"e{idx}", "source": str(u), "target": str(v)}
        for idx, (u, v) in enumerate(sorted(pair_set))
    ]
    # One of the 100 ids gets no edge. Leave it out: py-layerd returns empty positions for a graph
    # with separate parts, so its row would not be a real comparison.
    used = {e[end] for e in edges for end in ("source", "target")}
    nodes = [node for node in nodes if node["id"] in used]
    fixtures.append(("dag-99-220", nodes, edges))

    return fixtures


def _ccw(ax: float, ay: float, bx: float, by: float, cx: float, cy: float) -> float:
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)


def _segments_cross(
    a: tuple[float, float],
    b: tuple[float, float],
    c: tuple[float, float],
    d: tuple[float, float],
) -> bool:
    eps = 1e-6
    if max(a[0], b[0]) < min(c[0], d[0]) - eps or max(c[0], d[0]) < min(a[0], b[0]) - eps:
        return False
    if max(a[1], b[1]) < min(c[1], d[1]) - eps or max(c[1], d[1]) < min(a[1], b[1]) - eps:
        return False
    d1 = _ccw(a[0], a[1], b[0], b[1], c[0], c[1])
    d2 = _ccw(a[0], a[1], b[0], b[1], d[0], d[1])
    d3 = _ccw(c[0], c[1], d[0], d[1], a[0], a[1])
    d4 = _ccw(c[0], c[1], d[0], d[1], b[0], b[1])
    return ((d1 > eps and d2 < -eps) or (d1 < -eps and d2 > eps)) and (
        (d3 > eps and d4 < -eps) or (d3 < -eps and d4 > eps)
    )


def evaluate_quality(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
) -> dict[str, float | int]:
    """Compute exact overlaps, geometric edge crossings, total edge length, and bounding area."""
    if len(nodes) > 1 and len({(float(nd["x"]), float(nd["y"])) for nd in nodes}) == 1:
        raise ValueError("every node is at the same position, so there is no layout to measure")
    overlaps = 0
    eps = 1e-3
    n = len(nodes)
    min_x = min(float(nd["x"]) for nd in nodes)
    min_y = min(float(nd["y"]) for nd in nodes)
    max_x = max(float(nd["x"]) + float(nd["width"]) for nd in nodes)
    max_y = max(float(nd["y"]) + float(nd["height"]) for nd in nodes)
    area_kpx2 = ((max_x - min_x) * (max_y - min_y)) / 1000.0

    for i in range(n):
        a = nodes[i]
        ax, ay, aw, ah = float(a["x"]), float(a["y"]), float(a["width"]), float(a["height"])
        for j in range(i + 1, n):
            b = nodes[j]
            bx, by, bw, bh = float(b["x"]), float(b["y"]), float(b["width"]), float(b["height"])
            if ax + eps < bx + bw and ax + aw > bx + eps and ay + eps < by + bh and ay + ah > by + eps:
                overlaps += 1

    center = {
        str(nd["id"]): (float(nd["x"]) + float(nd["width"]) * 0.5, float(nd["y"]) + float(nd["height"]) * 0.5)
        for nd in nodes
    }
    # Straight endpoint-to-endpoint geometric crossings (engine-independent apples-to-apples metric)
    segs: list[tuple[str, str, tuple[float, float], tuple[float, float]]] = []
    total_len = 0.0
    for e in edges:
        u, v = str(e["source"]), str(e["target"])
        p0, p1 = center[u], center[v]
        segs.append((u, v, p0, p1))
        bends = e.get("bends") or []
        pts = [p0, *[(float(bx), float(by)) for bx, by in bends], p1]
        for k in range(len(pts) - 1):
            total_len += math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1])

    crossings = 0
    m = len(segs)
    for i in range(m):
        u1, v1, a, b = segs[i]
        for j in range(i + 1, m):
            u2, v2, c, d = segs[j]
            if u1 == u2 or u1 == v2 or v1 == u2 or v1 == v2:
                continue
            if _segments_cross(a, b, c, d):
                crossings += 1

    return {
        "overlaps": overlaps,
        "crossings": crossings,
        "edge_len_kpx": round(total_len / 1000.0, 2),
        "area_kpx2": round(area_kpx2, 1),
    }


def _run_stratum(
    nodes: list[dict[str, Any]],
    edges: list[dict[str, Any]],
    layering: str,
    placement: str,
) -> dict[str, Any]:
    import stratum

    for _ in range(2):
        stratum.layout(nodes, edges, direction="RIGHT", layering=layering, node_placement=placement)
    times = []
    res: dict[str, Any] = {}
    for _ in range(5):
        t0 = time.perf_counter()
        res = stratum.layout(
            nodes, edges, direction="RIGHT", layering=layering, node_placement=placement
        )
        times.append((time.perf_counter() - t0) * 1000.0)
    q = evaluate_quality(res["nodes"], res["edges"])
    return {"ms": round(statistics.median(times), 3), **q}


def _run_py_layerd(nodes: list[dict[str, Any]], edges: list[dict[str, Any]]) -> dict[str, Any] | None:
    if not PY_LAYERD_PY.exists():
        return None
    payload = json.dumps({"nodes": nodes, "edges": edges})
    code = """
import json, statistics, sys, time
from py_layerd._core import EdgeSpec, NodeSpec, layout_flat_py
data = json.loads(sys.stdin.read())
ns = [NodeSpec(i + 1, float(n["width"]), float(n["height"])) for i, n in enumerate(data["nodes"])]
id_map = {str(n["id"]): i + 1 for i, n in enumerate(data["nodes"])}
es = [EdgeSpec(i + 1, id_map[str(e["source"])], id_map[str(e["target"])]) for i, e in enumerate(data["edges"])]
for _ in range(2): layout_flat_py(ns, es)
times = []
res = None
for _ in range(5):
    t0 = time.perf_counter()
    res = layout_flat_py(ns, es)
    times.append((time.perf_counter() - t0) * 1000.0)
out_nodes = []
for i, nid in enumerate(res.node_ids):
    n = data["nodes"][int(nid) - 1]
    out_nodes.append({"id": str(n["id"]), "x": float(res.node_x[i]), "y": float(res.node_y[i]), "width": float(res.node_width[i]), "height": float(res.node_height[i])})
out_edges = []
for i, eid in enumerate(res.edge_ids):
    e = data["edges"][int(eid) - 1]
    s0 = int(res.edge_bend_start[i])
    bl = int(res.edge_bend_length[i])
    bends = [(float(res.bend_x[j]), float(res.bend_y[j])) for j in range(s0, s0 + bl)]
    out_edges.append({"source": str(e["source"]), "target": str(e["target"]), "bends": bends})
print(json.dumps({"ms": round(statistics.median(times), 3), "nodes": out_nodes, "edges": out_edges}))
"""
    proc = subprocess.run([str(PY_LAYERD_PY), "-c", code], input=payload, capture_output=True, text=True)
    if proc.returncode != 0:
        return None
    out = json.loads(proc.stdout)
    q = evaluate_quality(out["nodes"], out["edges"])
    return {"ms": out["ms"], **q}


def _run_js_comparator(
    engine: str, nodes: list[dict[str, Any]], edges: list[dict[str, Any]]
) -> dict[str, Any] | None:
    if not (JS_BENCH_DIR / "node_modules" / engine).exists():
        return None
    payload = json.dumps({"engine": engine, "nodes": nodes, "edges": edges})
    js_code = f"""
import {{ createRequire }} from "node:module";
import {{ performance }} from "node:perf_hooks";
const require = createRequire({json.dumps(str(JS_BENCH_DIR / "package.json"))});
const input = JSON.parse(await new Response(process.stdin).text());
const {{ engine, nodes, edges }} = input;

if (engine === "dagre") {{
  const dagre = require("dagre");
  const run = () => {{
    const g = new dagre.graphlib.Graph();
    g.setGraph({{ rankdir: "LR", nodesep: 20, ranksep: 20 }});
    g.setDefaultEdgeLabel(() => ({{}}));
    for (const n of nodes) g.setNode(String(n.id), {{ width: n.width, height: n.height }});
    for (const e of edges) g.setEdge(String(e.source), String(e.target));
    dagre.layout(g);
    return g;
  }};
  for (let i = 0; i < 2; i++) run();
  const times = [];
  let g;
  for (let i = 0; i < 5; i++) {{
    const t0 = performance.now();
    g = run();
    times.push(performance.now() - t0);
  }}
  times.sort((a, b) => a - b);
  const outNodes = nodes.map((n) => {{
    const p = g.node(String(n.id));
    return {{ id: String(n.id), x: p.x - n.width / 2, y: p.y - n.height / 2, width: n.width, height: n.height }};
  }});
  const outEdges = edges.map((e) => {{
    const ed = g.edge(String(e.source), String(e.target));
    const pts = ed && ed.points ? ed.points.slice(1, -1).map((p) => [p.x, p.y]) : [];
    return {{ source: String(e.source), target: String(e.target), bends: pts }};
  }});
  console.log(JSON.stringify({{ ms: Number(times[2].toFixed(3)), nodes: outNodes, edges: outEdges }}));
}} else {{
  const ELK = require("elkjs");
  const elk = new ELK();
  const mk = () => ({{
    id: "root",
    layoutOptions: {{ "elk.algorithm": "layered", "elk.direction": "RIGHT" }},
    children: nodes.map((n) => ({{ id: String(n.id), width: n.width, height: n.height }})),
    edges: edges.map((e, i) => ({{ id: "e" + i, sources: [String(e.source)], targets: [String(e.target)] }})),
  }});
  for (let i = 0; i < 2; i++) await elk.layout(mk());
  const times = [];
  let res;
  for (let i = 0; i < 5; i++) {{
    const g = mk();
    const t0 = performance.now();
    res = await elk.layout(g);
    times.push(performance.now() - t0);
  }}
  times.sort((a, b) => a - b);
  const outNodes = res.children.map((c) => ({{ id: c.id, x: c.x, y: c.y, width: c.width, height: c.height }}));
  const outEdges = res.edges.map((e, i) => {{
    const sec = (e.sections && e.sections[0]) || {{}};
    const bends = (sec.bendPoints || []).map((p) => [p.x, p.y]);
    return {{ source: String(edges[i].source), target: String(edges[i].target), bends }};
  }});
  console.log(JSON.stringify({{ ms: Number(times[2].toFixed(3)), nodes: outNodes, edges: outEdges }}));
}}
"""
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_code],
        input=payload,
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        return None
    out = json.loads(proc.stdout)
    q = evaluate_quality(out["nodes"], out["edges"])
    return {"ms": out["ms"], **q}


def main() -> None:
    fixtures = _build_fixtures()
    rows: list[dict[str, Any]] = []
    md: list[str] = [
        "# Stratum Layout Quality & Speed Pareto Benchmark",
        "",
        "Compares exact geometric layout quality (**node overlaps**, **edge crossings**, **total edge length**, **bounding-box area**) alongside **median wall-time** across **Stratum (Network Simplex + Brandes-Kopf)**, **Stratum (Longest-Path + Simple)**, **`py-layerd` (Rust)**, **`elkjs`**, and **`dagre`**.",
        "",
        "| Fixture (n / e) | Engine | Overlaps | Edge Crossings | Edge Length (kpx) | Area (kpx²) | Median Time (ms) |",
        "|---|---|---:|---:|---:|---:|---:|",
    ]

    for name, nodes, edges in fixtures:
        n, m = len(nodes), len(edges)
        engines: list[tuple[str, dict[str, Any] | None]] = [
            ("Stratum (NS + BK)", _run_stratum(nodes, edges, "network_simplex", "brandes_koepf")),
            ("Stratum (LP + Simple)", _run_stratum(nodes, edges, "longest_path", "simple")),
            ("py-layerd (Rust)", _run_py_layerd(nodes, edges)),
            ("elkjs", _run_js_comparator("elkjs", nodes, edges)),
            ("dagre", _run_js_comparator("dagre", nodes, edges)),
        ]
        row_data: dict[str, Any] = {"fixture": name, "nodes": n, "edges": m, "engines": {}}
        for label, res in engines:
            if res is None:
                continue
            row_data["engines"][label] = res
            md.append(
                f"| `{name}` ({n} / {m}) | **{label}** | {res['overlaps']} | {res['crossings']} "
                f"| {res['edge_len_kpx']:.2f} | {res['area_kpx2']:.1f} | {res['ms']:.3f} |"
            )
        rows.append(row_data)

    out_dir = Path(__file__).resolve().parent
    (out_dir / "results").mkdir(parents=True, exist_ok=True)
    (out_dir / "results" / "quality.json").write_text(json.dumps(rows, indent=2) + "\n")
    (out_dir / "BENCHMARK_QUALITY.md").write_text("\n".join(md) + "\n")
    print("\n".join(md))


if __name__ == "__main__":
    sys.path.insert(0, str(REPO_ROOT / "packages" / "python"))
    main()
