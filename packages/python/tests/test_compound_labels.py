"""Edge labels in graphs with containers (#37)."""

from __future__ import annotations

import itertools
import random
from typing import Any

import pytest
import stratum
from test_compound_routes import random_nested_graph

EPS = 1e-6
Box = dict[str, Any]


def _overlap(a: Box, b: Box) -> bool:
    return bool(
        a["x"] < b["x"] + b["width"] - EPS
        and b["x"] < a["x"] + a["width"] - EPS
        and a["y"] < b["y"] + b["height"] - EPS
        and b["y"] < a["y"] + a["height"] - EPS
    )


def _inside(a: Box, b: Box) -> bool:
    return bool(
        a["x"] >= b["x"] - EPS
        and a["y"] >= b["y"] - EPS
        and a["x"] + a["width"] <= b["x"] + b["width"] + EPS
        and a["y"] + a["height"] <= b["y"] + b["height"] + EPS
    )


def _around(node_id: str, parent_of: dict[str, str | None]) -> list[str]:
    out = []
    parent = parent_of[node_id]
    while parent is not None:
        out.append(parent)
        parent = parent_of[parent]
    return out


def _check(result: dict[str, Any], labeled: set[int]) -> None:
    parent_of = {n["id"]: n["parent_id"] for n in result["nodes"]}
    placed: list[Box] = []
    for i, edge in enumerate(result["edges"]):
        assert ("label_position" in edge) == (i in labeled)
        if i not in labeled:
            continue
        box = edge["label_position"]
        source, target = edge["source"], edge["target"]
        shared = set(_around(source, parent_of)) & set(_around(target, parent_of))
        one_end = set(_around(source, parent_of)) ^ set(_around(target, parent_of))
        in_gap = True
        if source == target:
            shared.discard(source)
        # An edge to a container around its other end is inside that container. Its label has no
        # gap of its own, so it can cross a border.
        for inner, outer in ((source, target), (target, source)):
            if outer in _around(inner, parent_of):
                shared.add(outer)
                in_gap = False
        for node in result["nodes"]:
            if node["id"] in one_end - {source, target} - shared and _overlap(box, node):
                # On its line in a container around only one end, and below the title.
                assert _inside(box, node), (edge, node)
                members = [n["y"] for n in result["nodes"] if n["parent_id"] == node["id"]]
                assert box["y"] >= min(members), (edge, node)
            elif node["id"] not in shared:
                assert not _overlap(box, node), (edge, node)
            elif in_gap:
                assert _inside(box, node), (edge, node)
        assert not any(_overlap(box, other) for other in placed), edge
        assert _inside(box, {"x": 0, "y": 0, **{k: result[k] for k in ("width", "height")}})
        placed.append(box)


@pytest.mark.parametrize("direction", ["RIGHT", "LEFT", "DOWN", "UP"])
def test_labels_stay_clear_of_boxes_and_inside_their_container(direction: str) -> None:
    rng = random.Random(f"labels {direction}")
    for i in range(60):
        nodes, edges = random_nested_graph(rng, 1 + i % 3)
        labeled = {j for j in range(len(edges)) if rng.random() < 0.6}
        for j in labeled:
            edges[j]["label"] = "x" * rng.randint(0, 25)
        _check(
            stratum.layout_compound(
                nodes,
                edges,
                direction=direction,
                edge_routing=rng.choice(["orthogonal", "orthogonal", "splines", "polyline"]),
                padding=rng.choice([0.0, 12.0]),
                group_padding=rng.choice([0.0, 24.0]),
            ),
            labeled,
        )


def _nested(label: str | None = "a longer label than the nodes") -> dict[str, Any]:
    edge: dict[str, Any] = {"id": "e", "source": "a", "target": "b"}
    if label is not None:
        edge["label"] = label
    return stratum.layout_compound(
        [
            {"id": "group"},
            {"id": "a", "width": 40, "height": 30, "parent_id": "group"},
            {"id": "b", "width": 40, "height": 30, "parent_id": "group"},
        ],
        [edge],
        direction="DOWN",
    )


