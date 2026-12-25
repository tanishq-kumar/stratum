"""High-level Python layout API for Stratum (py-layerd compatible)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from stratum._native import run_layout_flat
from stratum.labels import EdgeLabelBox, place_edge_label
from stratum.options import (
    Direction,
    EdgeRouting,
    LayerConstraint,
    Layering,
    LayoutOptions,
    NodePlacement,
)
from stratum.ports import PositionedPort, attach_port_anchors, resolve_node_ports


def layout(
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
    parallel: bool = False,
    initial_positions: Mapping[str | int, tuple[float, float]] | None = None,
    fixed_ids: frozenset[str | int] | set[str | int] | None = None,
) -> dict[str, Any]:
    """Lay out a directed graph using the Blood core and return positioned nodes/edges."""
    if not nodes:
        return {"nodes": [], "edges": [], "width": 0.0, "height": 0.0}

    effective_opts = options or LayoutOptions(
        direction=Direction.parse(direction),
        layering=Layering.parse(layering),
        node_placement=NodePlacement.parse(node_placement),
        crossing_sweeps=thoroughness,
        spacing_node_node=spacing_node_node,
        spacing_between_layers=spacing_node_between_layers,
        padding=padding,
        edge_routing=EdgeRouting.parse(edge_routing),
        random_seed=random_seed,
    )

    id_to_idx: dict[str | int, int] = {}
    idx_to_str: list[str] = []
    widths: list[float] = []
    heights: list[float] = []
    constraints: list[int] = []
    has_constraints = False

    for idx, node in enumerate(nodes):
        raw_id = node["id"]
        id_to_idx[raw_id] = idx
        idx_to_str.append(raw_id if isinstance(raw_id, str) else str(raw_id))
        w_val = node.get("width", 100.0)
        h_val = node.get("height", 40.0)
        widths.append(w_val if isinstance(w_val, float) else float(w_val))
        heights.append(h_val if isinstance(h_val, float) else float(h_val))
        raw_lc = node.get("layer_constraint")
        if raw_lc is None:
            raw_lc = node.get("layerConstraint")
        if raw_lc is None:
            constraints.append(0)
        else:
            lc = LayerConstraint.parse(raw_lc)
            constraints.append(int(lc))
            if lc is not LayerConstraint.NONE:
                has_constraints = True

    edge_src: list[int] = []
    edge_tgt: list[int] = []
    edge_ids: list[str] = []
    has_any_label = False
    for idx, edge in enumerate(edges):
        src_raw = edge["source"]
        tgt_raw = edge["target"]
        src_i = id_to_idx.get(src_raw)
        if src_i is None:
            raise ValueError(f"unknown source node id: {src_raw!r}")
        tgt_i = id_to_idx.get(tgt_raw)
        if tgt_i is None:
            raise ValueError(f"unknown target node id: {tgt_raw!r}")
        edge_src.append(src_i)
        edge_tgt.append(tgt_i)
        raw_eid = edge.get("id")
        edge_ids.append(
            raw_eid
            if isinstance(raw_eid, str)
            else (str(raw_eid) if raw_eid is not None else f"e{idx}")
        )
        if not has_any_label and ("label" in edge or "label_width" in edge or "labelWidth" in edge):
            has_any_label = True

    xs, ys, bend_start, bend_len, bend_x, bend_y, total_w, total_h = run_layout_flat(
        widths,
        heights,
        edge_src,
        edge_tgt,
        effective_opts,
        parallel=parallel,
        constraints=constraints if has_constraints else None,
    )

    pinned: dict[str, tuple[float, float]] = (
        {str(k): (float(v[0]), float(v[1])) for k, v in initial_positions.items()}
        if initial_positions
        else {}
    )
    fixed: frozenset[str] = frozenset(str(x) for x in fixed_ids) if fixed_ids else frozenset()
    has_fixed = bool(fixed and pinned)

    ox, oy = offset
    has_offset = ox != 0.0 or oy != 0.0
    positioned_nodes: list[dict[str, Any]] = []
    ports_by_node: dict[str, dict[str, PositionedPort]] = {}
    for idx, nid_str in enumerate(idx_to_str):
        if has_fixed and nid_str in fixed and nid_str in pinned:
            px, py = pinned[nid_str]
        elif has_offset:
            px, py = xs[idx] + ox, ys[idx] + oy
        else:
            px, py = xs[idx], ys[idx]

        node_out: dict[str, Any] = {
            "id": nid_str,
            "x": px,
            "y": py,
            "width": widths[idx],
            "height": heights[idx],
        }
        raw_ports = nodes[idx].get("ports")
        if raw_ports:
            resolved_ports = resolve_node_ports(px, py, widths[idx], heights[idx], raw_ports)
            ports_by_node[nid_str] = {p.id: p for p in resolved_ports}
            node_out["ports"] = [
                {"id": p.id, "side": str(p.side), "x": p.x, "y": p.y} for p in resolved_ports
            ]
        positioned_nodes.append(node_out)

    has_ports = bool(ports_by_node)
    if not has_ports and not has_any_label:
        # Ultra-fast path for plain graphs (no explicit ports or edge labels).
        if has_offset:
            positioned_edges = [
                {
                    "id": edge_ids[idx],
                    "source": idx_to_str[edge_src[idx]],
                    "target": idx_to_str[edge_tgt[idx]],
                    "bends": [
                        (bend_x[j] + ox, bend_y[j] + oy)
                        for j in range(bend_start[idx], bend_start[idx] + bend_len[idx])
                    ],
                }
                for idx in range(len(edge_ids))
            ]
        else:
            positioned_edges = [
                {
                    "id": edge_ids[idx],
                    "source": idx_to_str[edge_src[idx]],
                    "target": idx_to_str[edge_tgt[idx]],
                    "bends": [
                        (bend_x[j], bend_y[j])
                        for j in range(bend_start[idx], bend_start[idx] + bend_len[idx])
                    ],
                }
                for idx in range(len(edge_ids))
            ]
        return {
            "nodes": positioned_nodes,
            "edges": positioned_edges,
            "width": total_w,
            "height": total_h,
        }

    label_obstacles: list[tuple[float, float, float, float]] | None = None
    node_center_by_id: dict[str, tuple[float, float]] | None = None
    positioned_edges = []
    for idx, eid in enumerate(edge_ids):
        start = bend_start[idx]
        length = bend_len[idx]
        bends = [(bend_x[j] + ox, bend_y[j] + oy) for j in range(start, start + length)]
        src_id = idx_to_str[edge_src[idx]]
        tgt_id = idx_to_str[edge_tgt[idx]]

        raw_edge = edges[idx]
        edge_out: dict[str, Any] = {
            "id": eid,
            "source": src_id,
            "target": tgt_id,
            "bends": bends,
        }
        src_pt: tuple[float, float] | None = None
        tgt_pt: tuple[float, float] | None = None
        if has_ports:
            sp_id = raw_edge.get("source_port") or raw_edge.get("sourceHandle")
            tp_id = raw_edge.get("target_port") or raw_edge.get("targetHandle")
            src_port = ports_by_node.get(src_id, {}).get(str(sp_id)) if sp_id is not None else None
            tgt_port = ports_by_node.get(tgt_id, {}).get(str(tp_id)) if tp_id is not None else None
            if src_port is not None or tgt_port is not None:
                bends, src_pt, tgt_pt = attach_port_anchors(bends, src_port, tgt_port)
                edge_out["bends"] = bends
                if src_pt is not None:
                    edge_out["source_point"] = src_pt
                if tgt_pt is not None:
                    edge_out["target_point"] = tgt_pt

        raw_label = raw_edge.get("label")
        has_label_dims = (
            raw_edge.get("label_width") is not None or raw_edge.get("labelWidth") is not None
        )
        if raw_label is not None or has_label_dims:
            if label_obstacles is None or node_center_by_id is None:
                label_obstacles = [
                    (float(n["x"]), float(n["y"]), float(n["width"]), float(n["height"]))
                    for n in positioned_nodes
                ]
                node_center_by_id = {
                    str(n["id"]): (
                        float(n["x"]) + float(n["width"]) * 0.5,
                        float(n["y"]) + float(n["height"]) * 0.5,
                    )
                    for n in positioned_nodes
                }
            label_text = str(raw_label) if raw_label is not None else ""
            raw_lw = raw_edge.get("label_width", raw_edge.get("labelWidth"))
            raw_lh = raw_edge.get("label_height", raw_edge.get("labelHeight"))
            lw = float(raw_lw) if raw_lw is not None else max(24.0, len(label_text) * 7.2 + 12.0)
            lh = float(raw_lh) if raw_lh is not None else 20.0
            start_pt = src_pt if src_pt is not None else node_center_by_id[src_id]
            end_pt = tgt_pt if tgt_pt is not None else node_center_by_id[tgt_id]
            polyline: list[tuple[float, float]] = [start_pt, *bends, end_pt]
            placed: EdgeLabelBox = place_edge_label(polyline, lw, lh, label_obstacles)
            label_obstacles.append((placed.x, placed.y, placed.width, placed.height))
            edge_out["label_position"] = {
                "x": placed.x,
                "y": placed.y,
                "width": placed.width,
                "height": placed.height,
                "cx": placed.cx,
                "cy": placed.cy,
            }
        positioned_edges.append(edge_out)

    return {
        "nodes": positioned_nodes,
        "edges": positioned_edges,
        "width": total_w,
        "height": total_h,
    }
