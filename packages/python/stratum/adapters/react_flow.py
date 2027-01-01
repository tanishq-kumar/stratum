"""React Flow (xyflow) adapter for Stratum."""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any, TypedDict

from stratum.compound import layout_compound
from stratum.layout import layout
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement
from stratum.ports import PortSpec
from stratum.routes import RoutedEdges, route_edges

# What ``react_flow`` writes on edges. Not every layout gives all of them.
_EDGE_KEYS = (
    "bends",
    "bendPoints",
    "sourcePoint",
    "targetPoint",
    "labelX",
    "labelY",
    "labelPosition",
)


class ReactFlowNode(TypedDict, total=False):
    """Typed subset of a React Flow node object."""

    id: str
    position: dict[str, float]
    measured: dict[str, float]
    width: float
    height: float
    style: dict[str, Any]
    data: Any
    type: str
    parentId: str


class ReactFlowEdge(TypedDict, total=False):
    """Typed subset of a React Flow edge object."""

    id: str
    source: str
    target: str
    sourceHandle: str
    targetHandle: str
    label: str
    data: Any


def _node_size(
    node: Mapping[str, Any],
    default_w: float = 100.0,
    default_h: float = 40.0,
    is_container: bool = False,
) -> tuple[float, float]:
    # For a container ``measured`` is the outcome of the layout before, not a size it needs.
    measured = node.get("measured")
    if not is_container and isinstance(measured, Mapping):
        w = measured.get("width")
        h = measured.get("height")
        if w is not None and h is not None:
            return float(w), float(h)

    w = node.get("width")
    h = node.get("height")
    if w is not None and h is not None:
        return float(w), float(h)

    style = node.get("style")
    if isinstance(style, Mapping):
        sw = style.get("width")
        sh = style.get("height")
        if sw is not None and sh is not None:
            return float(sw), float(sh)

    return default_w, default_h


def _port_fields(port: PortSpec | Mapping[str, Any]) -> dict[str, Any]:
    if isinstance(port, PortSpec):
        return {} if port.offset is None else {"offset": port.offset}
    return dict(port)


