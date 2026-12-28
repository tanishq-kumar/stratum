"""Tests for explicit port constraints and React Flow handle-aware routing (#28)."""

from __future__ import annotations

import itertools

import pytest
import stratum
from stratum import PortSide, PortSpec


def test_ports_even_distribution_and_explicit_offset() -> None:
    nodes = [
        {
            "id": "a",
            "width": 100.0,
            "height": 60.0,
            "ports": [
                {"id": "out_top", "side": "EAST"},
                {"id": "out_bot", "side": "right"},
                PortSpec(id="north_pin", side=PortSide.NORTH, offset=25.0),
            ],
        },
        {
            "id": "b",
            "width": 100.0,
            "height": 60.0,
            "ports": [{"id": "in_main", "side": "WEST"}],
        },
    ]
    edges = [
        {
            "id": "e1",
            "source": "a",
            "target": "b",
            "source_port": "out_top",
            "target_port": "in_main",
        },
    ]

    res = stratum.layout(nodes, edges, direction="RIGHT")
    by_id = {n["id"]: n for n in res["nodes"]}
    a = by_id["a"]
    b = by_id["b"]

    a_ports = {p["id"]: p for p in a["ports"]}
    assert a_ports["out_top"]["x"] == pytest.approx(a["x"] + 100.0)
    assert a_ports["out_top"]["y"] == pytest.approx(a["y"] + 20.0)
    assert a_ports["out_bot"]["y"] == pytest.approx(a["y"] + 40.0)
    assert a_ports["north_pin"]["x"] == pytest.approx(a["x"] + 25.0)
    assert a_ports["north_pin"]["y"] == pytest.approx(a["y"])

    edge = res["edges"][0]
    assert edge["source_point"] == pytest.approx((a_ports["out_top"]["x"], a_ports["out_top"]["y"]))
    assert edge["target_point"] == pytest.approx((b["x"], b["y"] + 30.0))
    # First bend should step outward EAST from source port, last bend outward WEST from target port
    assert edge["bends"][0][0] > a_ports["out_top"]["x"]
    assert edge["bends"][-1][0] < b["x"]


def test_react_flow_handle_routing() -> None:
    rf_nodes = [
        {
            "id": "src",
            "measured": {"width": 120.0, "height": 50.0},
            "ports": [{"id": "h_out", "side": "EAST"}],
        },
        {
            "id": "dst",
            "measured": {"width": 120.0, "height": 50.0},
            "ports": [{"id": "h_in", "side": "WEST"}],
        },
    ]
    rf_edges = [
        {
            "id": "rf1",
            "source": "src",
            "target": "dst",
            "sourceHandle": "h_out",
            "targetHandle": "h_in",
        },
    ]

    out_nodes, out_edges = stratum.react_flow(rf_nodes, rf_edges)
    assert len(out_nodes) == 2
    assert "sourcePoint" in out_edges[0]
    assert "targetPoint" in out_edges[0]
    assert out_edges[0]["sourcePoint"]["x"] == pytest.approx(out_nodes[0]["position"]["x"] + 120.0)
    assert out_edges[0]["targetPoint"]["x"] == pytest.approx(out_nodes[1]["position"]["x"])


@pytest.mark.parametrize("nested", [True, False])
@pytest.mark.parametrize("edge_routing", ["orthogonal", "polyline", "splines"])
def test_react_flow_result_can_be_laid_out_again(nested: bool, edge_routing: str) -> None:
    size = {"width": 100.0, "height": 40.0}
    parent = {"parentId": "g"} if nested else {}
    port = {"id": "out", "side": "RIGHT", "offset": 9.0, "type": "source"}
    nodes = [
        {"id": "g"},
        {"id": "a", **parent, **size, "ports": [port]},
        {
            "id": "b",
            **parent,
            **size,
            "ports": [stratum.PortSpec("in", stratum.PortSide.WEST, 7.0)],
        },
        {"id": "c", **size},
    ]
    edges = [
        {"id": "ab", "source": "a", "target": "b", "sourceHandle": "out", "label": "next"},
        {"id": "bc", "source": "b", "target": "c"},
        {"id": "ac", "source": "a", "target": "c"},
    ]
    first = stratum.react_flow(nodes, edges, direction="RIGHT")
    fresh = stratum.react_flow(nodes, edges, direction="DOWN", edge_routing=edge_routing)
    again = stratum.react_flow(*first, direction="DOWN", edge_routing=edge_routing)
    assert again == fresh
    assert again[0][1]["ports"][0]["offset"] == 9.0
    assert again[0][1]["ports"][0]["type"] == "source"
    assert again[0][2]["ports"][0]["offset"] == 7.0

    plain = {k: v for k, v in first[1][0].items() if k != "label"}
    assert "labelPosition" not in stratum.react_flow(nodes, [plain])[1][0]


