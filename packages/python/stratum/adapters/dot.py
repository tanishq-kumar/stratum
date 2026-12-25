"""Zero-dependency Graphviz DOT adapter (`from_dot`, `to_dot`, `dot_layout`).

Supports:
- `digraph` and `graph` declarations
- Quoted and unquoted node IDs, chained edges (`a -> b -> c`), and `--` / `->`
- Node attributes: `width`, `height`, `label`, `rank` (`source`/`FIRST`, `sink`/`LAST`)
- Edge attributes: `label`, `id`
- `subgraph cluster_*` blocks mapped to compound `parentId` containers
- C/C++ style `//` and `/* ... */` comments and `#` line comments
"""

from __future__ import annotations

import itertools
import re
from collections.abc import Mapping, Sequence
from typing import Any

from stratum.compound import layout_compound
from stratum.layout import layout
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement

_BLOCK_COMMENT = re.compile(r"/\*.*?\*/", re.DOTALL)
_LINE_COMMENT = re.compile(r"(?://|#).*$", re.MULTILINE)
_ATTR_PAIR = re.compile(r'([A-Za-z_][A-Za-z0-9_]*)\s*=\s*("(?:\\.|[^"\\])*"|[^,;\s\]]+)')
_SUBGRAPH_HEAD = re.compile(r"^subgraph\s+([A-Za-z_][A-Za-z0-9_]*|\"(?:\\.|[^\"\\])*\")?\s*$")


def _unquote(raw: str) -> str:
    s = raw.strip()
    if len(s) >= 2 and s[0] == '"' and s[-1] == '"':
        return s[1:-1].replace('\\"', '"').replace("\\\\", "\\")
    return s


def _quote(raw: str) -> str:
    if re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", raw):
        return raw
    escaped = raw.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def _parse_attrs(bracket_body: str) -> dict[str, str]:
    attrs: dict[str, str] = {}
    for m in _ATTR_PAIR.finditer(bracket_body):
        attrs[m.group(1).lower()] = _unquote(m.group(2))
    return attrs


def _split_statements(body: str) -> list[str]:
    """Split DOT body into top-level statements while preserving `{ ... }` and `[ ... ]`."""
    stmts: list[str] = []
    cur: list[str] = []
    in_quote = False
    esc = False
    bracket_depth = 0
    brace_depth = 0

    for ch in body:
        if esc:
            cur.append(ch)
            esc = False
            continue
        if ch == "\\" and in_quote:
            cur.append(ch)
            esc = True
            continue
        if ch == '"':
            in_quote = not in_quote
            cur.append(ch)
            continue
        if not in_quote:
            if ch == "[":
                bracket_depth += 1
            elif ch == "]":
                bracket_depth = max(0, bracket_depth - 1)
            elif ch == "{":
                brace_depth += 1
            elif ch == "}":
                brace_depth = max(0, brace_depth - 1)
                cur.append(ch)
                if brace_depth == 0 and bracket_depth == 0:
                    s = "".join(cur).strip()
                    if s:
                        stmts.append(s)
                    cur.clear()
                continue
            elif ch in (";", "\n") and bracket_depth == 0 and brace_depth == 0:
                s = "".join(cur).strip()
                if s:
                    stmts.append(s)
                cur.clear()
                continue
        cur.append(ch)

    tail = "".join(cur).strip()
    if tail:
        stmts.append(tail)
    return stmts


def _extract_attr_block(stmt: str) -> tuple[str, dict[str, str]]:
    """Split trailing `[...]` attribute block from a DOT statement."""
    in_quote = False
    esc = False
    start = -1
    for i, ch in enumerate(stmt):
        if esc:
            esc = False
            continue
        if ch == "\\" and in_quote:
            esc = True
            continue
        if ch == '"':
            in_quote = not in_quote
            continue
        if not in_quote and ch == "[":
            start = i
            break
    if start == -1:
        return stmt.strip(), {}
    end = stmt.rfind("]")
    if end == -1 or end < start:
        return stmt.strip(), {}
    return stmt[:start].strip(), _parse_attrs(stmt[start + 1 : end])


