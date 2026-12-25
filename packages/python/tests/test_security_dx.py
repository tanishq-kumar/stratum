"""Security and developer-experience regression tests for Stratum Python SDK."""

from __future__ import annotations

import math
from array import array

import stratum
from stratum import LayerConstraint, LayoutOptions, layout, layout_buffers, to_mermaid


def test_mermaid_strips_newlines_from_labels() -> None:
    nodes = [
        {"id": "a", "label": 'Hello\nclick a "javascript:alert(1)"'},
        {"id": "b", "label": "World\r\nend"},
    ]
    edges = [{"source": "a", "target": "b", "label": 'go\nclick a "x"'}]
    out = to_mermaid(nodes, edges)
    lines = [line.strip() for line in out.strip().splitlines()]
    assert len(lines) == 4  # header + 2 nodes + 1 edge (no injected lines)
    assert not any(line.startswith("click ") for line in lines)


def test_layout_sanitizes_nan_inf_and_negative_dimensions() -> None:
    res = layout(
        [
            {"id": "a", "width": float("nan"), "height": -25.0},
            {"id": "b", "width": float("inf"), "height": 40.0},
        ],
        [{"source": "a", "target": "b"}],
        padding=-10.0,
        spacing_node_node=float("nan"),
    )
    assert math.isfinite(res["width"]) and res["width"] > 0.0
    assert math.isfinite(res["height"]) and res["height"] > 0.0
    for n in res["nodes"]:
        assert math.isfinite(n["x"]) and n["x"] >= 0.0
        assert math.isfinite(n["y"]) and n["y"] >= 0.0


def test_layout_buffers_supports_layer_constraints() -> None:
    widths = array("d", [100.0, 100.0, 100.0, 100.0])
    heights = array("d", [40.0, 40.0, 40.0, 40.0])
    src = array("I", [0, 1, 0])
    tgt = array("I", [1, 2, 3])
    constraints = array(
        "B",
        [
            int(LayerConstraint.FIRST),
            int(LayerConstraint.NONE),
            int(LayerConstraint.NONE),
            int(LayerConstraint.LAST),
        ],
    )
    res = layout_buffers(
        widths,
        heights,
        src,
        tgt,
        LayoutOptions(direction="RIGHT"),
        constraints=constraints,
    )
    assert res.x[0] < res.x[1] < res.x[2]
    assert res.x[3] == res.x[2]


def test_public_exports_do_not_expose_dead_types() -> None:
    assert not hasattr(stratum, "PositionedNode")
    assert not hasattr(stratum, "PositionedEdge")
