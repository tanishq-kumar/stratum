"""ELK JSON graph layout adapter for Stratum.

Supports ELK's standard JSON schema (`id`, `children`, `edges` with `sources`/`targets`,
`ports`, `labels`, `layoutOptions`) including nested compound containers, and emits
ELK-compatible `x`, `y`, `width`, `height`, and edge `sections` (`startPoint`,
`bendPoints`, `endPoint`).
"""

from __future__ import annotations

from collections.abc import Mapping
from copy import deepcopy
from typing import Any

from stratum.compound import layout_compound
from stratum.layout import layout
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement


def _parse_elk_options(raw_opts: Mapping[str, Any] | None) -> dict[str, Any]:
    if not raw_opts:
        return {}
    out: dict[str, Any] = {}
    direction = raw_opts.get("elk.direction") or raw_opts.get("org.eclipse.elk.direction")
    if direction is not None:
        out["direction"] = Direction.parse(str(direction))
    routing = raw_opts.get("elk.edgeRouting") or raw_opts.get("org.eclipse.elk.edgeRouting")
    if routing is not None:
        out["edge_routing"] = EdgeRouting.parse(str(routing))
    snn = raw_opts.get("elk.spacing.nodeNode") or raw_opts.get("org.eclipse.elk.spacing.nodeNode")
    if snn is not None:
        out["spacing_node_node"] = float(snn)
    sbl = raw_opts.get("elk.layered.spacing.nodeNodeBetweenLayers") or raw_opts.get(
        "org.eclipse.elk.layered.spacing.nodeNodeBetweenLayers"
    )
    if sbl is not None:
        out["spacing_node_between_layers"] = float(sbl)
    return out


_PORT_SIDE_KEYS = ("elk.port.side", "org.eclipse.elk.port.side", "port.side", "side")


def _port_side(port: Mapping[str, Any]) -> str | None:
    """Side of an ELK port. Older graphs have it in ``properties`` instead of ``layoutOptions``."""
    for options in (port.get("layoutOptions"), port, port.get("properties")):
        for key in _PORT_SIDE_KEYS:
            side = (options or {}).get(key)
            if side is not None and str(side).upper() != "UNDEFINED":
                return str(side)
    return None


def _connect_ports(
    nodes: list[dict[str, Any]], edges: list[dict[str, Any]], direction: Direction
) -> None:
    """Resolve edge ends that name a port, and give ports without a side one that fits."""
    node_ids = {n["id"] for n in nodes}
    owner = {p["id"]: n["id"] for n in nodes for p in n.get("ports", ())}
    leaving: set[tuple[str, str]] = set()
    entering: set[tuple[str, str]] = set()
    for edge in edges:
        for end, used in (("source", leaving), ("target", entering)):
            name = edge[end]
            if name in owner and name not in node_ids:
                edge[end] = owner[name]
                edge.setdefault(f"{end}_port", name)
            if f"{end}_port" in edge:
                used.add((edge[end], edge[f"{end}_port"]))
    out_side, in_side = {
        Direction.RIGHT: ("EAST", "WEST"),
        Direction.LEFT: ("WEST", "EAST"),
        Direction.DOWN: ("SOUTH", "NORTH"),
        Direction.UP: ("NORTH", "SOUTH"),
    }[direction]
    for node in nodes:
        for port in node.get("ports", ()):
            if port["side"] is None:
                key = (node["id"], port["id"])
                port["side"] = in_side if key in entering and key not in leaving else out_side


