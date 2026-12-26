"""Node order stays the same after small edits when a previous layout is given (#5)."""

from __future__ import annotations

import random
from typing import Any

import pytest
import stratum
from stratum import react_flow


def _node(node_id: str) -> dict[str, Any]:
    return {"id": node_id, "width": 40.0, "height": 40.0}


def _flips(before: dict[str, Any], after: dict[str, Any], flow: str, across: str) -> int:
    """Pairs of nodes that share a layer in both layouts, but in another order."""
    old = {n["id"]: n for n in before["nodes"]}
    kept = [n for n in after["nodes"] if n["id"] in old]
    return sum(
        (a[across] < b[across]) != (old[a["id"]][across] < old[b["id"]][across])
        for i, a in enumerate(kept)
        for b in kept[:i]
        if a[flow] == b[flow] and old[a["id"]][flow] == old[b["id"]][flow]
    )


@pytest.mark.parametrize("direction", ["RIGHT", "LEFT", "DOWN", "UP"])
def test_adding_or_removing_a_node_keeps_the_order(direction: str) -> None:
    flow, across = ("y", "x") if direction in ("DOWN", "UP") else ("x", "y")
    rng = random.Random(5)
    without_previous = 0
    for _ in range(25):
        nodes = [_node(f"n{i}") for i in range(24)]
        edges = []
        for _ in range(40):
            a = rng.randrange(23)
            edges.append({"source": f"n{a}", "target": f"n{rng.randint(a + 1, min(23, a + 6))}"})
        kwargs: dict[str, Any] = {
            "direction": direction,
            "layering": rng.choice(["longest_path", "network_simplex"]),
            "node_placement": rng.choice(["simple", "brandes_koepf"]),
        }
        before = stratum.layout(nodes, edges, **kwargs)
        gone = rng.choice(nodes)["id"]
        for new_nodes, new_edges in (
            (
                [*nodes, _node("new")],
                [*edges, {"source": rng.choice(nodes)["id"], "target": "new"}],
            ),
            (
                [n for n in nodes if n["id"] != gone],
                [e for e in edges if gone not in (e["source"], e["target"])],
            ),
        ):
            after = stratum.layout(new_nodes, new_edges, previous=before, **kwargs)
            assert _flips(before, after, flow, across) == 0
            plain = stratum.layout(new_nodes, new_edges, **kwargs)
            without_previous += _flips(before, plain, flow, across)
    assert without_previous > 0, "the graphs do not test anything"


def test_react_flow_nodes_as_previous_layout() -> None:
    nodes = [{"id": i, "measured": {"width": 40, "height": 40}} for i in "sab"]
    edges = [{"source": "s", "target": "a"}, {"source": "s", "target": "b"}]
    for first, second in ("ab", "ba"):
        previous = [
            {"id": first, "position": {"x": 80, "y": 0}, "measured": {"width": 40, "height": 40}},
            {"id": second, "position": {"x": 80, "y": 60}, "measured": {"width": 40, "height": 40}},
        ]
        y = {n["id"]: n["position"]["y"] for n in react_flow(nodes, edges, previous=previous)[0]}
        assert y[first] < y[second]


def test_previous_without_edges_or_known_nodes() -> None:
    nodes = [_node("a"), _node("b")]
    previous = {"nodes": [{"id": "b", "x": 0.0, "y": 0.0}, {"id": "a", "x": 0.0, "y": 60.0}]}
    a, b = stratum.layout(nodes, [], previous=previous)["nodes"]
    assert b["y"] < a["y"]
    assert stratum.layout(nodes, [], previous={"nodes": []}) == stratum.layout(nodes, [])
