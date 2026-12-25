"""Tests for explicit port constraints and React Flow handle-aware routing (#28)."""

from __future__ import annotations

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