def _split_edge_chain(head: str) -> list[str]:
    """Split `a -> b -> c` or `a -- b` respecting quoted identifiers."""
    parts: list[str] = []
    cur: list[str] = []
    in_quote = False
    esc = False
    i = 0
    n = len(head)
    while i < n:
        ch = head[i]
        if esc:
            cur.append(ch)
            esc = False
            i += 1
            continue
        if ch == "\\" and in_quote:
            cur.append(ch)
            esc = True
            i += 1
            continue
        if ch == '"':
            in_quote = not in_quote
            cur.append(ch)
            i += 1
            continue
        if not in_quote and i + 1 < n and head[i : i + 2] in ("->", "--"):
            parts.append(_unquote("".join(cur)))
            cur.clear()
            i += 2
            continue
        cur.append(ch)
        i += 1
    tail = _unquote("".join(cur))
    if tail:
        parts.append(tail)
    return parts


def from_dot(
    dot_text: str,
    *,
    default_width: float = 100.0,
    default_height: float = 40.0,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]:
    """Parse a Graphviz DOT string into `(nodes, edges, graph_meta)`.

    Returns generic Stratum node/edge dicts plus parsed graph metadata (e.g. `direction`).
    """
    cleaned = _BLOCK_COMMENT.sub(" ", dot_text)
    cleaned = _LINE_COMMENT.sub("", cleaned)

    open_brace = cleaned.find("{")
    close_brace = cleaned.rfind("}")
    if open_brace == -1 or close_brace == -1 or close_brace <= open_brace:
        raise ValueError("invalid DOT input: missing top-level `{ ... }` block")

    body = cleaned[open_brace + 1 : close_brace]
    nodes_by_id: dict[str, dict[str, Any]] = {}
    node_order: list[str] = []
    edges: list[dict[str, Any]] = []
    meta: dict[str, Any] = {}

    def _ensure_node(nid: str, parent_id: str | None = None) -> dict[str, Any]:
        if nid not in nodes_by_id:
            entry: dict[str, Any] = {
                "id": nid,
                "width": default_width,
                "height": default_height,
            }
            if parent_id is not None:
                entry["parentId"] = parent_id
            nodes_by_id[nid] = entry
            node_order.append(nid)
        elif parent_id is not None and "parentId" not in nodes_by_id[nid]:
            nodes_by_id[nid]["parentId"] = parent_id
        return nodes_by_id[nid]

    def _parse_block(block_body: str, parent_id: str | None) -> None:
        for stmt in _split_statements(block_body):
            if "{" in stmt and stmt.endswith("}"):
                b_open = stmt.find("{")
                head = stmt[:b_open].strip()
                inner = stmt[b_open + 1 : -1]
                m = _SUBGRAPH_HEAD.match(head)
                if m is not None:
                    raw_name = _unquote(m.group(1)) if m.group(1) else ""
                    if raw_name.startswith("cluster"):
                        grp = _ensure_node(raw_name, parent_id)
                        grp["is_group"] = True
                        _parse_block(inner, raw_name)
                    else:
                        _parse_block(inner, parent_id)
                continue

            head, attrs = _extract_attr_block(stmt)
            low = head.lower()
            if low in ("graph", "node", "edge"):
                if low == "graph" and "rankdir" in attrs:
                    rd = attrs["rankdir"].upper()
                    meta["direction"] = {"LR": "RIGHT", "RL": "LEFT", "TB": "DOWN", "BT": "UP"}.get(
                        rd, "RIGHT"
                    )
                continue

            # Top-level key=value graph attribute like `rankdir=LR`
            if "=" in head and "->" not in head and "--" not in head:
                kv = _parse_attrs(head)
                if "rankdir" in kv:
                    rd = kv["rankdir"].upper()
                    meta["direction"] = {"LR": "RIGHT", "RL": "LEFT", "TB": "DOWN", "BT": "UP"}.get(
                        rd, "RIGHT"
                    )
                elif "label" in kv and parent_id is not None and parent_id in nodes_by_id:
                    nodes_by_id[parent_id]["label"] = kv["label"]
                continue

            chain = _split_edge_chain(head)
            if len(chain) >= 2:
                for u, v in itertools.pairwise(chain):
                    # Strip optional DOT port suffix (`node:port`)
                    u_clean = u.split(":", 1)[0].strip()
                    v_clean = v.split(":", 1)[0].strip()
                    _ensure_node(u_clean, parent_id)
                    _ensure_node(v_clean, parent_id)
                    edge_dict: dict[str, Any] = {
                        "id": attrs.get("id", f"e{len(edges)}"),
                        "source": u_clean,
                        "target": v_clean,
                    }
                    if "label" in attrs:
                        edge_dict["label"] = attrs["label"]
                    edges.append(edge_dict)
            elif len(chain) == 1:
                nid = chain[0].split(":", 1)[0].strip()
                if not nid:
                    continue
                node = _ensure_node(nid, parent_id)
                if "label" in attrs:
                    node["label"] = attrs["label"]
                if "width" in attrs:
                    try:
                        # Graphviz widths are often in inches (<= 10) or pixels (> 10)
                        w_val = float(attrs["width"])
                        node["width"] = w_val * 72.0 if w_val <= 10.0 else w_val
                    except ValueError:
                        pass
                if "height" in attrs:
                    try:
                        h_val = float(attrs["height"])
                        node["height"] = h_val * 72.0 if h_val <= 10.0 else h_val
                    except ValueError:
                        pass
                if "rank" in attrs:
                    rk = attrs["rank"].lower()
                    if rk in ("source", "min", "first"):
                        node["layer_constraint"] = "FIRST"
                    elif rk in ("sink", "max", "last"):
                        node["layer_constraint"] = "LAST"

    _parse_block(body, None)
    nodes = [nodes_by_id[nid] for nid in node_order]
    return nodes, edges, meta


