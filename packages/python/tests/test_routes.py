"""Paths for edges between nodes that keep their places."""

from __future__ import annotations

import copy
import itertools
import json
import random
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
import stratum

REPO_ROOT = Path(__file__).resolve().parents[3]
WASM_PATH = REPO_ROOT / "packages" / "js" / "wasm" / "stratum.wasm"
JS_ENTRY = REPO_ROOT / "packages" / "js" / "src" / "index.mjs"

SIDES = ["NORTH", "SOUTH", "EAST", "WEST"]


def path_of(edge: dict[str, Any]) -> list[tuple[float, float]]:
    return [edge["source_point"], *edge["bends"], edge["target_point"]]


def crosses(path: list[tuple[float, float]], node: dict[str, Any]) -> bool:
    x0, y0 = node["x"] + 1e-6, node["y"] + 1e-6
    x1, y1 = node["x"] + node["width"] - 1e-6, node["y"] + node["height"] - 1e-6
    return any(
        min(a[0], b[0]) < x1
        and max(a[0], b[0]) > x0
        and min(a[1], b[1]) < y1
        and max(a[1], b[1]) > y0
        for a, b in itertools.pairwise(path)
    )


def scattered(rng: random.Random, n: int = 40, m: int = 60) -> tuple[list[Any], list[Any]]:
    """Nodes on a loose grid, so that none lies on another one."""
    nodes = [
        {
            "id": f"n{i}",
            "x": i % 8 * 180.0 + rng.randrange(50),
            "y": i // 8 * 100.0 + rng.randrange(30),
            "width": 60.0 + rng.randrange(60),
            "height": 30.0 + rng.randrange(30),
        }
        for i in range(n)
    ]
    edges: list[dict[str, Any]] = []
    for e in range(m):
        source, target = rng.sample(range(n), 2)
        edges.append({"id": f"e{e}", "source": f"n{source}", "target": f"n{target}"})
        if e % 3 == 0:
            edges[-1]["label"] = f"edge {e}"
    return nodes, edges


def test_returns_only_edges_and_moves_no_node() -> None:
    nodes = [
        {"id": "a", "x": 0, "y": 0, "width": 100, "height": 40},
        {"id": "b", "x": 300, "y": 100, "width": 100, "height": 40},
    ]
    before = copy.deepcopy(nodes)
    [edge] = stratum.route_edges(nodes, [{"source": "a", "target": "b", "label": "yes"}])
    assert nodes == before
    assert path_of(edge) == [(100, 20), (200, 20), (200, 120), (300, 120)]
    assert (edge["id"], edge["source"], edge["target"]) == ("e0", "a", "b")
    assert (edge["label_position"]["cx"], edge["label_position"]["cy"]) == (200, 70)


@pytest.mark.parametrize("seed", range(6))
def test_first_call_after_a_drag_crosses_no_node(seed: int) -> None:
    nodes, edges = scattered(random.Random(seed))
    previous = stratum.route_edges(nodes, edges)
    for _ in range(40):
        nodes[9]["x"] += 13
        nodes[9]["y"] += 6
        previous = stratum.route_edges(nodes, edges, previous=previous, dragging=True)
    nodes[9]["x"] = nodes[9]["y"] = -200.0
    result = stratum.route_edges(nodes, edges, previous=previous)
    assert not any(crosses(path_of(e), n) for e in result for n in nodes)
    assert stratum.route_edges(nodes, edges, previous=result) == result
    # Edges from a saved file work too.
    saved = json.loads(json.dumps(result))
    assert stratum.route_edges(nodes, edges, previous=saved) == result


def test_starts_from_a_layout() -> None:
    _, edges = scattered(random.Random(3))
    placed = stratum.layout([{"id": f"n{i}"} for i in range(40)], edges)
    result = stratum.route_edges(placed["nodes"], edges, previous=placed)
    assert not any(crosses(path_of(e), n) for e in result for n in placed["nodes"])


def test_explains_bad_input() -> None:
    a = {"id": "a", "x": 0, "y": 0}
    with pytest.raises(ValueError, match="node 'a' has no position"):
        stratum.route_edges([{"id": "a"}], [])
    with pytest.raises(ValueError, match="unknown target node id: 'z'"):
        stratum.route_edges([a], [{"source": "a", "target": "z"}])
    with pytest.raises(ValueError, match="duplicate"):
        stratum.route_edges([a, a], [])
    assert stratum.route_edges([], []) == []