def _flatten_elk_tree(
    node: Mapping[str, Any],
    parent_id: str | None,
    out_nodes: list[dict[str, Any]],
    out_edges: list[dict[str, Any]],
    default_w: float,
    default_h: float,
) -> bool:
    """Recursively flatten ELK children & edges; returns True if any nested containers exist."""
    has_compound = False
    for child in node.get("children", ()):
        cid = str(child["id"])
        entry: dict[str, Any] = {
            "id": cid,
            "width": float(child.get("width", default_w)),
            "height": float(child.get("height", default_h)),
        }
        if parent_id is not None:
            entry["parentId"] = parent_id
            has_compound = True
        if child.get("ports"):
            entry["ports"] = [
                {
                    "id": str(p["id"]),
                    "side": _port_side(p),
                    **({"offset": float(p["offset"])} if "offset" in p else {}),
                }
                for p in child["ports"]
            ]
        out_nodes.append(entry)
        if child.get("children"):
            has_compound = True
            _flatten_elk_tree(child, cid, out_nodes, out_edges, default_w, default_h)

    for idx, edge in enumerate(node.get("edges", ())):
        sources = edge.get("sources")
        targets = edge.get("targets")
        src = str(sources[0]) if sources else str(edge["source"])
        tgt = str(targets[0]) if targets else str(edge["target"])
        ge: dict[str, Any] = {
            "id": str(edge.get("id", f"e{len(out_edges)}_{idx}")),
            "source": src,
            "target": tgt,
        }
        if edge.get("sourcePort") is not None:
            ge["source_port"] = str(edge["sourcePort"])
        if edge.get("targetPort") is not None:
            ge["target_port"] = str(edge["targetPort"])
        labels = edge.get("labels")
        if labels and isinstance(labels, list) and isinstance(labels[0], Mapping):
            lbl = labels[0]
            if "text" in lbl:
                ge["label"] = lbl["text"]
            if "width" in lbl:
                ge["label_width"] = float(lbl["width"])
            if "height" in lbl:
                ge["label_height"] = float(lbl["height"])
        out_edges.append(ge)

    return has_compound


class _EdgeContainers:
    """Finds the container that the points of an edge are relative to, as ELK defines it.

    That is the innermost container that holds both ends. For an edge between a node and its
    own ancestor, it is the ancestor itself.
    """

    def __init__(
        self, flat_nodes: list[dict[str, Any]], positions: Mapping[str, Mapping[str, Any]]
    ) -> None:
        self._parent_of: dict[str, str | None] = {n["id"]: n.get("parentId") for n in flat_nodes}
        self._positions = positions

    def _path(self, nid: str) -> list[str]:
        path: list[str] = []
        cur: str | None = nid
        while cur is not None and cur not in path:
            path.append(cur)
            cur = self._parent_of.get(cur)
        return path

    def origin(self, nid: str) -> tuple[float, float]:
        steps = [self._positions[step] for step in self._path(nid)]
        return sum(p["x"] for p in steps), sum(p["y"] for p in steps)

    def find(self, source: str, target: str) -> str | None:
        if source == target:
            return self._parent_of.get(source)
        above = set(self._path(source))
        return next((nid for nid in self._path(target) if nid in above), None)


