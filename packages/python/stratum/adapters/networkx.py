"""Duck-typed NetworkX graph layout adapter (zero hard dependency on networkx)."""

from __future__ import annotations

from typing import Any

from stratum.layout import layout
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement


def from_networkx(
    graph: Any,
    *,
    direction: str | Direction = Direction.RIGHT,
    layering: str | Layering = Layering.LONGEST_PATH,
    node_placement: str | NodePlacement = NodePlacement.SIMPLE,
    edge_routing: str | EdgeRouting = EdgeRouting.ORTHOGONAL,
    spacing_node_node: float = 20.0,
    spacing_node_between_layers: float = 20.0,
    padding: float = 12.0,
    options: LayoutOptions | None = None,
    default_width: float = 100.0,
    default_height: float = 40.0,
    return_positions_only: bool = False,
) -> dict[str, Any]:
    """Lay out any NetworkX-compatible graph (DiGraph / MultiDiGraph / Graph).

    Reads optional ``width`` and ``height`` node attributes and ``label`` edge attributes.
    When ``return_positions_only=True``, returns a ``{node_id: (x, y)}`` mapping compatible
    with ``nx.draw(G, pos=...)``.
    """
    nodes_list: list[dict[str, Any]] = []
    raw_id_by_str: dict[str, Any] = {}
    for nid, attrs in graph.nodes(data=True):
        s_id = str(nid)
        raw_id_by_str[s_id] = nid
        nodes_list.append(
            {
                "id": s_id,
                "width": float(attrs.get("width", default_width)),
                "height": float(attrs.get("height", default_height)),
            }
        )

    edges_list: list[dict[str, Any]] = []
    for idx, edge_tuple in enumerate(graph.edges(data=True)):
        u, v, attrs = edge_tuple[0], edge_tuple[1], edge_tuple[2]
        ge: dict[str, Any] = {
            "id": str(attrs.get("id", f"e{idx}")),
            "source": str(u),
            "target": str(v),
        }
        if "label" in attrs:
            ge["label"] = str(attrs["label"])
        edges_list.append(ge)

    res = layout(
        nodes_list,
        edges_list,
        direction=direction,
        layering=layering,
        node_placement=node_placement,
        edge_routing=edge_routing,
        spacing_node_node=spacing_node_node,
        spacing_node_between_layers=spacing_node_between_layers,
        padding=padding,
        options=options,
    )

    if return_positions_only:
        return {
            raw_id_by_str[str(n["id"])]: (
                float(n["x"]) + float(n["width"]) * 0.5,
                float(n["y"]) + float(n["height"]) * 0.5,
            )
            for n in res["nodes"]
        }
    return res
