"""Tests for zero-dependency SVG renderer (#36)."""

from __future__ import annotations

import random
import re
from itertools import pairwise
from typing import Any
from xml.etree import ElementTree

import pytest
import stratum

SVG = "{http://www.w3.org/2000/svg}"


def test_to_svg_renders_nodes_edges_ports_and_labels() -> None:
    nodes = [
        {"id": "a", "width": 100.0, "height": 40.0, "ports": [{"id": "p1", "side": "EAST"}]},
        {"id": "b", "width": 100.0, "height": 40.0, "ports": [{"id": "p2", "side": "WEST"}]},
    ]
    edges = [
        {
            "id": "e1",
            "source": "a",
            "target": "b",
            "source_port": "p1",
            "target_port": "p2",
            "label": "flow",
        }
    ]
    res = stratum.layout(nodes, edges, direction="RIGHT", spacing_node_between_layers=80.0)
    for theme in ("blood", "dark", "light"):
        svg = stratum.to_svg(res, theme=theme)
        assert svg.startswith("<svg ")
        assert "</svg>" in svg
        assert "stratum-arrow" in svg
        assert "<circle " in svg
        assert ">a<" in svg and ">b<" in svg


def _graph(seed: int) -> dict[str, Any]:
    """A random graph with self-loops, parallel edges and, in some, a group or ports."""
    rng = random.Random(seed)
    ids = [str(i) for i in range(rng.randint(2, 8))]
    nodes: list[dict[str, Any]] = [
        {"id": i, "width": rng.randint(20, 140), "height": rng.randint(20, 80)} for i in ids
    ]
    edges: list[dict[str, Any]] = [
        {"source": rng.choice(ids), "target": rng.choice(ids)} for _ in range(rng.randint(1, 10))
    ]
    layout = stratum.layout
    if seed % 3 == 1:
        layout = stratum.layout_compound
        nodes.append({"id": "group"})
        for node in nodes[: len(ids) // 2]:
            node["parent_id"] = "group"
    if seed % 3 == 2:
        for node in nodes:
            node["ports"] = [{"id": "p", "side": rng.choice(["NORTH", "SOUTH", "EAST", "WEST"])}]
        for edge in edges[::2]:
            edge["source_port"] = edge["target_port"] = "p"
    return layout(
        nodes,
        edges,
        direction=["RIGHT", "DOWN", "LEFT", "UP"][seed // 3 % 4],
        edge_routing=["ORTHOGONAL", "POLYLINE", "SPLINES"][seed // 12 % 3],
    )


def _edge_paths(svg: str) -> list[tuple[str, list[tuple[float, float]]]]:
    root = ElementTree.fromstring(svg)
    paths = [p.attrib["d"] for p in root.iter(f"{SVG}path") if "marker-end" in p.attrib]
    numbers = [[float(v) for v in re.findall(r"-?[\d.]+", d)] for d in paths]
    return [
        (d, list(zip(v[::2], v[1::2], strict=True))) for d, v in zip(paths, numbers, strict=True)
    ]


def test_to_svg_ends_every_edge_on_the_border_of_its_nodes() -> None:
    for seed in range(720):
        result = _graph(seed)
        boxes = {n["id"]: n for n in result["nodes"]}
        paths = _edge_paths(stratum.to_svg(result))
        assert len(paths) == len(result["edges"])
        for edge, (_, points) in zip(result["edges"], paths, strict=True):
            for name, (x, y) in ((edge["source"], points[0]), (edge["target"], points[-1])):
                box = boxes[name]
                left, top = x - box["x"], y - box["y"]
                right, bottom = box["width"] - left, box["height"] - top
                assert min(left, top, right, bottom) == pytest.approx(0, abs=0.11), (seed, edge)


def test_to_svg_draws_orthogonal_edges_and_loops_with_right_angles() -> None:
    for seed in range(720):
        result = _graph(seed)
        svg = stratum.to_svg(result)
        for edge, (_, points) in zip(result["edges"], _edge_paths(svg), strict=True):
            if result["edge_routing"] == "ORTHOGONAL" or edge["source"] == edge["target"]:
                for (ax, ay), (bx, by) in pairwise(points):
                    assert min(abs(ax - bx), abs(ay - by)) <= 0.11, (seed, edge, points)


def test_to_svg_draws_splines_as_curves() -> None:
    nodes = [{"id": n, "width": 96, "height": 40} for n in "abc"]
    edges = [{"source": "a", "target": "b"}, {"source": "a", "target": "c"}]
    for routing, curves in (("SPLINES", 2), ("POLYLINE", 0), ("ORTHOGONAL", 0)):
        svg = stratum.to_svg(stratum.layout(nodes, edges, edge_routing=routing))
        assert sum(" C " in d for d, _ in _edge_paths(svg)) == curves
        nested = stratum.to_svg(stratum.layout_compound(nodes, edges, edge_routing=routing))
        assert sum(" C " in d for d, _ in _edge_paths(nested)) == curves


def test_to_svg_takes_custom_colors() -> None:
    result = stratum.layout([{"id": "a"}, {"id": "b"}], [{"source": "a", "target": "b"}])
    light = stratum.to_svg(result, theme="light")
    assert stratum.to_svg(result, theme={"base": "light"}) == light
    assert stratum.to_svg(result, theme={}) == stratum.to_svg(result)
    custom = stratum.to_svg(result, theme={"base": "light", "edge": "#7c3aed"})
    assert custom == light.replace("#475569", "#7c3aed")
    # The themes themselves stay as they are.
    assert stratum.to_svg(result, theme="light") == light

    unsafe = stratum.to_svg(result, theme={"bg": '"/><script>alert(1)</script>'})
    assert "<script>" not in unsafe
    ElementTree.fromstring(unsafe)


@pytest.mark.parametrize(
    ("theme", "message"),
    [
        ("pink", r"unknown SVG theme: 'pink' .*'blood', 'dark', 'light'"),
        ({"base": "pink"}, r"unknown SVG theme: 'pink' .*'blood', 'dark', 'light'"),
        ({"egde": "#fff"}, r"unknown SVG color: 'egde' .*'base', 'bg', .*'edge'"),
        ({"edge": 0xFFFFFF}, r"SVG color 'edge' must be a string"),
    ],
)
def test_to_svg_names_the_valid_colors_in_errors(theme: Any, message: str) -> None:
    result = stratum.layout([{"id": "a"}], [])
    with pytest.raises(ValueError, match=message):
        stratum.to_svg(result, theme=theme)
