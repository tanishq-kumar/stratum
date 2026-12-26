"""Geometry checks for edge routes across nested containers."""

from __future__ import annotations

import json
import random
from itertools import pairwise
from pathlib import Path
from typing import Any

import pytest
from stratum import elk_json, layout_compound

EPS = 1e-6
Point = tuple[float, float]


def random_nested_graph(
    rng: random.Random, levels: int, max_nodes: int = 26
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Containers up to ``levels`` deep, and edges between any two nodes or containers."""
    nodes: list[dict[str, Any]] = []
    depth: list[int] = []
    # The first nodes form a chain, so the wanted depth is always reached.
    for i in range(rng.randint(levels + 1, max_nodes)):
        parent = i - 1 if 0 < i <= levels else rng.randint(-1, i - 1)
        if parent >= 0 and depth[parent] >= levels:
            parent = -1
        depth.append(depth[parent] + 1 if parent >= 0 else 0)
        node: dict[str, Any] = {
            "id": f"n{i}",
            "width": rng.choice([0, 10, 60, 100.5, 333]),
            "height": rng.choice([0, 8, 30, 40.25, 200]),
        }
        if parent >= 0:
            node["parent_id"] = f"n{parent}"
        nodes.append(node)
    edges: list[dict[str, Any]] = []
    for _ in range(rng.randint(1, 45)):
        if edges and rng.random() < 0.15:
            edges.append(dict(rng.choice(edges)))  # another edge between the same nodes
            continue
        source, target = rng.choice(nodes), rng.choice(nodes)
        if rng.random() < 0.15 and "parent_id" in source:
            edges.append({"source": source["id"], "target": source["parent_id"]})
        elif rng.random() < 0.15 and "parent_id" in source:
            edges.append({"source": source["parent_id"], "target": source["id"]})
        else:
            edges.append({"source": source["id"], "target": target["id"]})
    return nodes, edges


def _on_border(p: Point, n: dict[str, Any]) -> bool:
    x, y, w, h = n["x"], n["y"], n["width"], n["height"]
    inside = x - EPS <= p[0] <= x + w + EPS and y - EPS <= p[1] <= y + h + EPS
    on_side = min(abs(p[0] - x), abs(p[0] - x - w), abs(p[1] - y), abs(p[1] - y - h)) <= EPS
    return inside and on_side


def _passes_through(a: Point, b: Point, n: dict[str, Any]) -> bool:
    return (
        max(a[0], b[0]) > n["x"] + EPS
        and min(a[0], b[0]) < n["x"] + n["width"] - EPS
        and max(a[1], b[1]) > n["y"] + EPS
        and min(a[1], b[1]) < n["y"] + n["height"] - EPS
    )


def route_problems(result: dict[str, Any]) -> list[str]:
    """Every way in which the routes of an absolute layout are not clean."""
    by_id = {n["id"]: n for n in result["nodes"]}

    def ancestors(nid: str) -> set[str]:
        out: set[str] = set()
        cur = by_id[nid]["parent_id"]
        while cur is not None:
            out.add(cur)
            cur = by_id[cur]["parent_id"]
        return out

    problems: list[str] = []
    for e in result["edges"]:
        s, t = e["source"], e["target"]
        name = f"{e['id']} {s}->{t}"
        points = [e["source_point"], *e["bends"], e["target_point"]]
        if not _on_border(points[0], by_id[s]) or not _on_border(points[-1], by_id[t]):
            problems.append(f"{name}: does not start and end on its nodes")
        above_s, above_t = ancestors(s), ancestors(t)
        # The route may only be inside a container that holds an end.
        allowed = above_s | above_t
        for a, b in pairwise(points):
            if a[0] != b[0] and a[1] != b[1]:
                problems.append(f"{name}: slanted segment {a} {b}")
            problems.extend(
                f"{name}: passes through {n['id']}"
                for n in result["nodes"]
                if n["id"] not in allowed and _passes_through(a, b, n)
            )
        problems.extend(
            f"{name}: leaves the canvas at {p}"
            for p in points
            if not (
                -EPS <= p[0] <= result["width"] + EPS and -EPS <= p[1] <= result["height"] + EPS
            )
        )
    return problems


@pytest.mark.parametrize("direction", ["RIGHT", "LEFT", "DOWN", "UP"])
@pytest.mark.parametrize("levels", [2, 3, 4])
def test_random_nested_routes_are_clean(direction: str, levels: int) -> None:
    rng = random.Random(f"{direction}{levels}")
    for case in range(60):
        nodes, edges = random_nested_graph(rng, levels)
        result = layout_compound(
            nodes,
            edges,
            direction=direction,
            layering=rng.choice(["longest_path", "network_simplex"]),
            node_placement=rng.choice(["simple", "brandes_koepf"]),
            # Tight values leave no room for routes, so the core has to make it.
            spacing_node_node=rng.choice([0, 3, 20, 45]),
            spacing_node_between_layers=rng.choice([0, 3, 20, 45]),
            padding=rng.choice([0, 12]),
            group_padding=rng.choice([0, 5, 24]),
            group_header_height=rng.choice([0, 28]),
        )
        assert route_problems(result) == [], f"case {case}"


def test_checker_reports_bad_routes() -> None:
    nodes, edges, _ = _shared_example()
    result = layout_compound(nodes, edges, parent_key="parentId")
    assert route_problems(result) == []
    by_id = {n["id"]: n for n in result["nodes"]}
    x, y = result["edges"][0]["bends"][0]
    result["edges"][0]["bends"][0] = (x + 1.0, y + 1.0)
    assert any("slanted" in p for p in route_problems(result))
    result["edges"][0]["bends"][0] = (x, y)
    by_id["db"]["x"], by_id["db"]["y"] = x - 5.0, y - 5.0
    assert any("passes through db" in p for p in route_problems(result))


def _shared_example() -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    data = json.loads((Path(__file__).parent / "data" / "compound_routes.json").read_text())
    return data["nodes"], data["edges"], data["expected"]


@pytest.mark.parametrize("direction", ["RIGHT", "LEFT", "DOWN", "UP"])
def test_routes_match_the_values_shared_with_js(direction: str) -> None:
    nodes, edges, expected = _shared_example()
    want = expected[direction]
    result = layout_compound(nodes, edges, parent_key="parentId", direction=direction)
    assert route_problems(result) == []
    assert (result["width"], result["height"]) == pytest.approx((want["width"], want["height"]))
    for n in result["nodes"]:
        box = [n["x"], n["y"], n["width"], n["height"]]
        assert box == pytest.approx(want["nodes"][n["id"]], abs=1e-6)
    for e in result["edges"]:
        points = [e["source_point"], *e["bends"], e["target_point"]]
        assert len(points) == len(want["routes"][e["id"]])
        for got, exp in zip(points, want["routes"][e["id"]], strict=True):
            assert got == pytest.approx(exp, abs=1e-6)


def test_parallel_edges_get_separate_routes() -> None:
    nodes = [
        {"id": "g1"},
        {"id": "a", "parent_id": "g1"},
        {"id": "g2"},
        {"id": "b", "parent_id": "g2"},
    ]
    edges = [{"source": "a", "target": "b"}] * 3 + [{"source": "b", "target": "a"}] * 2
    result = layout_compound(nodes, edges)
    assert route_problems(result) == []
    starts = {
        e["source_point"] if e["source"] == "a" else e["target_point"] for e in result["edges"]
    }
    assert len(starts) == 5


def test_offset_moves_routes_and_relative_children_keeps_them_absolute() -> None:
    nodes, edges, _ = _shared_example()
    plain = layout_compound(nodes, edges, parent_key="parentId")
    moved = layout_compound(
        nodes, edges, parent_key="parentId", offset=(100.0, 50.0), relative_children=True
    )
    for a, b in zip(plain["edges"], moved["edges"], strict=True):
        assert b["source_point"] == pytest.approx(
            (a["source_point"][0] + 100.0, a["source_point"][1] + 50.0)
        )
        assert len(a["bends"]) == len(b["bends"])


def test_unknown_endpoints_and_parent_cycles_do_not_fail() -> None:
    nodes = [
        {"id": "a", "parent_id": "b"},
        {"id": "b", "parent_id": "a"},
        {"id": "c", "parent_id": "c"},
        {"id": "d", "parent_id": "missing"},
    ]
    edges = [{"source": "a", "target": "gone"}, {"source": "a", "target": "d"}]
    result = layout_compound(nodes, edges)
    assert result["edges"][0]["bends"] == []
    assert "source_point" not in result["edges"][0]
    assert len(result["edges"][1]["bends"]) >= 2


def test_elk_sections_are_relative_to_the_container_of_both_ends() -> None:
    graph = {
        "id": "root",
        "children": [
            {
                "id": "outer",
                "children": [
                    {"id": "g", "children": [{"id": "a", "width": 80, "height": 40}]},
                    {"id": "b", "width": 80, "height": 40},
                ],
            },
            {"id": "c", "width": 80, "height": 40},
        ],
        "edges": [
            {"id": "inside", "sources": ["a"], "targets": ["b"]},
            {"id": "across", "sources": ["a"], "targets": ["c"]},
            {"id": "down", "sources": ["outer"], "targets": ["a"]},
        ],
    }
    for routing in ("orthogonal", "polyline"):
        res = elk_json(graph, edge_routing=routing)
        outer, c = res["children"]
        g, b = outer["children"]
        a = g["children"][0]
        inside, across, down = res["edges"]
        assert [e["container"] for e in res["edges"]] == ["outer", "root", "outer"]
        half = 1.0 if routing == "orthogonal" else 0.5
        # In `outer`: the right side of `a` and the left side of `b`, or their centers.
        start, end = inside["sections"][0]["startPoint"], inside["sections"][0]["endPoint"]
        assert start["x"] == pytest.approx(g["x"] + a["x"] + a["width"] * half)
        assert end["x"] == pytest.approx(b["x"] + b["width"] * (1.0 - half))
        assert g["y"] + a["y"] < start["y"] < g["y"] + a["y"] + a["height"]
        # On the canvas.
        start, end = across["sections"][0]["startPoint"], across["sections"][0]["endPoint"]
        assert start["x"] == pytest.approx(outer["x"] + g["x"] + a["x"] + a["width"] * half)
        assert end["x"] == pytest.approx(c["x"] + c["width"] * (1.0 - half))
        if routing == "orthogonal":
            assert down["sections"][0]["startPoint"]["x"] == pytest.approx(0.0)
