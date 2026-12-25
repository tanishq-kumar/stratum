"""Tests for zero-dependency SVG renderer (#36)."""

from __future__ import annotations

import stratum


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
