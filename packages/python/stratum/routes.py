"""New paths for edges between nodes that keep their places, for editors where people move nodes."""

from __future__ import annotations

import itertools
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from stratum._native import run_routes
from stratum._nodes import check_unique_ids, node_size
from stratum.compound import _label_size
from stratum.labels import add_labels, label_text
from stratum.options import Direction
from stratum.ports import edge_port_specs

# The flags of the core in the length of a path, and the number of points without them.
_CROSSES = 2**31
_LATER = 2**29
_POINTS = _LATER - 1


@dataclass(frozen=True, slots=True)
class _State:
    """What the next call needs to know about a result."""

    ids: list[str]
    parents: list[int]
    edge_ids: list[str]
    ends: list[tuple[str, str]]
    settings: tuple[int, bool, float]
    lens: list[int]
    out: list[float]
    starts: list[int]


class RoutedEdges(list[dict[str, Any]]):
    """A list of edges. It also remembers what ``previous`` needs to keep them."""

    _state: _State | None = None


def _given_path(edge: Mapping[str, Any]) -> list[float]:
    """The path of an edge that was kept without our own result, for example in a saved file.

    It has to start and end at a point, and to have only right angles.
    """
    start = edge.get("source_point") or edge.get("sourcePoint")
    end = edge.get("target_point") or edge.get("targetPoint")
    if not start or not end:
        return []
    points = [
        (float(p["x"]), float(p["y"])) if isinstance(p, Mapping) else (float(p[0]), float(p[1]))
        for p in (start, *(edge.get("bends") or ()), end)
    ]
    if not all(math.isfinite(v) for p in points for v in p):
        return []
    if any(a[0] != b[0] and a[1] != b[1] for a, b in itertools.pairwise(points)):
        return []
    return [v for p in points for v in p]


def _last_routes(
    previous: Mapping[str, Any] | Sequence[Mapping[str, Any]],
    ids: list[str],
    parents: list[int],
    edge_ids: list[str],
    ends: list[tuple[str, str]],
    settings: tuple[int, bool, float],
) -> tuple[list[int], list[float]] | None:
    """The last result in the order of the nodes and edges of this call, for the core."""
    places = [math.nan] * (4 * len(ids))
    lens = [0] * len(edge_ids)
    paths: list[Sequence[float]] = [()] * len(edge_ids)
    state = previous._state if isinstance(previous, RoutedEdges) else None
    changed = True
    if state is not None:
        if state.settings != settings:
            return None
        # An edge may cross the groups around its ends. If a node joins or leaves one, check all.
        same_groups = ids == state.ids and parents == state.parents
        if same_groups and edge_ids == state.edge_ids and ends == state.ends:
            # In a drag, only the places of the nodes are new.
            return state.lens, state.out
        if same_groups or max(parents + state.parents, default=-1) < 0:
            node_index = {node_id: k for k, node_id in enumerate(state.ids)}
            for i, node_id in enumerate(ids):
                k = node_index.get(node_id)
                if k is not None:
                    places[4 * i : 4 * i + 4] = state.out[4 * k : 4 * k + 4]
        changed = not same_groups
        edge_index = {edge_id: k for k, edge_id in enumerate(state.edge_ids)}
        for e, edge_id in enumerate(edge_ids):
            k = edge_index.get(edge_id)
            if k is not None and state.ends[k] == ends[e]:
                lens[e] = state.lens[k]
                paths[e] = state.out[state.starts[k] : state.starts[k + 1]]
    else:
        old_edges = previous["edges"] if isinstance(previous, Mapping) else previous
        by_id = {_edge_id(edge, i): edge for i, edge in enumerate(old_edges)}
        for e, edge_id in enumerate(edge_ids):
            if edge_id in by_id:
                paths[e] = _given_path(by_id[edge_id])
                lens[e] = len(paths[e]) // 2
    if changed:
        # A node that is gone may leave a way open for an edge that had none.
        lens = [k | _LATER if k >= _CROSSES else k for k in lens]
    return lens, places + [v for path in paths for v in path]


def _edge_id(edge: Mapping[str, Any], index: int) -> str:
    raw = edge.get("id")
    return f"e{index}" if raw is None else str(raw)