def react_flow(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    *,
    offset: tuple[float, float] = (0.0, 0.0),
    direction: str | Direction = Direction.RIGHT,
    layering: str | Layering = Layering.LONGEST_PATH,
    node_placement: str | NodePlacement = NodePlacement.SIMPLE,
    edge_routing: str | EdgeRouting = EdgeRouting.ORTHOGONAL,
    spacing_node_node: float = 20.0,
    spacing_node_between_layers: float = 20.0,
    padding: float = 12.0,
    thoroughness: int = 7,
    random_seed: int = 1,
    options: LayoutOptions | None = None,
    initial_positions: Mapping[str | int, tuple[float, float]] | None = None,
    fixed_ids: frozenset[str | int] | set[str | int] | None = None,
    previous: Mapping[str, Any] | Sequence[Mapping[str, Any]] | None = None,
    default_width: float = 100.0,
    default_height: float = 40.0,
    group_padding: float = 24.0,
    group_header_height: float = 28.0,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Lay out React Flow nodes and edges, returning ``(nodes, edges)`` copies.

    - Resolves node sizes in order: ``measured`` -> ``width/height`` -> ``style`` -> defaults.
    - ``previous`` takes the nodes of an earlier call, and keeps their order within a layer. It is
      not used for graphs with containers.
    - Preserves all extra node/edge fields (``data``, ``type``, ``parentId``, handles).
    - Writes ``node["position"] = {"x": x, "y": y}`` and ``node["measured"]``.
    - Writes ``edge["bends"]`` and ``edge["bendPoints"]`` when orthogonal bends are produced.
    - The result can be laid out again. Ports keep their ``offset`` and other fields, and what an
      earlier layout wrote on an edge is replaced or removed. Containers fit their children again:
      only ``width`` and ``height``, or ``style``, set their smallest size.
    """
    if not nodes:
        return [], [dict(e) for e in edges]

    generic_nodes: list[dict[str, Any]] = []
    containers = {str(n["parentId"]) for n in nodes if n.get("parentId") is not None}
    has_parents = bool(containers)
    for n in nodes:
        is_container = str(n["id"]) in containers
        w, h = _node_size(n, default_width, default_height, is_container)
        entry: dict[str, Any] = {"id": str(n["id"]), "width": w, "height": h}
        pid = n.get("parentId")
        if pid is not None:
            entry["parentId"] = str(pid)
        if "ports" in n:
            entry["ports"] = n["ports"]
        if "layerConstraint" in n:
            entry["layerConstraint"] = n["layerConstraint"]
        elif "layer_constraint" in n:
            entry["layer_constraint"] = n["layer_constraint"]
        generic_nodes.append(entry)

    generic_edges: list[dict[str, Any]] = []
    for idx, e in enumerate(edges):
        ge: dict[str, Any] = {
            "id": str(e.get("id", f"e{idx}")),
            "source": str(e["source"]),
            "target": str(e["target"]),
        }
        if e.get("sourceHandle") is not None:
            ge["sourceHandle"] = str(e["sourceHandle"])
        if e.get("targetHandle") is not None:
            ge["targetHandle"] = str(e["targetHandle"])
        if e.get("label") is not None:
            ge["label"] = e["label"]
        if e.get("labelWidth") is not None:
            ge["labelWidth"] = float(e["labelWidth"])
        if e.get("labelHeight") is not None:
            ge["labelHeight"] = float(e["labelHeight"])
        generic_edges.append(ge)

    if has_parents:
        result = layout_compound(
            generic_nodes,
            generic_edges,
            parent_key="parentId",
            group_padding=group_padding,
            group_header_height=group_header_height,
            offset=offset,
            direction=direction,
            layering=layering,
            node_placement=node_placement,
            edge_routing=edge_routing,
            spacing_node_node=spacing_node_node,
            spacing_node_between_layers=spacing_node_between_layers,
            padding=padding,
            thoroughness=thoroughness,
            random_seed=random_seed,
            options=options,
            relative_children=True,
        )
    else:
        result = layout(
            generic_nodes,
            generic_edges,
            offset=offset,
            direction=direction,
            layering=layering,
            node_placement=node_placement,
            edge_routing=edge_routing,
            spacing_node_node=spacing_node_node,
            spacing_node_between_layers=spacing_node_between_layers,
            padding=padding,
            thoroughness=thoroughness,
            random_seed=random_seed,
            options=options,
            initial_positions=initial_positions,
            fixed_ids=fixed_ids,
            previous=previous,
        )

    pos_by_id: dict[str, tuple[float, float, float, float]] = {
        n["id"]: (n["x"], n["y"], n["width"], n["height"]) for n in result["nodes"]
    }
    edge_by_id: dict[str, dict[str, Any]] = {e["id"]: e for e in result["edges"]}
    ports_by_node_id: dict[str, Any] = {
        n["id"]: n["ports"] for n in result["nodes"] if "ports" in n
    }

    out_nodes: list[dict[str, Any]] = []
    for n in nodes:
        nid = str(n["id"])
        x, y, w, h = pos_by_id[nid]
        out = dict(n)
        out["position"] = {"x": x, "y": y}
        out["measured"] = {"width": w, "height": h}
        if nid in ports_by_node_id:
            out["ports"] = [
                {**_port_fields(raw), **placed}
                for raw, placed in zip(n["ports"], ports_by_node_id[nid], strict=True)
            ]
        out_nodes.append(out)

    out_edges = [
        _with_route(e, edge_by_id.get(str(e.get("id", f"e{idx}")))) for idx, e in enumerate(edges)
    ]
    return out_nodes, out_edges


def _with_route(edge: Mapping[str, Any], routed: Mapping[str, Any] | None) -> dict[str, Any]:
    """Return a copy of a React Flow edge with the path and label place of ``routed``."""
    out = {k: v for k, v in edge.items() if k not in _EDGE_KEYS}
    if routed is None:
        return out
    if routed["bends"]:
        out["bends"] = routed["bends"]
        out["bendPoints"] = [{"x": bx, "y": by} for bx, by in routed["bends"]]
    if "source_point" in routed:
        sx, sy = routed["source_point"]
        out["sourcePoint"] = {"x": sx, "y": sy}
    if "target_point" in routed:
        tx, ty = routed["target_point"]
        out["targetPoint"] = {"x": tx, "y": ty}
    if "label_position" in routed:
        lp = routed["label_position"]
        out["labelX"] = lp["cx"]
        out["labelY"] = lp["cy"]
        out["labelPosition"] = lp
    return out


def route_react_flow(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    *,
    direction: str | Direction = Direction.RIGHT,
    previous: Sequence[Mapping[str, Any]] | None = None,
    dragging: bool | None = None,
    flow_only: bool = False,
    spacing_edge_node: float = 10.0,
    default_width: float = 100.0,
    default_height: float = 40.0,
) -> list[dict[str, Any]]:
    """Find new paths for React Flow edges, and leave all nodes where they are.

    Returns copies of the edges, with the same fields as ``react_flow`` writes. ``previous`` takes
    the edges of the last call. Without ``dragging`` it is on while React Flow says that a node is
    dragged or resized. See ``route_edges`` for the other options.
    """
    by_id = {str(n["id"]): n for n in nodes}
    boxes: list[dict[str, Any]] = []
    for n in nodes:
        width, height = _node_size(n, default_width, default_height)
        box: dict[str, Any] = {"id": n["id"], "width": width, "height": height}
        box["parent_id"] = n.get("parentId")
        if n.get("ports"):
            box["ports"] = n["ports"]
        # React Flow keeps positions relative to the parent.
        x = y = 0.0
        seen: set[str] = set()
        node: Mapping[str, Any] | None = n
        while node is not None and str(node["id"]) not in seen:
            seen.add(str(node["id"]))
            position = node.get("position") or {}
            x += float(position.get("x", math.nan))
            y += float(position.get("y", math.nan))
            parent = node.get("parentId")
            node = None if parent is None else by_id.get(str(parent))
        boxes.append({**box, "x": x, "y": y})
    if dragging is None:
        dragging = any(n.get("dragging") or n.get("resizing") for n in nodes)
    routed = route_edges(
        boxes,
        edges,
        direction=direction,
        previous=previous,
        dragging=dragging,
        flow_only=flow_only,
        spacing_edge_node=spacing_edge_node,
    )
    out = RoutedEdges(_with_route(e, path) for e, path in zip(edges, routed, strict=True))
    out._state = routed._state
    return out


from_xyflow = react_flow
