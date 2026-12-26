from __future__ import annotations

import pytest
from stratum import Direction, EdgeRouting, LayoutOptions, layout, native_version


def test_native_version() -> None:
    assert native_version() == 1


def test_empty_graph() -> None:
    res = layout([], [])
    assert res == {"nodes": [], "edges": [], "width": 0.0, "height": 0.0}


def test_chain_right_and_down() -> None:
    nodes = [
        {"id": "a", "width": 100, "height": 40},
        {"id": "b", "width": 100, "height": 40},
        {"id": "c", "width": 100, "height": 40},
    ]
    edges = [
        {"id": "e1", "source": "a", "target": "b"},
        {"id": "e2", "source": "b", "target": "c"},
    ]

    r_right = layout(nodes, edges, direction="RIGHT")
    pos_r = {n["id"]: n for n in r_right["nodes"]}
    assert pos_r["a"]["x"] < pos_r["b"]["x"] < pos_r["c"]["x"]
    assert len(r_right["edges"][0]["bends"]) == 2

    r_down = layout(nodes, edges, direction=Direction.DOWN, edge_routing=EdgeRouting.POLYLINE)
    pos_d = {n["id"]: n for n in r_down["nodes"]}
    assert pos_d["a"]["y"] < pos_d["b"]["y"] < pos_d["c"]["y"]
    assert r_down["edges"][0]["bends"] == []


def test_offset_and_fixed_warm_start() -> None:
    nodes = [
        {"id": "a", "width": 80, "height": 40},
        {"id": "b", "width": 80, "height": 40},
    ]
    edges = [{"id": "e1", "source": "a", "target": "b"}]
    res = layout(
        nodes,
        edges,
        offset=(100.0, 200.0),
        initial_positions={"a": (5.0, 10.0)},
        fixed_ids={"a"},
    )
    pos = {n["id"]: n for n in res["nodes"]}
    assert (pos["a"]["x"], pos["a"]["y"]) == (5.0, 10.0)
    assert pos["b"]["x"] >= 100.0
    assert pos["b"]["y"] >= 200.0


def test_cycle_and_zero_overlap() -> None:
    nodes = [{"id": i, "width": 90, "height": 35} for i in range(6)]
    edges = [{"id": f"e{i}", "source": i, "target": (i + 1) % 6} for i in range(6)] + [
        {"id": "cross", "source": 0, "target": 3}
    ]
    opts = LayoutOptions(direction=Direction.LEFT, spacing_node_node=25.0)
    res = layout(nodes, edges, options=opts)
    laid = res["nodes"]
    assert len(laid) == 6
    for i in range(len(laid)):
        for j in range(i + 1, len(laid)):
            a, b = laid[i], laid[j]
            sep_x = a["x"] + a["width"] <= b["x"] + 1e-6 or b["x"] + b["width"] <= a["x"] + 1e-6
            sep_y = a["y"] + a["height"] <= b["y"] + 1e-6 or b["y"] + b["height"] <= a["y"] + 1e-6
            assert sep_x or sep_y


def test_unknown_edge_endpoint_raises() -> None:
    with pytest.raises(ValueError, match="unknown target node id"):
        layout([{"id": "a"}], [{"id": "e1", "source": "a", "target": "missing"}])


def test_parallel_multi_component_zero_overlap() -> None:
    nodes = [{"id": f"c{c}_{i}", "width": 80, "height": 30} for c in range(4) for i in range(5)]
    edges = [
        {"id": f"e{c}_{i}", "source": f"c{c}_{i}", "target": f"c{c}_{i + 1}"}
        for c in range(4)
        for i in range(4)
    ]
    res = layout(nodes, edges, parallel=True)
    laid = res["nodes"]
    assert len(laid) == 20
    for i in range(len(laid)):
        for j in range(i + 1, len(laid)):
            a, b = laid[i], laid[j]
            sep_x = a["x"] + a["width"] <= b["x"] + 1e-6 or b["x"] + b["width"] <= a["x"] + 1e-6
            sep_y = a["y"] + a["height"] <= b["y"] + 1e-6 or b["y"] + b["height"] <= a["y"] + 1e-6
            assert sep_x or sep_y


def test_network_simplex_brandes_koepf_splines() -> None:
    nodes = [{"id": f"n{i}", "width": 90, "height": 36} for i in range(6)]
    edges = [
        {"id": "e0", "source": "n0", "target": "n1"},
        {"id": "e1", "source": "n0", "target": "n2"},
        {"id": "e2", "source": "n1", "target": "n3"},
        {"id": "e3", "source": "n2", "target": "n3"},
        {"id": "e4", "source": "n0", "target": "n4"},
        {"id": "e5", "source": "n4", "target": "n5"},
        {"id": "e6", "source": "n3", "target": "n5"},
    ]
    res = layout(
        nodes,
        edges,
        layering="network_simplex",
        node_placement="brandes_koepf",
        edge_routing="splines",
    )
    assert len(res["nodes"]) == 6
    assert all(len(e["bends"]) >= 1 for e in res["edges"])
    pos = {n["id"]: n for n in res["nodes"]}
    for e in edges:
        assert pos[e["source"]]["x"] + pos[e["source"]]["width"] <= pos[e["target"]]["x"] + 1e-6


def test_long_edge_dummy_multi_segment_bends() -> None:
    # 5-node chain + long bypass 0 -> 4: out in the first gap, straight past n1 to n3, and back.
    nodes = [{"id": f"n{i}", "width": 100, "height": 40} for i in range(5)]
    edges = [{"id": f"e{i}", "source": f"n{i}", "target": f"n{i + 1}"} for i in range(4)] + [
        {"id": "bypass", "source": "n0", "target": "n4"}
    ]
    res = layout(nodes, edges, edge_routing="polyline")
    by_id = {e["id"]: e for e in res["edges"]}
    bends = by_id["bypass"]["bends"]
    assert len(bends) == 4
    xs = [bx for bx, _ in bends]
    assert xs[0] < xs[1] < xs[2] < xs[3]
    middle = [n for n in res["nodes"] if n["id"] in {"n1", "n2", "n3"}]
    assert bends[1][1] == bends[2][1]
    assert all(not n["y"] <= bends[1][1] <= n["y"] + n["height"] for n in middle)
