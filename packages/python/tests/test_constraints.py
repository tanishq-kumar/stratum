"""Tests for FIRST / LAST layer pinning constraints in Python SDK and React Flow (#37)."""

from __future__ import annotations

import pytest
import stratum
from stratum import LayerConstraint


def test_layer_constraints_first_and_last() -> None:
    nodes = [
        {"id": "start", "width": 80.0, "height": 40.0, "layer_constraint": LayerConstraint.FIRST},
        {"id": "mid1", "width": 80.0, "height": 40.0},
        {"id": "mid2", "width": 80.0, "height": 40.0},
        {"id": "end", "width": 80.0, "height": 40.0},
        {"id": "pinned_end", "width": 80.0, "height": 40.0, "layer_constraint": "LAST"},
    ]
    edges = [
        {"source": "start", "target": "mid1"},
        {"source": "mid1", "target": "mid2"},
        {"source": "mid2", "target": "end"},
        {"source": "start", "target": "pinned_end"},
    ]

    res = stratum.layout(nodes, edges, direction="RIGHT")
    by_id = {n["id"]: n for n in res["nodes"]}
    assert by_id["start"]["x"] < by_id["mid1"]["x"]
    assert by_id["pinned_end"]["x"] == pytest.approx(by_id["end"]["x"])
    assert by_id["pinned_end"]["x"] > by_id["mid2"]["x"]


def test_react_flow_layer_constraint_passthrough() -> None:
    rf_nodes = [
        {"id": "a", "measured": {"width": 80.0, "height": 40.0}, "layerConstraint": "FIRST"},
        {"id": "b", "measured": {"width": 80.0, "height": 40.0}},
        {"id": "c", "measured": {"width": 80.0, "height": 40.0}},
        {"id": "d", "measured": {"width": 80.0, "height": 40.0}, "layerConstraint": "LAST"},
    ]
    rf_edges = [
        {"source": "a", "target": "b"},
        {"source": "b", "target": "c"},
        {"source": "a", "target": "d"},
    ]

    out_nodes, _ = stratum.react_flow(rf_nodes, rf_edges, direction="RIGHT")
    by_id = {n["id"]: n for n in out_nodes}
    assert by_id["d"]["position"]["x"] == pytest.approx(by_id["c"]["position"]["x"])