def to_dot(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    *,
    graph_name: str = "stratum",
    direction: str | Direction = Direction.RIGHT,
) -> str:
    """Export Stratum nodes and edges to a Graphviz DOT `digraph` string."""
    d = Direction.parse(direction)
    rankdir = {
        Direction.RIGHT: "LR",
        Direction.LEFT: "RL",
        Direction.DOWN: "TB",
        Direction.UP: "BT",
    }[d]

    lines: list[str] = [f"digraph {_quote(graph_name)} {{", f"  rankdir={rankdir};"]
    for node in nodes:
        nid = str(node["id"])
        attrs: list[str] = []
        if "label" in node:
            attrs.append(f"label={_quote(str(node['label']))}")
        if "x" in node and "y" in node:
            attrs.append(f'pos="{float(node["x"]):.1f},{float(node["y"]):.1f}!"')
        attr_str = f" [{', '.join(attrs)}]" if attrs else ""
        lines.append(f"  {_quote(nid)}{attr_str};")

    for edge in edges:
        src = _quote(str(edge["source"]))
        tgt = _quote(str(edge["target"]))
        lbl = edge.get("label")
        attr_str = f" [label={_quote(str(lbl))}]" if lbl else ""
        lines.append(f"  {src} -> {tgt}{attr_str};")

    lines.append("}")
    return "\n".join(lines) + "\n"


def dot_layout(
    dot_text: str,
    *,
    direction: str | Direction | None = None,
    layering: str | Layering = Layering.LONGEST_PATH,
    node_placement: str | NodePlacement = NodePlacement.SIMPLE,
    edge_routing: str | EdgeRouting = EdgeRouting.ORTHOGONAL,
    spacing_node_node: float = 20.0,
    spacing_node_between_layers: float = 20.0,
    padding: float = 12.0,
    options: LayoutOptions | None = None,
    default_width: float = 100.0,
    default_height: float = 40.0,
) -> dict[str, Any]:
    """Parse a Graphviz DOT graph and lay it out with Stratum's Blood core."""
    nodes, edges, meta = from_dot(
        dot_text, default_width=default_width, default_height=default_height
    )
    eff_dir: str | Direction = (
        direction if direction is not None else meta.get("direction", Direction.RIGHT)
    )
    has_parents = any("parentId" in n for n in nodes)
    if has_parents:
        return layout_compound(
            nodes,
            edges,
            parent_key="parentId",
            direction=eff_dir,
            layering=layering,
            node_placement=node_placement,
            edge_routing=edge_routing,
            spacing_node_node=spacing_node_node,
            spacing_node_between_layers=spacing_node_between_layers,
            padding=padding,
            options=options,
        )
    return layout(
        nodes,
        edges,
        direction=eff_dir,
        layering=layering,
        node_placement=node_placement,
        edge_routing=edge_routing,
        spacing_node_node=spacing_node_node,
        spacing_node_between_layers=spacing_node_between_layers,
        padding=padding,
        options=options,
    )
