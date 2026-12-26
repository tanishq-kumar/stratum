"""Edge label positions shared with the JS tests, and layer gaps that fit the labels (#4)."""

from __future__ import annotations

import json
import math
import random
from pathlib import Path
from typing import Any
from xml.etree import ElementTree

import pytest
import stratum

# The JS tests read the same file, so both libraries have to produce these positions.
CASES = json.loads(
    (
        Path(__file__).resolve().parents[2] / "js" / "test" / "fixtures" / "edge_labels.json"
    ).read_text(encoding="utf-8")
)
DIRECTIONS = ["RIGHT", "LEFT", "DOWN", "UP"]


def _run(case: dict[str, Any], direction: str) -> dict[str, Any]:
    opts = case.get("options", {})
    nodes = [dict(n) for n in case["nodes"]]
    edges = [dict(e) for e in case["edges"]]
    for edge in edges:
        if "sourcePort" in edge:
            edge["source_port"] = edge["sourcePort"]
        if "targetPort" in edge:
            edge["target_port"] = edge["targetPort"]
    return stratum.layout(
        nodes,
        edges,
        direction=direction,
        edge_routing=opts.get("edgeRouting", "orthogonal"),
        node_placement=opts.get("nodePlacement", "simple"),
        spacing_node_between_layers=opts.get("spacingBetweenLayers", 20.0),
        offset=tuple(opts.get("offset", (0.0, 0.0))),
    )


def _assert_no_overlap(result: dict[str, Any]) -> None:
    boxes = list(result["nodes"])
    boxes += [e["label_position"] for e in result["edges"] if "label_position" in e]
    for i, a in enumerate(boxes):
        for b in boxes[i + 1 :]:
            assert not (
                a["x"] < b["x"] + b["width"] - 1e-7
                and a["x"] + a["width"] > b["x"] + 1e-7
                and a["y"] < b["y"] + b["height"] - 1e-7
                and a["y"] + a["height"] > b["y"] + 1e-7
            ), (a, b)


def _assert_inside_canvas(
    result: dict[str, Any], offset: tuple[float, float] = (0.0, 0.0), padding: float = 12.0
) -> None:
    for edge in result["edges"]:
        box = edge.get("label_position")
        if box is None:
            continue
        for axis, size, start, extent in (
            ("x", "width", offset[0], result["width"]),
            ("y", "height", offset[1], result["height"]),
        ):
            assert box[axis] - start >= padding - 1e-7
            assert box[axis] - start + box[size] <= extent - padding + 1e-7


@pytest.mark.parametrize("direction", DIRECTIONS)
@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_shared_label_positions(case: dict[str, Any], direction: str) -> None:
    result = _run(case, direction)
    expected = case["expected"][direction]
    assert [result["width"], result["height"]] == pytest.approx(expected["size"], abs=1e-9)
    _assert_inside_canvas(result, case.get("options", {}).get("offset", (0.0, 0.0)))
    for node in result["nodes"]:
        assert [node["x"], node["y"]] == pytest.approx(expected["nodes"][node["id"]], abs=1e-9)
    labels = {
        e["id"]: [e["label_position"][k] for k in ("x", "y", "width", "height")]
        for e in result["edges"]
        if "label_position" in e
    }
    assert labels.keys() == expected["labels"].keys()
    for eid, box in labels.items():
        assert box == pytest.approx(expected["labels"][eid], abs=1e-9)
    _assert_no_overlap(result)


@pytest.mark.parametrize("direction", DIRECTIONS)
def test_gap_grows_to_fit_the_label(direction: str) -> None:
    nodes = [{"id": "a", "width": 100, "height": 40}, {"id": "b", "width": 100, "height": 40}]
    edge = {"source": "a", "target": "b", "label_width": 180, "label_height": 54}
    result = stratum.layout(nodes, [edge], direction=direction)
    a, b = result["nodes"]
    label = result["edges"][0]["label_position"]
    axis, size, along = (
        ("x", "width", 180) if direction in ("RIGHT", "LEFT") else ("y", "height", 54)
    )
    first, second = sorted((a, b), key=lambda n: n[axis])
    gap = second[axis] - (first[axis] + first[size])
    assert gap == pytest.approx(along + 8)
    assert label[axis] == pytest.approx(first[axis] + first[size] + 4)


def test_labels_that_fit_leave_the_nodes_in_place() -> None:
    nodes = [{"id": i, "width": 80, "height": 40} for i in "abc"]
    edges = [{"source": "a", "target": "b"}, {"source": "b", "target": "c"}]
    plain = stratum.layout(nodes, edges, spacing_node_between_layers=100)
    labeled = stratum.layout(
        nodes, [dict(e, label="ok") for e in edges], spacing_node_between_layers=100
    )
    assert labeled["nodes"] == plain["nodes"]


