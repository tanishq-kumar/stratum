"""Explicit node port constraints and handle-aware edge anchor routing."""

from __future__ import annotations

from collections.abc import Container, Mapping, Sequence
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
        side = _SIDES.get(value.strip().upper())
        if side is None:
            raise ValueError(f"unknown port side: {value!r}")
        return side

    def normal(self) -> tuple[float, float]:
        """Outward unit normal vector for this side."""
        if self is PortSide.NORTH:
            return (0.0, -1.0)
        if self is PortSide.SOUTH:
            return (0.0, 1.0)
        if self is PortSide.EAST:
            return (1.0, 0.0)
        return (-1.0, 0.0)


_SIDES = {
    "N": PortSide.NORTH,
    "TOP": PortSide.NORTH,
    "NORTH": PortSide.NORTH,
    "S": PortSide.SOUTH,
    "BOTTOM": PortSide.SOUTH,
    "SOUTH": PortSide.SOUTH,
    "E": PortSide.EAST,
    "RIGHT": PortSide.EAST,
    "EAST": PortSide.EAST,
    "W": PortSide.WEST,
    "LEFT": PortSide.WEST,
    "WEST": PortSide.WEST,
}

# Codes of the sides in the native core. 0 means no port.
_SIDE_CODES = {PortSide.NORTH: 1, PortSide.SOUTH: 2, PortSide.EAST: 3, PortSide.WEST: 4}
_SIDE_NAMES = ("", "NORTH", "SOUTH", "EAST", "WEST")

# A port on its node: the code of its side, and x and y from the top left corner of the node.
PortPlace = tuple[int, float, float]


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


def port_places(
    raw_ports: Sequence[PortSpec | Mapping[str, Any]], width: float, height: float
) -> dict[str, PortPlace]:
    """Where the ports of a node of this size are, by id. Ports without an offset share a side."""
    specs: list[tuple[str, int, float | None]] = []
    counts = [0, 0, 0, 0, 0]
    for raw in raw_ports:
        if isinstance(raw, PortSpec):
            port_id, side, offset = raw.id, raw.side, raw.offset
        else:
            port_id, side, offset = str(raw["id"]), raw.get("side", "EAST"), raw.get("offset")
        # A side has the same hash as its name.
        code = _SIDE_CODES.get(side) or _SIDE_CODES[PortSide.parse(side)]
        counts[code] += 1
        specs.append((port_id, code, None if offset is None else float(offset)))

    places: dict[str, PortPlace] = {}
    seen = [0, 0, 0, 0, 0]
    for port_id, code, offset in specs:
        span = width if code <= 2 else height
        seen[code] += 1
        at = span * seen[code] / (counts[code] + 1) if offset is None else offset
        at = max(0.0, min(span, at))
        old = places.get(port_id)
        if old is not None and old[0] > code:
            continue
        if code == 1:
            places[port_id] = (1, at, 0.0)
        elif code == 2:
            places[port_id] = (2, at, height)
        elif code == 3:
            places[port_id] = (3, width, at)
        else:
            places[port_id] = (4, 0.0, at)
    return places


def placed_ports(
    places: Mapping[str, PortPlace],
    raw_ports: Sequence[PortSpec | Mapping[str, Any]],
    x: float,
    y: float,
) -> list[dict[str, Any]]:
    """The ports of a node at this place, as in layout results."""
    ids = (
        places
        if len(places) == len(raw_ports)
        else [p.id if isinstance(p, PortSpec) else str(p["id"]) for p in raw_ports]
    )
    return [
        {"id": i, "side": _SIDE_NAMES[code], "x": x + px, "y": y + py}
        for i, (code, px, py) in ((i, places[i]) for i in ids)
    ]


def resolve_node_ports(
    node_x: float,
    node_y: float,
    node_w: float,
    node_h: float,
    raw_ports: Sequence[PortSpec | Mapping[str, Any]],
) -> list[PositionedPort]:
    """Compute absolute (x, y) anchor coordinates for all ports on a single node."""
    return [
        PositionedPort(id=p["id"], side=PortSide(p["side"]), x=p["x"], y=p["y"])
        for p in placed_ports(port_places(raw_ports, node_w, node_h), raw_ports, node_x, node_y)
    ]


def edge_port_ids(edge: Mapping[str, Any]) -> tuple[Any, Any]:
    """Ids of the ports an edge starts and ends at, or None."""
    return (
        edge.get("source_port") or edge.get("sourceHandle"),
        edge.get("target_port") or edge.get("targetHandle"),
    )


def _ports_on_any_size(
    raw_ports: Sequence[PortSpec | Mapping[str, Any]],
) -> dict[str, tuple[int, float]]:
    places = port_places(raw_ports, 1.0, 1.0)
    out: dict[str, tuple[int, float]] = {}
    for spec in map(_parse_port, raw_ports):
        code, x, y = places[spec.id]
        share = x if code <= 2 else y
        out[spec.id] = (code, max(0.0, spec.offset) if spec.offset is not None else -share)
    return out


def edge_port_specs(
    nodes: Sequence[Mapping[str, Any]],
    edges: Sequence[Mapping[str, Any]],
    sources: Sequence[int],
    targets: Sequence[int],
    widths: Sequence[float],
    heights: Sequence[float],
    grows: Container[int] = (),
    places: dict[int, dict[str, PortPlace]] | None = None,
) -> tuple[list[int], list[float]] | None:
    """Side codes and offsets of the ports at both ends of every edge, or None if there are none.

    ``sources`` and ``targets`` hold the node index of both ends of each edge. Both lists have two
    entries per edge, the source end first. A node in ``grows`` gets its size from the layout, so a
    port there without an offset is given as a share of its side, which the core takes as a negative
    number. ``places`` receives the ports of all other nodes, by the index of the node.
    """
    by_node: dict[int, dict[str, tuple[int, float]]] = {}
    for idx, node in enumerate(nodes):
        raw_ports = node.get("ports")
        if not raw_ports:
            continue
        if idx in grows:
            by_node[idx] = _ports_on_any_size(raw_ports)
            continue
        own = port_places(raw_ports, widths[idx], heights[idx])
        if places is not None:
            places[idx] = own
        by_node[idx] = {i: (code, x if code <= 2 else y) for i, (code, x, y) in own.items()}
    if not by_node:
        return None
    sides: list[int] = []
    offsets: list[float] = []
    no_ports: dict[str, tuple[int, float]] = {}
    no_port = (0, 0.0)
    for edge, source, target in zip(edges, sources, targets, strict=True):
        source_id, target_id = edge_port_ids(edge)
        side, offset = by_node.get(source, no_ports).get(str(source_id), no_port)
        sides.append(side)
        offsets.append(offset)
        side, offset = by_node.get(target, no_ports).get(str(target_id), no_port)
        sides.append(side)
        offsets.append(offset)
    return (sides, offsets) if any(sides) else None
