"""Typed layout options for Stratum."""

from __future__ import annotations

from dataclasses import dataclass
from enum import IntEnum


class Direction(IntEnum):
    """Primary flow direction for layered layout."""

    RIGHT = 0
    LEFT = 1
    DOWN = 2
    UP = 3

    @classmethod
    def parse(cls, value: str | Direction) -> Direction:
        if isinstance(value, Direction):
            return value
        normalized = value.strip().upper()
        try:
            return cls[normalized]
        except KeyError as exc:
            raise ValueError(
                f"unknown direction {value!r}; expected one of RIGHT, LEFT, DOWN, UP"
            ) from exc


class Layering(IntEnum):
    """Layer assignment strategy."""

    LONGEST_PATH = 0
    NETWORK_SIMPLEX = 1

    @classmethod
    def parse(cls, value: str | Layering) -> Layering:
        if isinstance(value, Layering):
            return value
        normalized = value.strip().upper()
        if normalized in ("LONGEST_PATH", "LONGEST-PATH"):
            return cls.LONGEST_PATH
        if normalized in ("NETWORK_SIMPLEX", "NETWORK-SIMPLEX"):
            return cls.NETWORK_SIMPLEX
        raise ValueError(f"unknown layering {value!r}; expected longest_path or network_simplex")


class NodePlacement(IntEnum):
    """Node coordinate assignment strategy."""

    SIMPLE = 0
    BRANDES_KOEPF = 1

    @classmethod
    def parse(cls, value: str | NodePlacement) -> NodePlacement:
        if isinstance(value, NodePlacement):
            return value
        normalized = value.strip().upper()
        if normalized == "SIMPLE":
            return cls.SIMPLE
        if normalized in ("BRANDES_KOEPF", "BRANDES-KOEPF", "BK"):
            return cls.BRANDES_KOEPF
        raise ValueError(f"unknown node_placement {value!r}; expected simple or brandes_koepf")


class EdgeRouting(IntEnum):
    """Edge routing strategy."""

    ORTHOGONAL = 0
    POLYLINE = 1
    SPLINES = 2

    @classmethod
    def parse(cls, value: str | EdgeRouting) -> EdgeRouting:
        if isinstance(value, EdgeRouting):
            return value
        normalized = value.strip().upper()
        try:
            return cls[normalized]
        except KeyError as exc:
            raise ValueError(
                f"unknown edge_routing {value!r}; expected orthogonal, polyline, or splines"
            ) from exc


class LayerConstraint(IntEnum):
    """Optional node layer pinning constraint enforced by the Blood core."""

    NONE = 0
    FIRST = 1
    LAST = 2

    @classmethod
    def parse(cls, value: str | LayerConstraint | None) -> LayerConstraint:
        if value is None:
            return cls.NONE
        if isinstance(value, LayerConstraint):
            return value
        normalized = value.strip().upper()
        try:
            return cls[normalized]
        except KeyError as exc:
            raise ValueError(
                f"unknown layer_constraint {value!r}; expected NONE, FIRST, or LAST"
            ) from exc


@dataclass(frozen=True, slots=True)
class LayoutOptions:
    """Configuration options passed to the native Blood layout core."""

    direction: Direction = Direction.RIGHT
    layering: Layering = Layering.LONGEST_PATH
    node_placement: NodePlacement = NodePlacement.SIMPLE
    crossing_sweeps: int = 7
    spacing_node_node: float = 20.0
    spacing_between_layers: float = 20.0
    padding: float = 12.0
    edge_routing: EdgeRouting = EdgeRouting.ORTHOGONAL
    random_seed: int = 1

    def __post_init__(self) -> None:
        if isinstance(self.direction, str):
            object.__setattr__(self, "direction", Direction.parse(self.direction))
        if isinstance(self.layering, str):
            object.__setattr__(self, "layering", Layering.parse(self.layering))
        if isinstance(self.node_placement, str):
            object.__setattr__(self, "node_placement", NodePlacement.parse(self.node_placement))
        if isinstance(self.edge_routing, str):
            object.__setattr__(self, "edge_routing", EdgeRouting.parse(self.edge_routing))
