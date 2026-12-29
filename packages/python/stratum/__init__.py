"""Stratum — Blood-powered layered graph layout engine with Python bindings."""

from __future__ import annotations

from stratum._native import BufferLayoutResult, native_version, run_layout_buffers
from stratum.adapters import (
    dot_layout,
    elk_json,
    from_dot,
    from_networkx,
    from_onnx,
    from_pytorch_fx,
    from_xyflow,
    json_canvas,
    react_flow,
    route_react_flow,
    to_dot,
    to_mermaid,
)
from stratum.compound import layout_compound
from stratum.labels import EdgeLabelBox
from stratum.layout import layout
from stratum.options import (
    Direction,
    EdgeRouting,
    LayerConstraint,
    Layering,
    LayoutOptions,
    NodePlacement,
)
from stratum.ports import PortSide, PortSpec, PositionedPort
from stratum.routes import route_edges
from stratum.svg import to_svg

layout_buffers = run_layout_buffers

__all__ = [
    "BufferLayoutResult",
    "Direction",
    "EdgeLabelBox",
    "EdgeRouting",
    "LayerConstraint",
    "Layering",
    "LayoutOptions",
    "NodePlacement",
    "PortSide",
    "PortSpec",
    "PositionedPort",
    "dot_layout",
    "elk_json",
    "from_dot",
    "from_networkx",
    "from_onnx",
    "from_pytorch_fx",
    "from_xyflow",
    "json_canvas",
    "layout",
    "layout_buffers",
    "layout_compound",
    "native_version",
    "react_flow",
    "route_edges",
    "route_react_flow",
    "to_dot",
    "to_mermaid",
    "to_svg",
]

__version__ = "0.2.4"
