"""Checks on node input shared by the flat and the compound layout."""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any


def node_size(raw: Any) -> float:
    """A width or height. Sizes that are not finite numbers from 0 on count as 0, as in the core."""
    size = float(raw)
    return size if math.isfinite(size) and size >= 0.0 else 0.0


def check_unique_ids(ids: Sequence[str]) -> None:
    """Raise ValueError if two nodes share an id."""
    if len(set(ids)) == len(ids):
        return
    seen: set[str] = set()
    for node_id in ids:
        if node_id in seen:
            raise ValueError(f"duplicate node id: {node_id!r}")
        seen.add(node_id)
