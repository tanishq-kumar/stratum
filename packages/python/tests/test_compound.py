from __future__ import annotations

from stratum import layout_compound, react_flow


def test_compound_nested_groups_and_cross_edges() -> None:
    nodes = [
        {"id": "g1", "width": 100, "height": 60},
        {"id": "a", "width": 80, "height": 40, "parent_id": "g1"},
        {"id": "b", "width": 80, "height": 40, "parent_id": "g1"},
        {"id": "g2", "width": 100, "height": 60},
        {"id": "c", "width": 80, "height": 40, "parent_id": "g2"},
    ]
    edges = [
        {"id": "e1", "source": "a", "target": "b"},
        {"id": "e2", "source": "b", "target": "c"},  # cross-group edge g1 -> g2
    ]

    res = layout_compound(nodes, edges, relative_children=False)
    by_id = {n["id"]: n for n in res["nodes"]}

    # Cross-group edge lifts to g1 -> g2 so g1 is strictly left of g2
    assert by_id["g1"]["x"] + by_id["g1"]["width"] <= by_id["g2"]["x"] + 1e-6

    # Children sit strictly inside their parent group's auto-sized bounding box
    g1 = by_id["g1"]
    for cid in ("a", "b"):
        ch = by_id[cid]
        assert ch["x"] >= g1["x"]
        assert ch["y"] >= g1["y"]
        assert ch["x"] + ch["width"] <= g1["x"] + g1["width"] + 1e-6
        assert ch["y"] + ch["height"] <= g1["y"] + g1["height"] + 1e-6

    # Inside g1, a -> b flows left to right
    assert by_id["a"]["x"] + by_id["a"]["width"] <= by_id["b"]["x"] + 1e-6


def test_react_flow_parent_id_subflows_relative_positions() -> None:
    nodes = [
        {"id": "sub", "type": "group", "data": {"label": "Subflow"}},
        {"id": "n1", "parentId": "sub", "measured": {"width": 100, "height": 40}},
        {"id": "n2", "parentId": "sub", "measured": {"width": 100, "height": 40}},
        {"id": "out", "measured": {"width": 100, "height": 40}},
    ]
    edges = [
        {"id": "e1", "source": "n1", "target": "n2"},
        {"id": "e2", "source": "n2", "target": "out"},
    ]

    out_nodes, out_edges = react_flow(nodes, edges, edge_routing="splines")
    by_id = {n["id"]: n for n in out_nodes}
    sub = by_id["sub"]
    n1 = by_id["n1"]
    n2 = by_id["n2"]
    out = by_id["out"]

    # Subflow auto-sized to wrap n1 and n2
    assert sub["measured"]["width"] >= 200.0
    # Child positions are relative to subflow origin [0..sub.width, 0..sub.height]
    assert 0.0 <= n1["position"]["x"] < n2["position"]["x"]
    assert n2["position"]["x"] + n2["measured"]["width"] <= sub["measured"]["width"] + 1e-6
    # Subflow placed left of `out` due to lifted edge n2 -> out
    assert sub["position"]["x"] + sub["measured"]["width"] <= out["position"]["x"] + 1e-6
    assert len(out_edges[1]["bends"]) == 2
