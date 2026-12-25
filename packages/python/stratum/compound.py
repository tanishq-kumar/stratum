"""Bottom-up hierarchical compound graph layout powered by Blood stratum_core."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from stratum._native import run_layout_flat
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement


def _ancestors(nid: str, parent_of: Mapping[str, str | None]) -> list[str]:
    """Return path from root down to `nid` (inclusive), cycle-safe."""
    path: list[str] = []
    seen: set[str] = set()
    cur: str | None = nid
    while cur is not None and cur not in seen:
        seen.add(cur)
        path.append(cur)
        cur = parent_of.get(cur)
    path.reverse()
    return path


def layout_compound(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    *,
    parent_key: str = "parent_id",
    group_padding: float = 24.0,
    group_header_height: float = 28.0,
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
    relative_children: bool = False,
) -> dict[str, Any]:
    """Lay out a hierarchical compound graph bottom-up using Blood stratum_core.

    - Each container node's children are laid out first, and the container is
      auto-sized to enclose its children with ``group_padding`` and
      ``group_header_height``.
    - Cross-hierarchy edges are lifted to the lowest common ancestor level so
      connected groups are ordered and placed cleanly together.
    - When ``relative_children=True`` (React Flow convention), child ``x``/``y``
      are returned relative to their direct parent; otherwise absolute canvas
      coordinates are returned (JSON Canvas convention).
    """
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

    all_ids: list[str] = [str(n["id"]) for n in nodes]
    id_set = set(all_ids)
    widths: dict[str, float] = {str(n["id"]): float(n.get("width", 100.0)) for n in nodes}
    heights: dict[str, float] = {str(n["id"]): float(n.get("height", 40.0)) for n in nodes}

    parent_of: dict[str, str | None] = {}
    children_of: dict[str | None, list[str]] = {None: []}
    for n in nodes:
        nid = str(n["id"])
        raw_p = n.get(parent_key)
        pid = (
            str(raw_p) if raw_p is not None and str(raw_p) in id_set and str(raw_p) != nid else None
        )
        parent_of[nid] = pid
        children_of.setdefault(pid, []).append(nid)

    # Precompute ancestor paths and assign each edge to its lowest common ancestor container.
    anc_cache: dict[str, list[str]] = {nid: _ancestors(nid, parent_of) for nid in all_ids}
    lca_edges: dict[str | None, list[tuple[str, str]]] = {}

    for e in edges:
        s = str(e["source"])
        t = str(e["target"])
        if s not in id_set or t not in id_set or s == t:
            continue
        pa = anc_cache[s]
        pb = anc_cache[t]
        common = 0
        limit = min(len(pa), len(pb))
        while common < limit and pa[common] == pb[common]:
            common += 1
        # Skip ancestor-descendant containment edges
        if common == len(pa) or common == len(pb):
            continue
        lca_container: str | None = pa[common - 1] if common > 0 else None
        lifted_s = pa[common]
        lifted_t = pb[common]
        lca_edges.setdefault(lca_container, []).append((lifted_s, lifted_t))

    # Post-order (bottom-up) container traversal.
    rel_pos: dict[str, tuple[float, float]] = {}

    def _layout_container(container: str | None) -> tuple[float, float]:
        kids = children_of.get(container, [])
        if not kids:
            return widths.get(container or "", 0.0), heights.get(container or "", 0.0)

        for kid in kids:
            if kid in children_of:
                cw, ch = _layout_container(kid)
                widths[kid] = max(widths[kid], cw)
                heights[kid] = max(heights[kid], ch)

        kid_idx = {kid: i for i, kid in enumerate(kids)}
        kw = [widths[k] for k in kids]
        kh = [heights[k] for k in kids]
        esrc: list[int] = []
        etgt: list[int] = []
        for ls, lt in lca_edges.get(container, []):
            if ls in kid_idx and lt in kid_idx and ls != lt:
                esrc.append(kid_idx[ls])
                etgt.append(kid_idx[lt])

        inner_pad = group_padding if container is not None else effective_opts.padding
        inner_opts = LayoutOptions(
            direction=effective_opts.direction,
            layering=effective_opts.layering,
            node_placement=effective_opts.node_placement,
            crossing_sweeps=effective_opts.crossing_sweeps,
            spacing_node_node=effective_opts.spacing_node_node,
            spacing_between_layers=effective_opts.spacing_between_layers,
            padding=inner_pad,
            edge_routing=effective_opts.edge_routing,
            random_seed=effective_opts.random_seed,
        )
        xs, ys, _, _, _, _, bw, bh = run_layout_flat(kw, kh, esrc, etgt, inner_opts)
        header_off = group_header_height if container is not None else 0.0
        for i, kid in enumerate(kids):
            rel_pos[kid] = (xs[i], ys[i] + header_off)
        return bw, bh + header_off

    total_w, total_h = _layout_container(None)

    # Resolve absolute coordinates top-down.
    ox, oy = offset
    abs_pos: dict[str, tuple[float, float]] = {}

    def _resolve_abs(nid: str) -> tuple[float, float]:
        if nid in abs_pos:
            return abs_pos[nid]
        rx, ry = rel_pos.get(nid, (0.0, 0.0))
        pid = parent_of.get(nid)
        if pid is None:
            pos = (rx + ox, ry + oy)
        else:
            px, py = _resolve_abs(pid)
            pos = (px + rx, py + ry)
        abs_pos[nid] = pos
        return pos

    for nid in all_ids:
        _resolve_abs(nid)

    positioned_nodes: list[dict[str, Any]] = []
    for nid in all_ids:
        pid = parent_of[nid]
        if relative_children and pid is not None:
            nx, ny = rel_pos[nid]
        else:
            nx, ny = abs_pos[nid]
        positioned_nodes.append(
            {
                "id": nid,
                "x": nx,
                "y": ny,
                "width": widths[nid],
                "height": heights[nid],
                "parent_id": pid,
            }
        )

    vertical = effective_opts.direction in (Direction.DOWN, Direction.UP)
    positioned_edges: list[dict[str, Any]] = []
    for idx, e in enumerate(edges):
        eid = str(e.get("id", f"e{idx}"))
        s = str(e["source"])
        t = str(e["target"])
        bends: list[tuple[float, float]] = []
        if (
            s in abs_pos
            and t in abs_pos
            and s != t
            and effective_opts.edge_routing != EdgeRouting.POLYLINE
        ):
            sx = abs_pos[s][0] + widths[s] * 0.5
            sy = abs_pos[s][1] + heights[s] * 0.5
            tx = abs_pos[t][0] + widths[t] * 0.5
            ty = abs_pos[t][1] + heights[t] * 0.5
            if effective_opts.edge_routing == EdgeRouting.SPLINES:
                if vertical:
                    dy = (ty - sy) * 0.4
                    bends = [(sx, sy + dy), (tx, ty - dy)]
                else:
                    dx = (tx - sx) * 0.4
                    bends = [(sx + dx, sy), (tx - dx, ty)]
            else:
                if vertical:
                    mid_y = (sy + ty) * 0.5
                    bends = [(sx, mid_y), (tx, mid_y)]
                else:
                    mid_x = (sx + tx) * 0.5
                    bends = [(mid_x, sy), (mid_x, ty)]
        positioned_edges.append({"id": eid, "source": s, "target": t, "bends": bends})

    return {
        "nodes": positioned_nodes,
        "edges": positioned_edges,
        "width": total_w,
        "height": total_h,
    }
