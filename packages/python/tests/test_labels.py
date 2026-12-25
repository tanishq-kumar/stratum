"""Tests for collision-free edge label placement (#29)."""

from __future__ import annotations

import stratum


def _overlaps(a: dict[str, float], b: dict[str, float]) -> bool:
    return (
        a["x"] < b["x"] + b["width"]
        and a["x"] + a["width"] > b["x"]
        and a["y"] < b["y"] + b["height"]
        and a["y"] + a["height"] > b["y"]
    )


def test_edge_label_midpoint_and_no_overlap_on_parallel_edges() -> None:
    nodes = [
        {"id": "a", "width": 100.0, "height": 40.0},
        {"id": "b", "width": 100.0, "height": 40.0},
    ]
    edges = [
        {"id": "e1", "source": "a", "target": "b", "label": "request"},
        {"id": "e2", "source": "a", "target": "b", "label": "response"},
    ]

    res = stratum.layout(nodes, edges, direction="RIGHT", spacing_node_between_layers=80.0)
    lp1 = res["edges"][0]["label_position"]
    lp2 = res["edges"][1]["label_position"]

    assert lp1["width"] > 0.0 and lp1["height"] == 20.0
    assert lp2["width"] > 0.0 and lp2["height"] == 20.0
    assert not _overlaps(lp1, lp2)
    # Neither label should overlap either node box
    for node in res["nodes"]:
        assert not _overlaps(lp1, node)
        assert not _overlaps(lp2, node)


def test_react_flow_edge_label_coordinates() -> None:
    rf_nodes = [
        {"id": "n1", "measured": {"width": 100.0, "height": 40.0}},
        {"id": "n2", "measured": {"width": 100.0, "height": 40.0}},
    ]
    rf_edges = [
        {
            "id": "e1",
            "source": "n1",
            "target": "n2",
            "label": "next",
            "labelWidth": 52.0,
            "labelHeight": 18.0,
        },
    ]

    _, out_edges = stratum.react_flow(rf_nodes, rf_edges, spacing_node_between_layers=80.0)
    assert "labelX" in out_edges[0]
    assert "labelY" in out_edges[0]
    assert out_edges[0]["labelPosition"]["width"] == 52.0
    assert out_edges[0]["labelPosition"]["height"] == 18.0