@pytest.mark.parametrize("bad", [math.nan, math.inf, -5.0])
def test_invalid_label_size_counts_as_zero(bad: float) -> None:
    nodes = [{"id": "a"}, {"id": "b"}]
    edge = {"source": "a", "target": "b", "label_width": bad, "label_height": bad}
    plain = stratum.layout(nodes, [{"source": "a", "target": "b"}])
    result = stratum.layout(nodes, [edge])
    assert result["nodes"] == plain["nodes"]
    assert result["edges"][0]["label_position"]["width"] == 0.0


def test_random_labeled_graphs_have_no_overlaps() -> None:
    rng = random.Random(4)
    for case in range(400):
        n = rng.randint(2, 12)
        nodes = [
            {"id": i, "width": rng.randint(20, 120), "height": rng.randint(20, 60)}
            for i in range(n)
        ]
        edges = []
        for _ in range(rng.randint(1, 2 * n)):
            edge: dict[str, Any] = {"source": rng.randrange(n), "target": rng.randrange(n)}
            if rng.random() < 0.5:
                edge["label"] = "\n".join(
                    "x" * rng.randint(0, 25) for _ in range(rng.randint(1, 4))
                )
            else:
                edge["label_width"] = rng.randint(10, 160)
                edge["label_height"] = rng.randint(10, 60)
            edges.append(edge)
        padding = float(case % 17)
        result = stratum.layout(
            nodes,
            edges,
            direction=DIRECTIONS[case % 4],
            edge_routing=["orthogonal", "polyline", "splines"][case % 3],
            node_placement=["simple", "brandes_koepf"][case % 2],
            padding=padding,
        )
        _assert_no_overlap(result)
        _assert_inside_canvas(result, padding=padding)


def test_pinned_nodes_stay_put_and_the_canvas_still_covers_the_labels() -> None:
    nodes = [{"id": "a"}, {"id": "b"}]
    edges = [{"source": "a", "target": "b", "label_width": 300, "label_height": 30}]
    result = stratum.layout(
        nodes, edges, direction="DOWN", initial_positions={"a": (12, 12)}, fixed_ids={"a"}
    )
    assert (result["nodes"][0]["x"], result["nodes"][0]["y"]) == (12.0, 12.0)
    label = result["edges"][0]["label_position"]
    assert result["width"] >= label["x"] + label["width"] + 12


def _svg_boxes(svg: str) -> tuple[tuple[float, float], tuple[float, float], list[list[float]]]:
    root = ElementTree.fromstring(svg)
    ns = "{http://www.w3.org/2000/svg}"
    canvas = (float(root.attrib["width"]), float(root.attrib["height"]))
    group = root.find(f"{ns}g")
    assert group is not None
    shift = tuple(float(v) for v in group.attrib["transform"][10:-1].split(","))
    boxes = [
        [float(r.attrib[k]) for k in ("x", "y", "width", "height")]
        for r in group.findall(f"{ns}rect")
        if r.attrib.get("rx") == "4"
    ]
    return canvas, (shift[0], shift[1]), boxes


@pytest.mark.parametrize("offset", [(0.0, 0.0), (-200.0, -90.0), (150.0, 80.0)])
def test_to_svg_shows_every_label_completely(offset: tuple[float, float]) -> None:
    nodes = [{"id": "a", "width": 40, "height": 20}, {"id": "b", "width": 40, "height": 20}]
    edges = [
        {"source": "a", "target": "b", "label": "a label much wider than its nodes\nsecond line"}
    ]
    result = stratum.layout(nodes, edges, direction="DOWN", offset=offset)
    canvas, shift, boxes = _svg_boxes(stratum.to_svg(result))
    assert len(boxes) == 1
    for x, y, width, height in boxes:
        assert x + shift[0] >= 0 and x + shift[0] + width <= canvas[0]
        assert y + shift[1] >= 0 and y + shift[1] + height <= canvas[1]


def test_to_svg_draws_each_line_and_shrinks_text_that_does_not_fit() -> None:
    nodes = [{"id": "a"}, {"id": "b"}]
    edges = [
        {"source": "a", "target": "b", "label": "first <line>\n\nthird"},
        {"source": "a", "target": "b", "label": "\u6f22" * 20},
        {"source": "a", "target": "b", "label": 5.0},
    ]
    svg = stratum.to_svg(stratum.layout(nodes, edges))
    root = ElementTree.fromstring(svg)
    spans = root.findall(".//{http://www.w3.org/2000/svg}tspan")
    assert [s.text or "" for s in spans] == ["first <line>", "", "third"]
    ys = [float(s.attrib["y"]) for s in spans]
    assert ys[1] - ys[0] == pytest.approx(14.0) and ys[2] - ys[1] == pytest.approx(14.0)
    sizes = {
        t.text: float(t.attrib["font-size"])
        for t in root.findall(".//{http://www.w3.org/2000/svg}text")
    }
    # 20 wide characters in a box estimated for 20 narrow ones.
    assert sizes["\u6f22" * 20] == pytest.approx((20 * 7.2 + 12 - 4) / 20, abs=0.05)
    assert sizes["5"] == 11.0
    assert ">5</text>" in svg
