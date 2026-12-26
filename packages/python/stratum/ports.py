"""Explicit node port constraints and handle-aware edge anchor routing."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from enum import StrEnum
from typing import Any


class PortSide(StrEnum):
    """Side of a node boundary where a port/handle is attached."""

    NORTH = "NORTH"
    SOUTH = "SOUTH"
    EAST = "EAST"
    WEST = "WEST"

    @classmethod
    def parse(cls, value: str | PortSide) -> PortSide:
        if isinstance(value, cls):
            return value
        norm = value.strip().upper()
        aliases = {
            "N": cls.NORTH,
            "TOP": cls.NORTH,
            "NORTH": cls.NORTH,
            "S": cls.SOUTH,
            "BOTTOM": cls.SOUTH,
            "SOUTH": cls.SOUTH,
            "E": cls.EAST,
            "RIGHT": cls.EAST,
            "EAST": cls.EAST,
            "W": cls.WEST,
            "LEFT": cls.WEST,
            "WEST": cls.WEST,
        }
        if norm not in aliases:
            raise ValueError(f"unknown port side: {value!r}")
        return aliases[norm]

    def normal(self) -> tuple[float, float]:
        """Outward unit normal vector for this side."""
        if self is PortSide.NORTH:
            return (0.0, -1.0)
        if self is PortSide.SOUTH:
            return (0.0, 1.0)
        if self is PortSide.EAST:
            return (1.0, 0.0)
        return (-1.0, 0.0)


@dataclass(frozen=True, slots=True)
class PortSpec:
    """Declarative port attached to a node side."""

    id: str
    side: PortSide
    offset: float | None = None


@dataclass(frozen=True, slots=True)
class PositionedPort:
    """Resolved absolute coordinates of a port on a positioned node."""

    id: str
    side: PortSide
    x: float
    y: float


def _parse_port(raw: PortSpec | Mapping[str, Any]) -> PortSpec:
    if isinstance(raw, PortSpec):
        return raw
    pid = str(raw["id"])
    side = PortSide.parse(raw.get("side", PortSide.EAST))
    raw_offset = raw.get("offset")
    offset = float(raw_offset) if raw_offset is not None else None
    return PortSpec(id=pid, side=side, offset=offset)


def resolve_node_ports(
    node_x: float,
    node_y: float,
    node_w: float,
    node_h: float,
    raw_ports: Sequence[PortSpec | Mapping[str, Any]],
) -> list[PositionedPort]:
    """Compute absolute (x, y) anchor coordinates for all ports on a single node."""
    parsed = [_parse_port(p) for p in raw_ports]
    if not parsed:
        return []

    by_side: dict[PortSide, list[PortSpec]] = {
        PortSide.NORTH: [],
        PortSide.SOUTH: [],
        PortSide.EAST: [],
        PortSide.WEST: [],
    }
    for spec in parsed:
        by_side[spec.side].append(spec)

    resolved: dict[str, PositionedPort] = {}
    for side, specs in by_side.items():
        count = len(specs)
        if count == 0:
            continue
        span = node_w if side in (PortSide.NORTH, PortSide.SOUTH) else node_h
        for idx, spec in enumerate(specs):
            pos = spec.offset if spec.offset is not None else span * (idx + 1) / (count + 1)
            clamped = max(0.0, min(span, pos))
            if side is PortSide.NORTH:
                px, py = node_x + clamped, node_y
            elif side is PortSide.SOUTH:
                px, py = node_x + clamped, node_y + node_h
            elif side is PortSide.EAST:
                px, py = node_x + node_w, node_y + clamped
            else:
                px, py = node_x, node_y + clamped
            resolved[spec.id] = PositionedPort(id=spec.id, side=side, x=px, y=py)

    return [resolved[spec.id] for spec in parsed]


# Codes of the sides in the native core. 0 means no port.
_SIDE_CODES = {PortSide.NORTH: 1, PortSide.SOUTH: 2, PortSide.EAST: 3, PortSide.WEST: 4}


def edge_port_ids(edge: Mapping[str, Any]) -> tuple[Any, Any]:
    """Ids of the ports an edge starts and ends at, or None."""
    return (
        edge.get("source_port") or edge.get("sourceHandle"),
        edge.get("target_port") or edge.get("targetHandle"),
    )


def edge_port_specs(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    ends: Sequence[tuple[int, int]],
    sizes: Sequence[tuple[float, float]],
) -> tuple[list[int], list[float]] | None:
    """Side codes and offsets of the ports at both ends of every edge, or None if there are none.

    ``ends`` holds the node indices of each edge. Both lists have two entries per edge, the source
    end first.
    """
    by_node: dict[int, dict[str, tuple[int, float]]] = {}
    for idx, node in enumerate(nodes):
        raw_ports = node.get("ports")
        if raw_ports:
            by_node[idx] = {
                p.id: (
                    _SIDE_CODES[p.side],
                    p.x if p.side in (PortSide.NORTH, PortSide.SOUTH) else p.y,
                )
                for p in resolve_node_ports(0.0, 0.0, *sizes[idx], raw_ports)
            }
    if not by_node:
        return None
    sides: list[int] = []
    offsets: list[float] = []
    for edge, end_nodes in zip(edges, ends, strict=True):
        for node_idx, port_id in zip(end_nodes, edge_port_ids(edge), strict=True):
            side, offset = by_node.get(node_idx, {}).get(str(port_id), (0, 0.0))
            sides.append(side)
            offsets.append(offset)
    return (sides, offsets) if any(sides) else None


def attach_port_anchors(
    bends: list[tuple[float, float]],
    src_port: PositionedPort | None,
    tgt_port: PositionedPort | None,
    *,
    stub_length: float = 12.0,
) -> tuple[list[tuple[float, float]], tuple[float, float] | None, tuple[float, float] | None]:
    """Prepend/append clean outward stub bends for explicit source/target ports."""
    out: list[tuple[float, float]] = []
    src_pt: tuple[float, float] | None = None
    tgt_pt: tuple[float, float] | None = None

    if src_port is not None:
        src_pt = (src_port.x, src_port.y)
        nx, ny = src_port.side.normal()
        out.append((src_port.x + nx * stub_length, src_port.y + ny * stub_length))

    out.extend(bends)

    if tgt_port is not None:
        tgt_pt = (tgt_port.x, tgt_port.y)
        nx, ny = tgt_port.side.normal()
        out.append((tgt_port.x + nx * stub_length, tgt_port.y + ny * stub_length))

    return out, src_pt, tgt_pt
