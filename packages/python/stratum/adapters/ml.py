"""Zero-dependency ML compute-graph adapters for ONNX and PyTorch FX."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from stratum.layout import layout
from stratum.options import Direction, EdgeRouting, Layering, LayoutOptions, NodePlacement


def _estimate_box(label: str, default_w: float, default_h: float) -> tuple[float, float]:
    width = max(default_w, len(label) * 7.5 + 24.0)
    return width, default_h


def from_onnx(
    model_or_path: Any,
    *,
    include_initializers: bool = False,
    default_width: float = 120.0,
    default_height: float = 40.0,
    direction: str | Direction = Direction.DOWN,
    layering: str | Layering = Layering.LONGEST_PATH,
    node_placement: str | NodePlacement = NodePlacement.SIMPLE,
    edge_routing: str | EdgeRouting = EdgeRouting.ORTHOGONAL,
    spacing_node_node: float = 20.0,
    spacing_node_between_layers: float = 24.0,
    padding: float = 16.0,
    options: LayoutOptions | None = None,
) -> dict[str, Any]:
    """Lay out an ONNX model (`.onnx` file path, `onnx.ModelProto`, or `onnx.GraphProto`).

    Duck-typed with zero required dependencies: works with in-memory ONNX protos directly,
    or loads a `.onnx` file path when `onnx` is installed.
    """
    if isinstance(model_or_path, (str, Path)):
        try:
            import onnx  # type: ignore[import-not-found]
        except ImportError as exc:
            raise ImportError(
                "Loading a .onnx file path requires `onnx` (`pip install onnx`). "
                "Alternatively pass an in-memory ModelProto or GraphProto."
            ) from exc
        model = onnx.load(str(model_or_path), load_external_data=False)
        graph = model.graph
    else:
        graph = getattr(model_or_path, "graph", model_or_path)

    initializers: set[str] = {str(init.name) for init in getattr(graph, "initializer", ())}

    nodes: list[dict[str, Any]] = []
    meta_by_id: dict[str, dict[str, Any]] = {}
    tensor_producer: dict[str, str] = {}
    seen_ids: set[str] = set()

    def _add_node(nid: str, op_type: str, label: str) -> None:
        if nid in seen_ids:
            return
        seen_ids.add(nid)
        w, h = _estimate_box(label, default_width, default_height)
        nodes.append({"id": nid, "width": w, "height": h})
        meta_by_id[nid] = {"op_type": op_type, "label": label}

    # 1. Graph inputs
    for inp in getattr(graph, "input", ()):
        name = str(inp.name)
        if not name or (not include_initializers and name in initializers):
            continue
        nid = f"input:{name}"
        _add_node(nid, "Input", name)
        tensor_producer[name] = nid

    if include_initializers:
        for name in sorted(initializers):
            nid = f"init:{name}"
            _add_node(nid, "Initializer", name)
            tensor_producer[name] = nid

    # 2. Operator nodes
    op_nodes = list(getattr(graph, "node", ()))
    op_ids: list[str] = []
    for idx, op in enumerate(op_nodes):
        op_type = str(getattr(op, "op_type", "Op"))
        raw_name = str(getattr(op, "name", "") or "")
        nid = raw_name if raw_name and raw_name not in seen_ids else f"{op_type}_{idx}"
        label = f"{op_type} ({raw_name})" if raw_name else op_type
        _add_node(nid, op_type, label)
        op_ids.append(nid)
        for out_tensor in getattr(op, "output", ()):
            tname = str(out_tensor)
            if tname:
                tensor_producer[tname] = nid

    # 3. Edges between producers and consumers
    edges: list[dict[str, Any]] = []
    edge_meta: dict[str, dict[str, Any]] = {}
    for op, consumer_id in zip(op_nodes, op_ids, strict=True):
        for in_tensor in getattr(op, "input", ()):
            tname = str(in_tensor)
            if not tname:
                continue
            producer_id = tensor_producer.get(tname)
            if producer_id is None:
                continue
            eid = f"e{len(edges)}"
            edges.append({"id": eid, "source": producer_id, "target": consumer_id})
            edge_meta[eid] = {"tensor": tname}

    # 4. Graph outputs
    for out in getattr(graph, "output", ()):
        name = str(out.name)
        if not name:
            continue
        nid = f"output:{name}"
        _add_node(nid, "Output", name)
        producer_id = tensor_producer.get(name)
        if producer_id is not None:
            eid = f"e{len(edges)}"
            edges.append({"id": eid, "source": producer_id, "target": nid})
            edge_meta[eid] = {"tensor": name}

    res = layout(
        nodes,
        edges,
        direction=direction,
        layering=layering,
        node_placement=node_placement,
        edge_routing=edge_routing,
        spacing_node_node=spacing_node_node,
        spacing_node_between_layers=spacing_node_between_layers,
        padding=padding,
        options=options,
    )

    for n in res["nodes"]:
        n.update(meta_by_id[n["id"]])
    for e in res["edges"]:
        e.update(edge_meta[e["id"]])
    return res


def from_pytorch_fx(
    gm_or_graph: Any,
    *,
    include_attrs: bool = False,
    default_width: float = 120.0,
    default_height: float = 40.0,
    direction: str | Direction = Direction.DOWN,
    layering: str | Layering = Layering.LONGEST_PATH,
    node_placement: str | NodePlacement = NodePlacement.SIMPLE,
    edge_routing: str | EdgeRouting = EdgeRouting.ORTHOGONAL,
    spacing_node_node: float = 20.0,
    spacing_node_between_layers: float = 24.0,
    padding: float = 16.0,
    options: LayoutOptions | None = None,
) -> dict[str, Any]:
    """Lay out a PyTorch FX `GraphModule` or `torch.fx.Graph` with zero required dependencies.

    Duck-typed against `torch.fx.Graph.nodes` (`.name`, `.op`, `.target`, `.all_input_nodes`).
    """
    fx_graph = getattr(gm_or_graph, "graph", gm_or_graph)
    fx_nodes = list(getattr(fx_graph, "nodes", ()))

    nodes: list[dict[str, Any]] = []
    meta_by_id: dict[str, dict[str, Any]] = {}
    included: set[str] = set()

    for fx_node in fx_nodes:
        op = str(getattr(fx_node, "op", ""))
        if not include_attrs and op == "get_attr":
            continue
        nid = str(fx_node.name)
        target = getattr(fx_node, "target", "")
        target_name = getattr(target, "__name__", str(target))
        label = f"{nid}: {target_name}" if target_name and target_name != nid else nid
        w, h = _estimate_box(label, default_width, default_height)
        nodes.append({"id": nid, "width": w, "height": h})
        meta_by_id[nid] = {"op": op, "target": target_name, "label": label}
        included.add(nid)

    edges: list[dict[str, Any]] = []
    for fx_node in fx_nodes:
        tgt_id = str(fx_node.name)
        if tgt_id not in included:
            continue
        for inp in getattr(fx_node, "all_input_nodes", ()):
            src_id = str(inp.name)
            if src_id in included:
                edges.append({"id": f"e{len(edges)}", "source": src_id, "target": tgt_id})

    res = layout(
        nodes,
        edges,
        direction=direction,
        layering=layering,
        node_placement=node_placement,
        edge_routing=edge_routing,
        spacing_node_node=spacing_node_node,
        spacing_node_between_layers=spacing_node_between_layers,
        padding=padding,
        options=options,
    )

    for n in res["nodes"]:
        n.update(meta_by_id[n["id"]])
    return res
