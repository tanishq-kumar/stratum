from __future__ import annotations

from stratum import Direction, EdgeRouting, from_xyflow, json_canvas, react_flow


def test_react_flow_size_precedence_and_preservation() -> None:
    nodes = [
        {
            "id": "n1",
            "measured": {"width": 150, "height": 50},
            "data": {"label": "A"},
            "type": "io",
        },
        {"id": "n2", "width": 120, "height": 45, "parentId": "grp"},
        {"id": "n3", "style": {"width": 90, "height": 30}},
        {"id": "n4"},
    ]
    edges = [
        {"id": "e1", "source": "n1", "target": "n2", "sourceHandle": "out", "targetHandle": "in"},
        {"id": "e2", "source": "n2", "target": "n3"},
        {"id": "e3", "source": "n3", "target": "n4"},
    ]

    out_nodes, out_edges = react_flow(nodes, edges, offset=(50.0, 25.0))
    by_id = {n["id"]: n for n in out_nodes}

    assert by_id["n1"]["measured"] == {"width": 150.0, "height": 50.0}
    assert by_id["n1"]["data"] == {"label": "A"}
    assert by_id["n1"]["type"] == "io"
    assert by_id["n2"]["measured"] == {"width": 120.0, "height": 45.0}
    assert by_id["n2"]["parentId"] == "grp"
    assert by_id["n3"]["measured"] == {"width": 90.0, "height": 30.0}
    assert by_id["n4"]["measured"] == {"width": 100.0, "height": 40.0}

    assert (
        by_id["n1"]["position"]["x"]
        < by_id["n2"]["position"]["x"]
        < by_id["n3"]["position"]["x"]
        < by_id["n4"]["position"]["x"]
    )
    assert by_id["n1"]["position"]["x"] >= 50.0
    assert by_id["n1"]["position"]["y"] >= 25.0

    assert out_edges[0]["sourceHandle"] == "out"
    assert len(out_edges[0]["bends"]) == 2
    assert len(out_edges[0]["bendPoints"]) == 2
    assert "x" in out_edges[0]["bendPoints"][0]


def test_from_xyflow_alias_and_warm_start() -> None:
    nodes = [{"id": "a"}, {"id": "b"}]
    edges = [{"id": "e1", "source": "a", "target": "b"}]
    out_nodes, out_edges = from_xyflow(
        nodes,
        edges,
        initial_positions={"a": (7.0, 9.0)},
        fixed_ids={"a"},
        edge_routing=EdgeRouting.POLYLINE,
    )
    assert out_nodes[0]["position"] == {"x": 7.0, "y": 9.0}
    assert "bends" not in out_edges[0]


def test_react_flow_empty() -> None:
    out_nodes, out_edges = react_flow([], [])
    assert out_nodes == []
    assert out_edges == []


def test_json_canvas_layout_and_groups() -> None:
    canvas = {
        "customMeta": "keep-me",
        "nodes": [
            {
                "id": "g1",
                "type": "group",
                "x": 10,
                "y": 20,
                "width": 500,
                "height": 300,
                "label": "G",
            },
            {"id": "a", "type": "text", "text": "Start", "width": 200, "height": 60, "color": "1"},
            {"id": "b", "type": "text", "text": "End", "width": 200, "height": 60},
        ],
        "edges": [
            {"id": "e1", "fromNode": "a", "toNode": "b", "fromSide": "bottom", "toSide": "top"},
            {"id": "eg", "fromNode": "g1", "toNode": "a"},
        ],
    }

    res = json_canvas(canvas, direction=Direction.DOWN, offset=(100.0, 50.0))
    assert res["customMeta"] == "keep-me"
    by_id = {n["id"]: n for n in res["nodes"]}

    # Group kept its relative position + offset
    assert by_id["g1"]["x"] == 110
    assert by_id["g1"]["y"] == 70
    assert by_id["a"]["color"] == "1"
    assert by_id["a"]["y"] < by_id["b"]["y"]

    edges_by_id = {e["id"]: e for e in res["edges"]}
    assert edges_by_id["e1"]["fromSide"] == "bottom"
    assert len(edges_by_id["e1"]["bends"]) == 2
    assert "bends" not in edges_by_id["eg"]


def test_json_canvas_preserve_positions() -> None:
    canvas = {
        "nodes": [
            {"id": "a", "type": "text", "x": 42, "y": 84, "width": 100, "height": 40},
            {"id": "b", "type": "text", "width": 100, "height": 40},
        ],
        "edges": [{"id": "e1", "fromNode": "a", "toNode": "b"}],
    }
    res = json_canvas(canvas, preserve_positions=True)
    by_id = {n["id"]: n for n in res["nodes"]}
    assert (by_id["a"]["x"], by_id["a"]["y"]) == (42, 84)
    assert isinstance(by_id["b"]["x"], int)
    assert isinstance(by_id["b"]["y"], int)