def test_a_container_grows_to_hold_a_wide_label() -> None:
    without, result = _nested(None), _nested()
    group, a, b = result["nodes"]
    box = result["edges"][0]["label_position"]
    assert group["width"] > without["nodes"][0]["width"]
    assert box["width"] > 2 * a["width"]
    assert _inside(box, group)
    # The nodes stay in the middle of the container, and the label on their line.
    assert a["x"] + 20 == pytest.approx(group["x"] + group["width"] / 2)
    assert box["cx"] == pytest.approx(a["x"] + 20)
    assert a["y"] + 30 < box["y"] and box["y"] + box["height"] < b["y"]


def test_label_that_exactly_fits_between_two_others_stays_in_the_row() -> None:
    result = stratum.layout_compound(
        [
            {"id": "group"},
            *({"id": f"{c}", "width": 10, "height": 10, "parent_id": "group"} for c in "abcdef"),
        ],
        [
            {"source": s, "target": t, "label_width": w, "label_height": 20}
            for s, t, w in (("a", "d", 100.1), ("b", "e", 70.3), ("c", "f", 33.7))
        ],
        direction="DOWN",
    )
    boxes = sorted((e["label_position"] for e in result["edges"]), key=lambda b: b["x"])
    assert len({round(b["cy"], 6) for b in boxes}) == 1
    for left, right in itertools.pairwise(boxes):
        assert right["x"] - left["x"] - left["width"] == pytest.approx(2.0)
    assert all(_inside(b, result["nodes"][0]) for b in boxes)


def test_offset_and_relative_children_keep_labels_in_canvas_coordinates() -> None:
    nodes = [
        {"id": "group"},
        {"id": "a", "width": 40, "height": 30, "parent_id": "group"},
        {"id": "b", "width": 40, "height": 30},
    ]
    edges = [{"source": "a", "target": "b", "label": "yes"}]
    plain = stratum.layout_compound(nodes, edges)
    moved = stratum.layout_compound(nodes, edges, offset=(100.0, 50.0))
    relative = stratum.layout_compound(nodes, edges, relative_children=True)
    box = plain["edges"][0]["label_position"]
    moved_box = moved["edges"][0]["label_position"]
    assert (moved_box["cx"], moved_box["cy"]) == pytest.approx((box["cx"] + 100, box["cy"] + 50))
    assert relative["edges"][0]["label_position"] == box
    assert relative["nodes"][1]["x"] == pytest.approx(
        plain["nodes"][1]["x"] - plain["nodes"][0]["x"]
    )


def test_elk_labels_are_relative_to_the_container_of_their_edge() -> None:
    result = stratum.elk_json(
        {
            "id": "root",
            "layoutOptions": {"elk.direction": "RIGHT"},
            "children": [
                {"id": "x", "width": 50, "height": 30},
                {
                    "id": "g",
                    "children": [
                        {"id": "a", "width": 50, "height": 30},
                        {"id": "b", "width": 50, "height": 30},
                    ],
                },
            ],
            "edges": [
                {"id": "out", "sources": ["x"], "targets": ["a"], "labels": [{"text": "out"}]},
                {"id": "in", "sources": ["a"], "targets": ["b"], "labels": [{"text": "in"}]},
            ],
        }
    )
    x, g = result["children"]
    a, b = g["children"]
    out_label, in_label = (e["labels"][0] for e in result["edges"])
    assert x["x"] + 50 < out_label["x"] and out_label["x"] + out_label["width"] < g["x"]
    assert a["x"] + 50 < in_label["x"] and in_label["x"] + in_label["width"] < b["x"]


def test_unknown_endpoints_get_no_label_position() -> None:
    result = stratum.layout_compound(
        [{"id": "g"}, {"id": "a", "parent_id": "g"}],
        [{"source": "a", "target": "missing", "label": "x"}],
    )
    assert "label_position" not in result["edges"][0]