def route_edges(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    *,
    direction: str | Direction = Direction.RIGHT,
    previous: Mapping[str, Any] | Sequence[Mapping[str, Any]] | None = None,
    dragging: bool = False,
    flow_only: bool = False,
    spacing_edge_node: float = 10.0,
) -> RoutedEdges:
    """Find a path for every edge, and leave all nodes where they are. Returns only the edges.

    Nodes have an ``id``, ``x``, ``y``, ``width`` and ``height``, and can have ``ports`` and a
    ``parent_id``. All positions are absolute, also those of nodes in a group. Edges go around all
    nodes and groups that they do not belong to. Where that is not possible, they cross as little as
    they can.

    - ``direction`` is where most edges go. Ends without a port prefer the sides that fit it, and
      with ``flow_only`` they use no others.
    - ``previous`` is the last result. Edges that still fit stay exactly the same.
    - ``dragging`` is for every step of a drag, so that a call always takes about the same time. If
      it is not enough for a difficult edge, that edge may cross a node until the first call
      without ``dragging``.
    - ``spacing_edge_node`` is the space that edges leave around nodes where there is room.
    """
    ids = [str(node["id"]) for node in nodes]
    check_unique_ids(ids)
    index = {node_id: i for i, node_id in enumerate(ids)}
    places: list[float] = []
    parents: list[int] = []
    for i, node in enumerate(nodes):
        x, y = node.get("x"), node.get("y")
        if x is None or y is None or not math.isfinite(float(x) + float(y)):
            raise ValueError(f"node {ids[i]!r} has no position")
        width, height = node_size(node.get("width", 100.0)), node_size(node.get("height", 40.0))
        places += (float(x), float(y), width, height)
        parent = node.get("parent_id")
        if parent is None:
            parent = node.get("parentId")
        p = -1 if parent is None else index.get(str(parent), -1)
        parents.append(-1 if p == i else p)

    ends: list[tuple[int, int]] = []
    for edge in edges:
        for key in ("source", "target"):
            if str(edge[key]) not in index:
                raise ValueError(f"unknown {key} node id: {edge[key]!r}")
        ends.append((index[str(edge["source"])], index[str(edge["target"])]))
    result = RoutedEdges()
    if not edges:
        return result

    flow = Direction.parse(direction)
    spacing = float(spacing_edge_node)
    settings = (int(flow), flow_only, spacing if math.isfinite(spacing) and spacing >= 0 else 10.0)
    edge_ids = [_edge_id(edge, e) for e, edge in enumerate(edges)]
    end_ids = [(ids[s], ids[t]) for s, t in ends]
    before = _last_routes(previous, ids, parents, edge_ids, end_ids, settings) if previous else None
    lens, out = run_routes(
        places,
        [i for pair in ends for i in pair],
        parents,
        edge_port_specs(
            nodes, edges, [s for s, _ in ends], [t for _, t in ends], places[2::4], places[3::4]
        ),
        direction=settings[0],
        flow_only=settings[1],
        gap=settings[2],
        dragging=dragging,
        before=before,
    )

    starts = [len(places)]
    for e in range(len(edges)):
        start = starts[-1]
        starts.append(start + 2 * (lens[e] & _POINTS))
        path = out[start : starts[-1]]
        points = list(zip(path[::2], path[1::2], strict=True))
        routed: dict[str, Any] = {
            "id": edge_ids[e],
            "source": end_ids[e][0],
            "target": end_ids[e][1],
            "bends": points[1:-1],
            "source_point": points[0],
            "target_point": points[-1],
        }
        text = label_text(edges[e].get("label"))
        if text is not None:
            routed["label"] = text
        result.append(routed)
    sizes = {e: size for e, edge in enumerate(edges) if (size := _label_size(edge)) is not None}
    if sizes:
        boxes = [
            dict(zip(("x", "y", "width", "height"), places[i : i + 4], strict=True))
            for i in range(0, len(places), 4)
        ]
        add_labels(
            boxes,
            result,
            ends,
            sizes,
            # There are no layers here, so no label has a room between two of them.
            dict.fromkeys(sizes, (0.0, 0.0, 0.0, 0.0)),
            size=(0.0, 0.0),
            offset=(0.0, 0.0),
            padding=0.0,
            vertical=flow in (Direction.DOWN, Direction.UP),
            parents=parents if max(parents) >= 0 else (),
            can_move=False,
        )
    result._state = _State(ids, parents, edge_ids, end_ids, settings, lens, out, starts)
    return result
