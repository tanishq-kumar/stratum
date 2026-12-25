"""Tests for ELK JSON, duck-typed NetworkX, and Mermaid adapters (#35)."""

from __future__ import annotations

from typing import Any

import stratum


class _FakeNxGraph:
    """Minimal duck-typed stand-in for networkx.DiGraph without requiring networkx."""

    def __init__(self) -> None:
        self._nodes: list[tuple[Any, dict[str, Any]]] = [
            ("ingest", {"width": 110.0, "height": 42.0}),
            ("rank", {"width": 90.0, "height": 40.0}),
            ("route", {"width": 100.0, "height": 40.0}),
        ]
        self._edges: list[tuple[Any, Any, dict[str, Any]]] = [
            ("ingest", "rank", {"label": "dag"}),
            ("rank", "route", {"label": "layers"}),
        ]

    def nodes(self, *, data: bool = False) -> list[Any]:
        return self._nodes if data else [n for n, _ in self._nodes]

    def edges(self, *, data: bool = False) -> list[Any]:
        return self._edges if data else [(u, v) for u, v, _ in self._edges]


def test_elk_json_flat_with_ports_and_labels() -> None:
    elk_graph = {
        "id": "root",
        "layoutOptions": {
            "elk.direction": "RIGHT",
            "elk.spacing.nodeNode": "30",
            "elk.layered.spacing.nodeNodeBetweenLayers": "60",
        },
        "children": [
            {
                "id": "n1",
                "width": 100,
                "height": 50,
                "ports": [{"id": "p1", "layoutOptions": {"elk.port.side": "EAST"}}],
            },
            {
                "id": "n2",
                "width": 100,
                "height": 50,
                "ports": [{"id": "p2", "layoutOptions": {"elk.port.side": "WEST"}}],
            },
        ],
        "edges": [
            {
                "id": "e1",
                "sources": ["n1"],
                "targets": ["n2"],
                "sourcePort": "p1",
                "targetPort": "p2",
                "labels": [{"text": "stream", "width": 50, "height": 18}],
            }
        ],
    }

    res = stratum.elk_json(elk_graph)
    assert res["width"] > 0.0 and res["height"] > 0.0
    n1, n2 = res["children"]
    assert n2["x"] > n1["x"]
    assert n1["ports"][0]["x"] == 100.0
    assert n2["ports"][0]["x"] == 0.0
    sec = res["edges"][0]["sections"][0]
    assert "startPoint" in sec and "endPoint" in sec and "bendPoints" in sec
    assert "x" in res["edges"][0]["labels"][0]


def test_elk_json_compound_nested_children() -> None:
    elk_graph = {
        "id": "root",
        "children": [
            {
                "id": "grp",
                "children": [
                    {"id": "a", "width": 80, "height": 40},
                    {"id": "b", "width": 80, "height": 40},
                ],
                "edges": [{"id": "e_in", "sources": ["a"], "targets": ["b"]}],
            },
            {"id": "out", "width": 90, "height": 40},
        ],
        "edges": [{"id": "e_out", "sources": ["b"], "targets": ["out"]}],
    }
    res = stratum.elk_json(elk_graph)
    grp = res["children"][0]
    assert grp["width"] > 80.0 and grp["height"] > 40.0
    assert res["children"][1]["x"] > grp["x"]


def test_from_networkx_duck_typed() -> None:
    g = _FakeNxGraph()
    pos = stratum.from_networkx(g, direction="DOWN", return_positions_only=True)
    assert set(pos.keys()) == {"ingest", "rank", "route"}
    assert pos["ingest"][1] < pos["rank"][1] < pos["route"][1]

    full = stratum.from_networkx(g, direction="RIGHT")
    assert len(full["nodes"]) == 3
    assert "label_position" in full["edges"][0]


def test_to_mermaid_export() -> None:
    nodes = [{"id": "a-1", "label": "Start"}, {"id": "b-2", "label": "End"}]
    edges = [{"source": "a-1", "target": "b-2", "label": "ok"}]
    mmd = stratum.to_mermaid(nodes, edges, direction="DOWN")
    assert mmd.startswith("flowchart TD\n")
    assert 'a_1["Start"]' in mmd
    assert "a_1 -->|ok| b_2" in mmd