@pytest.mark.parametrize(
    "own", [{"width": 500, "height": 400}, {"style": {"width": 500, "height": 400}}]
)
def test_react_flow_container_keeps_the_size_it_asks_for(own: dict[str, object]) -> None:
    group = {"id": "g", "measured": {"width": 900, "height": 900}, **own}
    nodes, _ = stratum.react_flow([group, {"id": "a", "parentId": "g"}], [])
    assert nodes[0]["measured"] == {"width": 500.0, "height": 400.0}


@pytest.mark.parametrize(
    ("direction", "side", "axis"),
    [("RIGHT", "EAST", "y"), ("LEFT", "WEST", "y"), ("DOWN", "SOUTH", "x"), ("UP", "NORTH", "x")],
)
def test_nodes_are_ordered_by_the_ports_their_edges_use(
    direction: str, side: str, axis: str
) -> None:
    ports = [{"id": f"p{i}", "side": side, "offset": 20.0 * i - 10.0} for i in (3, 2, 1)]
    nodes = [
        {"id": "s", "width": 60.0, "height": 60.0, "ports": ports},
        *({"id": i, "width": 60.0, "height": 60.0} for i in "abc"),
    ]
    edges = [{"source": "s", "target": t, "source_port": f"p{3 - i}"} for i, t in enumerate("abc")]

    def order(edges: list[dict[str, str]]) -> list[str]:
        out = stratum.layout(nodes, edges, direction=direction)
        return [n["id"] for n in sorted(out["nodes"][1:], key=lambda n: n[axis])]

    assert order(edges) == ["c", "b", "a"]
    # The same graph, with edges that do not name a port.
    assert order([{"source": "s", "target": t} for t in "abc"]) == ["a", "b", "c"]


def test_ports_and_labels_together() -> None:
    ports = [
        {"id": "low", "side": "EAST", "offset": 50.0},
        {"id": "high", "side": "EAST", "offset": 10.0},
    ]
    nodes = [
        {"id": "s", "width": 60.0, "height": 60.0, "ports": ports},
        {"id": "a", "width": 60.0, "height": 60.0},
        {"id": "b", "width": 60.0, "height": 60.0},
    ]
    edges = [
        {"source": "s", "target": "a", "source_port": "low", "label": "x", "label_width": 200.0},
        {"source": "s", "target": "b", "source_port": "high"},
    ]
    s, a, b = stratum.layout(nodes, edges, direction="RIGHT")["nodes"]
    assert b["y"] < a["y"]
    assert a["x"] - (s["x"] + 60.0) >= 200.0


@pytest.mark.parametrize("direction", ["RIGHT", "LEFT", "DOWN", "UP"])
@pytest.mark.parametrize("source", ["NORTH", "SOUTH", "EAST", "WEST"])
@pytest.mark.parametrize("target", ["NORTH", "SOUTH", "EAST", "WEST"])
def test_orthogonal_edges_lead_straight_from_port_to_port(
    direction: str, source: str, target: str
) -> None:
    ports = [{"id": s, "side": s} for s in ("NORTH", "SOUTH", "EAST", "WEST")]
    nodes = [{"id": i, "width": 80.0, "height": 40.0, "ports": ports} for i in "abc"]
    edges = [
        {"source": s, "target": t, "source_port": source, "target_port": target}
        for s, t in ("ab", "ac", "ca", "bb")
    ]
    out = stratum.layout(nodes, edges, direction=direction, padding=0.0)
    for edge in out["edges"]:
        points = [edge["source_point"], *edge["bends"], edge["target_point"]]
        assert all(0 <= x <= out["width"] and 0 <= y <= out["height"] for x, y in points)
        for (ax, ay), (bx, by) in itertools.pairwise(points):
            assert ax == bx or ay == by
            for n in out["nodes"]:
                assert (
                    max(ax, bx) <= n["x"] + 0.01
                    or min(ax, bx) >= n["x"] + n["width"] - 0.01
                    or max(ay, by) <= n["y"] + 0.01
                    or min(ay, by) >= n["y"] + n["height"] - 0.01
                )


def test_bad_node_input() -> None:
    twice = [{"id": "a"}, {"id": "a"}]
    with pytest.raises(ValueError, match="duplicate node id: 'a'"):
        stratum.layout(twice, [])
    with pytest.raises(ValueError, match="duplicate node id: 'a'"):
        stratum.layout_compound(twice, [])
    node = stratum.layout([{"id": "a", "width": float("nan"), "height": -5.0}], [])["nodes"][0]
    assert (node["width"], node["height"]) == (0.0, 0.0)