def elk_json(
    graph: Mapping[str, Any],
    *,
    direction: str | Direction | None = None,
    layering: str | Layering = Layering.LONGEST_PATH,
    node_placement: str | NodePlacement = NodePlacement.SIMPLE,
    edge_routing: str | EdgeRouting | None = None,
    spacing_node_node: float | None = None,
    spacing_node_between_layers: float | None = None,
    padding: float = 12.0,
    options: LayoutOptions | None = None,
    default_width: float = 100.0,
    default_height: float = 40.0,
) -> dict[str, Any]:
    """Lay out an ELK JSON graph and return a positioned copy with ELK `sections`."""
    out = deepcopy(dict(graph))
    flat_nodes: list[dict[str, Any]] = []
    flat_edges: list[dict[str, Any]] = []
    has_compound = _flatten_elk_tree(
        graph, None, flat_nodes, flat_edges, default_width, default_height
    )
    if not flat_nodes:
        out["width"] = 0.0
        out["height"] = 0.0
        return out

    elk_opts = _parse_elk_options(graph.get("layoutOptions"))
    eff_dir: str | Direction = (
        direction if direction is not None else elk_opts.get("direction", Direction.RIGHT)
    )
    eff_routing: str | EdgeRouting = (
        edge_routing
        if edge_routing is not None
        else elk_opts.get("edge_routing", EdgeRouting.ORTHOGONAL)
    )
    eff_snn = (
        spacing_node_node
        if spacing_node_node is not None
        else float(elk_opts.get("spacing_node_node", 20.0))
    )
    eff_sbl = (
        spacing_node_between_layers
        if spacing_node_between_layers is not None
        else float(elk_opts.get("spacing_node_between_layers", 20.0))
    )

    _connect_ports(
        flat_nodes, flat_edges, options.direction if options else Direction.parse(eff_dir)
    )

    if has_compound:
        res = layout_compound(
            flat_nodes,
            flat_edges,
            parent_key="parentId",
            direction=eff_dir,
            layering=layering,
            node_placement=node_placement,
            edge_routing=eff_routing,
            spacing_node_node=eff_snn,
            spacing_node_between_layers=eff_sbl,
            padding=padding,
            options=options,
            relative_children=True,
        )
    else:
        res = layout(
            flat_nodes,
            flat_edges,
            direction=eff_dir,
            layering=layering,
            node_placement=node_placement,
            edge_routing=eff_routing,
            spacing_node_node=eff_snn,
            spacing_node_between_layers=eff_sbl,
            padding=padding,
            options=options,
        )

    pos_by_id: dict[str, dict[str, Any]] = {str(n["id"]): n for n in res["nodes"]}
    edge_by_id: dict[str, dict[str, Any]] = {str(e["id"]): e for e in res["edges"]}

    containers = _EdgeContainers(flat_nodes, pos_by_id) if has_compound else None

    def _apply_tree(container: dict[str, Any]) -> None:
        for child in container.get("children", ()):
            cid = str(child["id"])
            if cid in pos_by_id:
                p = pos_by_id[cid]
                child["x"] = p["x"]
                child["y"] = p["y"]
                child["width"] = p["width"]
                child["height"] = p["height"]
                if "ports" in p and child.get("ports"):
                    port_map = {str(pp["id"]): pp for pp in p["ports"]}
                    for cp in child["ports"]:
                        cpid = str(cp["id"])
                        if cpid in port_map:
                            cp["x"] = port_map[cpid]["x"] - p["x"]
                            cp["y"] = port_map[cpid]["y"] - p["y"]
            if child.get("children"):
                _apply_tree(child)

        for idx, edge in enumerate(container.get("edges", ())):
            eid = str(edge.get("id", f"e{idx}"))
            re = edge_by_id.get(eid)
            if re is None:
                continue
            src_id = str(re["source"])
            tgt_id = str(re["target"])
            sn = pos_by_id[src_id]
            tn = pos_by_id[tgt_id]
            sp = re.get("source_point") or (
                sn["x"] + sn["width"] * 0.5,
                sn["y"] + sn["height"] * 0.5,
            )
            tp = re.get("target_point") or (
                tn["x"] + tn["width"] * 0.5,
                tn["y"] + tn["height"] * 0.5,
            )
            bends = re.get("bends") or []
            cx = cy = 0.0
            if containers is not None:
                # Routes are absolute here, while node positions are relative to their parent.
                holder = containers.find(src_id, tgt_id)
                if holder is not None:
                    cx, cy = containers.origin(holder)
                if "source_point" not in re:
                    sx, sy = containers.origin(src_id)
                    tx, ty = containers.origin(tgt_id)
                    sp = (sx + sn["width"] * 0.5, sy + sn["height"] * 0.5)
                    tp = (tx + tn["width"] * 0.5, ty + tn["height"] * 0.5)
                sp = (sp[0] - cx, sp[1] - cy)
                tp = (tp[0] - cx, tp[1] - cy)
                bends = [(bx - cx, by - cy) for bx, by in bends]
                edge["container"] = holder if holder is not None else out.get("id")
            section: dict[str, Any] = {
                "id": f"{eid}_s0",
                "startPoint": {"x": sp[0], "y": sp[1]},
                "endPoint": {"x": tp[0], "y": tp[1]},
            }
            if bends:
                section["bendPoints"] = [{"x": bx, "y": by} for bx, by in bends]
            edge["sections"] = [section]
            if "label_position" in re and edge.get("labels"):
                lp = re["label_position"]
                edge["labels"][0]["x"] = lp["x"] - cx
                edge["labels"][0]["y"] = lp["y"] - cy
                edge["labels"][0]["width"] = lp["width"]
                edge["labels"][0]["height"] = lp["height"]

    _apply_tree(out)
    out["width"] = res["width"]
    out["height"] = res["height"]
    return out
