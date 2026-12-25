"""Tests for Graphviz DOT parser, layout, and exporter (#49)."""

from __future__ import annotations

import stratum


def test_from_dot_and_dot_layout_chains_and_comments() -> None:
    dot = """
    // Pipeline graph
    digraph pipeline {
      rankdir=TB;
      /* entry node */
      "parse-input" [label="Parse", width=120, height=44, rank=source];
      rank [width=2.0, height=0.5];
      "parse-input" -> rank -> route [label="flow"];
    }
    """
    nodes, edges, meta = stratum.from_dot(dot)
    assert meta["direction"] == "DOWN"
    assert len(nodes) == 3
    assert len(edges) == 2
    by_id = {n["id"]: n for n in nodes}
    assert by_id["parse-input"]["layer_constraint"] == "FIRST"
    assert by_id["rank"]["width"] == 144.0  # 2.0 in * 72 px/in

    res = stratum.dot_layout(dot)
    pos = {n["id"]: n for n in res["nodes"]}
    assert pos["parse-input"]["y"] < pos["rank"]["y"] < pos["route"]["y"]
    assert "label_position" in res["edges"][0]


def test_dot_subgraph_cluster_compound_layout() -> None:
    dot = """
    digraph G {
      rankdir=LR;
      subgraph cluster_core {
        label="Core";
        a -> b;
      }
      b -> out;
    }
    """
    res = stratum.dot_layout(dot)
    by_id = {n["id"]: n for n in res["nodes"]}
    assert "cluster_core" in by_id
    assert by_id["cluster_core"]["width"] > 100.0
    assert by_id["out"]["x"] > by_id["cluster_core"]["x"]


def test_to_dot_roundtrip() -> None:
    nodes = [
        {"id": "n-1", "label": "Start", "x": 12.0, "y": 24.0},
        {"id": "n2", "x": 160.0, "y": 24.0},
    ]
    edges = [{"source": "n-1", "target": "n2", "label": "ok"}]
    out = stratum.to_dot(nodes, edges, direction="RIGHT")
    assert "rankdir=LR;" in out
    assert '"n-1" [label=Start, pos="12.0,24.0!"];' in out
    assert '"n-1" -> n2 [label=ok];' in out