def test_react_flow_edges_in_absolute_coordinates() -> None:
    size = {"width": 100, "height": 40}
    nodes = [
        {"id": "g", "position": {"x": 0, "y": 0}, "style": {"width": 220, "height": 160}},
        {"id": "a", "parentId": "g", "position": {"x": 20, "y": 60}, "measured": size},
        {"id": "b", "position": {"x": 400, "y": 200}, "measured": size},
    ]
    edges = [{"id": "ab", "source": "a", "target": "b", "label": "go", "data": {"kept": True}}]
    [edge] = first = stratum.route_react_flow(nodes, edges)
    assert edge["sourcePoint"] == {"x": 120, "y": 80}
    assert edge["targetPoint"] == {"x": 400, "y": 220}
    assert edge["bendPoints"] == [{"x": x, "y": y} for x, y in edge["bends"]]
    assert edge["data"] == {"kept": True}
    _, laid_out = stratum.react_flow(nodes, edges)
    assert set(laid_out[0]) == set(edge)
    assert stratum.route_react_flow(nodes, first, previous=first) == first


@pytest.mark.skipif(
    shutil.which("node") is None or not WASM_PATH.exists(),
    reason="node or compiled packages/js/wasm/stratum.wasm not available",
)
def test_python_and_wasm_route_the_same_way() -> None:
    rng = random.Random(38)
    cases = []
    for i in range(24):
        nodes, edges = scattered(rng, 16 + i, 30 + i)
        if i % 3 == 1:
            for node in nodes:
                node["ports"] = [{"id": s, "side": s, "offset": rng.uniform(0, 30)} for s in SIDES]
            for edge in edges:
                edge["sourceHandle"], edge["targetHandle"] = rng.choices([*SIDES, "none"], k=2)
        if i % 3 == 2:
            # A group around the first two nodes of two rows.
            nodes.append({"id": "g", "x": -20.0, "y": -20.0, "width": 370.0, "height": 210.0})
            for k in (0, 1, 8, 9):
                nodes[k]["parentId"] = "g"
        moves = [
            (rng.randrange(16), rng.uniform(-150, 150), rng.uniform(-90, 90)) for _ in range(12)
        ]
        cases.append(
            {
                "nodes": nodes,
                "edges": edges,
                "moves": moves,
                "options": {
                    "direction": ["RIGHT", "LEFT", "DOWN", "UP"][i % 4],
                    "flowOnly": i % 5 == 0,
                    "spacingEdgeNode": rng.choice([0, 7.5, 10]),
                },
            }
        )
    js_script = f"""
    import {{ readFileSync }} from "node:fs";
    import {{ initStratum, routeEdges }} from {json.dumps(str(JS_ENTRY))};
    await initStratum();
    const out = JSON.parse(readFileSync(0, "utf8")).map(({{ nodes, edges, moves, options }}) => {{
      let previous = routeEdges(nodes, edges, options);
      const steps = [previous.edges];
      moves.forEach(([k, dx, dy], step) => {{
        nodes[k].x += dx;
        nodes[k].y += dy;
        previous = routeEdges(nodes, edges, {{ ...options, previous, dragging: step % 4 !== 3 }});
        steps.push(previous.edges);
      }});
      return steps;
    }});
    process.stdout.write(JSON.stringify(out));
    """
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_script],
        input=json.dumps(cases),
        capture_output=True,
        text=True,
        check=True,
    )
    for case, steps in zip(cases, json.loads(proc.stdout), strict=True):
        nodes, edges, given = case["nodes"], case["edges"], case["options"]
        options: dict[str, Any] = {
            "direction": given["direction"],
            "flow_only": given["flowOnly"],
            "spacing_edge_node": given["spacingEdgeNode"],
        }
        result = stratum.route_edges(nodes, edges, **options)
        for step, expected in enumerate(steps):
            if step > 0:
                k, dx, dy = case["moves"][step - 1]
                nodes[k]["x"] += dx
                nodes[k]["y"] += dy
                result = stratum.route_edges(
                    nodes, edges, previous=result, dragging=(step - 1) % 4 != 3, **options
                )
            for native, wasm in zip(result, expected, strict=True):
                # The same numbers, not only close ones.
                points = [wasm["sourcePoint"], *wasm["bends"], wasm["targetPoint"]]
                assert [list(p) for p in path_of(native)] == points
                assert native.get("label_position") == pytest.approx(
                    wasm.get("labelPosition"), abs=1e-9
                )
