"""Ports in graphs with containers, and the port sides of ELK graphs."""

from __future__ import annotations

import itertools

import pytest
import stratum
from stratum import PortSide

SIDES = ("NORTH", "SOUTH", "EAST", "WEST")
PORTS = [{"id": s, "side": s} for s in SIDES]


@pytest.mark.parametrize("direction", ["RIGHT", "LEFT", "DOWN", "UP"])
def test_nested_edges_lead_straight_from_port_to_port(direction: str) -> None:
    for out_side, in_side in itertools.product(SIDES, SIDES):
        nodes = [
            {"id": "box", "ports": PORTS},
            {"id": "a", "parent_id": "box", "width": 80.0, "height": 40.0, "ports": PORTS},
            {"id": "b", "parent_id": "box", "width": 80.0, "height": 40.0, "ports": PORTS},
            {"id": "c", "width": 80.0, "height": 40.0, "ports": PORTS},
        ]
        pairs = [("a", "b"), ("a", "c"), ("box", "c"), ("c", "b")]
        edges = [
            {"source": s, "target": t, "source_port": out_side, "target_port": in_side}
            for s, t in pairs
        ]
        out = stratum.layout_compound(nodes, edges, direction=direction)
        ports = {
            (n["id"], p["id"]): (p["x"], p["y"], PortSide.parse(p["side"]).normal())
            for n in out["nodes"]
            for p in n["ports"]
        }
        for (source, target), edge in zip(pairs, out["edges"], strict=True):
            line = [edge["source_point"], *edge["bends"], edge["target_point"]]
            for end, path in (
                (ports[source, out_side], line),
                (ports[target, in_side], line[::-1]),
            ):
                x, y, (nx, ny) = end
                assert path[0] == (x, y)
                step = (path[1][0] - x) * nx + (path[1][1] - y) * ny
                assert step > 0.0
            for p, q in itertools.pairwise(line):
                assert p[0] == pytest.approx(q[0]) or p[1] == pytest.approx(q[1])


def test_ports_follow_relative_children() -> None:
    nodes = [
        {"id": "box"},
        {"id": "a", "parent_id": "box", "width": 80.0, "height": 40.0, "ports": PORTS},
    ]
    out = stratum.layout_compound(nodes, [], relative_children=True)
    a = out["nodes"][1]
    east = next(p for p in a["ports"] if p["id"] == "EAST")
    assert (east["x"], east["y"]) == (a["x"] + 80.0, a["y"] + 20.0)


@pytest.mark.parametrize("nested", [False, True])
def test_elk_port_sides(nested: bool) -> None:
    def port(pid: str, **extra: object) -> dict[str, object]:
        return {"id": pid, **extra}

    children = [
        {
            "id": "a",
            "width": 100,
            "height": 60,
            "ports": [
                port("a1", properties={"side": "SOUTH"}),
                port("a2", properties={"org.eclipse.elk.port.side": "NORTH"}),
                port("a3", layoutOptions={"org.eclipse.elk.port.side": "WEST"}),
                port("a4"),
            ],
        },
        {"id": "b", "width": 100, "height": 60, "ports": [port("b1")]},
    ]
    graph = {
        "id": "root",
        "children": [{"id": "box", "children": children}] if nested else children,
        "edges": [{"id": "e", "sources": ["a4"], "targets": ["b1"]}],
    }
    out = stratum.elk_json(graph)
    a, b = out["children"][0]["children"] if nested else out["children"]
    assert [(p["x"], p["y"]) for p in a["ports"]] == [(50, 60), (50, 0), (0, 30), (100, 30)]
    # A port without a side goes where its edge arrives.
    assert (b["ports"][0]["x"], b["ports"][0]["y"]) == (0, 30)
    section = out["edges"][0]["sections"][0]
    assert section["startPoint"] == {"x": a["x"] + 100, "y": a["y"] + 30}
    assert section["endPoint"] == {"x": b["x"], "y": b["y"] + 30}
