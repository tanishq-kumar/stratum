"""Low-level ctypes bridge to the Blood-compiled libstratum shared library."""

from __future__ import annotations

import ctypes
import sys
from array import array
from collections.abc import Sequence
from dataclasses import dataclass
from itertools import accumulate, chain
from pathlib import Path
from typing import Any, Literal

from stratum.options import LayoutOptions

BufferLike = Any


@dataclass(frozen=True, slots=True)
class LabelPlaces:
    """Six values per edge: x, y, width, height and center of its label, or NaN without one.

    Then how far the drawing has to move, and its new size.
    """

    boxes: list[float]
    move: tuple[float, float]
    size: tuple[float, float]


@dataclass(frozen=True, slots=True)
class CompoundLayoutResult:
    """Node boxes and edge routes of a nested graph, from the Blood layout core."""

    x: list[float]
    y: list[float]
    width: list[float]
    height: list[float]
    bend_start: list[int]
    bend_len: list[int]
    bend_x: list[float]
    bend_y: list[float]
    total_width: float
    total_height: float
    # With label sizes.
    labels: LabelPlaces | None


@dataclass(frozen=True, slots=True)
class BufferLayoutResult:
    """Zero-copy contiguous buffer output from the Blood layout core."""

    x: array[float]
    y: array[float]
    bend_start: array[int]
    bend_len: array[int]
    bend_x: array[float]
    bend_y: array[float]
    width: float
    height: float


def _as_c_double_ptr(buf: BufferLike, count: int) -> Any:
    if count == 0:
        return None
    mv = memoryview(buf)
    if mv.format != "d" or not mv.c_contiguous:
        raise ValueError(f"expected contiguous float64 ('d') buffer, got format={mv.format!r}")
    if len(mv) != count:
        raise ValueError(f"buffer length mismatch: {len(mv)} != {count}")
    if mv.readonly:
        return (ctypes.c_double * count).from_buffer_copy(mv)
    return (ctypes.c_double * count).from_buffer(mv)


def _as_c_u32_ptr(buf: BufferLike, count: int) -> Any:
    if count == 0:
        return None
    mv = memoryview(buf)
    if mv.format != "I" or not mv.c_contiguous:
        raise ValueError(f"expected contiguous uint32 ('I') buffer, got format={mv.format!r}")
    if len(mv) != count:
        raise ValueError(f"buffer length mismatch: {len(mv)} != {count}")
    if mv.readonly:
        return (ctypes.c_uint32 * count).from_buffer_copy(mv)
    return (ctypes.c_uint32 * count).from_buffer(mv)


def _as_c_u8_ptr(buf: BufferLike, count: int) -> Any:
    if count == 0:
        return None
    mv = memoryview(buf)
    if mv.format != "B" or not mv.c_contiguous:
        raise ValueError(f"expected contiguous uint8 ('B') buffer, got format={mv.format!r}")
    if len(mv) != count:
        raise ValueError(f"buffer length mismatch: {len(mv)} != {count}")
    if mv.readonly:
        return (ctypes.c_uint8 * count).from_buffer_copy(mv)
    return (ctypes.c_uint8 * count).from_buffer(mv)


class _StratumOptionsC(ctypes.Structure):
    _fields_ = [
        ("direction", ctypes.c_uint32),
        ("layering", ctypes.c_uint32),
        ("node_placement", ctypes.c_uint32),
        ("crossing_sweeps", ctypes.c_uint32),
        ("spacing_node_node", ctypes.c_double),
        ("spacing_between_layers", ctypes.c_double),
        ("padding", ctypes.c_double),
        ("edge_routing", ctypes.c_uint32),
        ("random_seed", ctypes.c_uint64),
    ]


class _StratumBoundsC(ctypes.Structure):
    _fields_ = [
        ("width", ctypes.c_double),
        ("height", ctypes.c_double),
        ("total_bends", ctypes.c_uint64),
        ("status", ctypes.c_int32),
    ]


class _LabelCanvasC(ctypes.Structure):
    _fields_ = [
        ("move_x", ctypes.c_double),
        ("move_y", ctypes.c_double),
        ("width", ctypes.c_double),
        ("height", ctypes.c_double),
    ]


assert ctypes.sizeof(_StratumOptionsC) == 56, (
    f"StratumOptions ABI mismatch: {ctypes.sizeof(_StratumOptionsC)} != 56"
)
assert ctypes.sizeof(_StratumBoundsC) == 32, (
    f"StratumBounds ABI mismatch: {ctypes.sizeof(_StratumBoundsC)} != 32"
)


class StratumNativeError(RuntimeError):
    """Raised when the Blood native library reports a trap or status error."""


def _lib_filename() -> str:
    if sys.platform == "darwin":
        return "libstratum.dylib"
    if sys.platform == "win32":
        return "stratum.dll"
    return "libstratum.so"


_LIB: ctypes.CDLL | None = None


def _load_lib() -> ctypes.CDLL:
    global _LIB
    if _LIB is not None:
        return _LIB
    lib_path = Path(__file__).resolve().parent / "_lib" / _lib_filename()
    if not lib_path.exists():
        raise FileNotFoundError(
            f"Stratum native library not found at {lib_path}. Run `just build` first."
        )
    lib = ctypes.CDLL(str(lib_path))

    lib.stratum_version.argtypes = []
    lib.stratum_version.restype = ctypes.c_uint32

    lib.blood_last_trap_code.argtypes = []
    lib.blood_last_trap_code.restype = ctypes.c_int32

    lib.blood_last_trap_msg.argtypes = []
    lib.blood_last_trap_msg.restype = ctypes.c_char_p

    c_dbl_p = ctypes.POINTER(ctypes.c_double)
    c_u32_p = ctypes.POINTER(ctypes.c_uint32)
    layout_argtypes: list[Any] = [
        c_dbl_p,
        ctypes.c_size_t,  # node_w
        c_dbl_p,
        ctypes.c_size_t,  # node_h
        c_u32_p,
        ctypes.c_size_t,  # edge_src
        c_u32_p,
        ctypes.c_size_t,  # edge_tgt
        ctypes.POINTER(_StratumOptionsC),
        c_dbl_p,
        ctypes.c_size_t,  # out_x
        c_dbl_p,
        ctypes.c_size_t,  # out_y
        c_u32_p,
        ctypes.c_size_t,  # out_bend_start
        c_u32_p,
        ctypes.c_size_t,  # out_bend_len
        c_dbl_p,
        ctypes.c_size_t,  # out_bend_x
        c_dbl_p,
        ctypes.c_size_t,  # out_bend_y
    ]
    lib.stratum_layout_flat.argtypes = layout_argtypes
    lib.stratum_layout_flat.restype = _StratumBoundsC
    lib.stratum_layout_parallel.argtypes = layout_argtypes
    lib.stratum_layout_parallel.restype = _StratumBoundsC
    lib.stratum_max_bends.argtypes = [
        ctypes.c_uint32,  # n
        *layout_argtypes[4:8],
        ctypes.c_uint32,  # parallel
    ]
    lib.stratum_max_bends.restype = ctypes.c_uint64
    c_u8_p = ctypes.POINTER(ctypes.c_uint8)
    constrained_argtypes: list[Any] = [
        *layout_argtypes[:8],
        c_u8_p,
        ctypes.c_size_t,  # constraints
        *layout_argtypes[8:],
    ]
    lib.stratum_layout_constrained.argtypes = constrained_argtypes
    lib.stratum_layout_constrained.restype = _StratumBoundsC
    lib.stratum_layout_ex.argtypes = [
        *constrained_argtypes[:10],
        c_dbl_p,
        ctypes.c_size_t,  # label_w
        c_dbl_p,
        ctypes.c_size_t,  # label_h
        c_u8_p,
        ctypes.c_size_t,  # port_side
        c_dbl_p,
        ctypes.c_size_t,  # port_offset
        c_dbl_p,
        ctypes.c_size_t,  # previous
        *constrained_argtypes[10:],
        c_dbl_p,
        ctypes.c_size_t,  # out_label_lo
        c_dbl_p,
        ctypes.c_size_t,  # out_label_hi
    ]
    lib.stratum_layout_ex.restype = _StratumBoundsC
    compound_argtypes: list[Any] = [
        *layout_argtypes[:4],
        ctypes.POINTER(ctypes.c_int32),
        ctypes.c_size_t,  # parent_idx
        *layout_argtypes[4:9],
        ctypes.c_double,  # group_padding
        ctypes.c_double,  # group_header_height
        *layout_argtypes[9:13],
        *layout_argtypes[9:13],  # out_w, out_h
        *layout_argtypes[13:],
    ]
    lib.stratum_layout_compound_ex.argtypes = [
        *compound_argtypes[:13],
        c_dbl_p,
        ctypes.c_size_t,  # label_w
        c_dbl_p,
        ctypes.c_size_t,  # label_h
        ctypes.POINTER(ctypes.c_uint8),
        ctypes.c_size_t,  # port_side
        c_dbl_p,
        ctypes.c_size_t,  # port_offset
        *compound_argtypes[13:],
        c_dbl_p,
        ctypes.c_size_t,  # out_label_room
    ]
    lib.stratum_layout_compound_ex.restype = _StratumBoundsC
    lib.stratum_max_bends_compound.argtypes = compound_argtypes[4:10]
    lib.stratum_max_bends_compound.restype = ctypes.c_uint64
    lib.stratum_route_fixed.argtypes = [
        c_dbl_p,
        ctypes.c_size_t,  # nodes
        c_u32_p,
        ctypes.c_size_t,  # edges
        ctypes.POINTER(ctypes.c_int32),
        ctypes.c_size_t,  # parent
        c_u8_p,
        ctypes.c_size_t,  # port_side
        c_dbl_p,
        ctypes.c_size_t,  # port_offset
        ctypes.c_uint32,  # direction
        ctypes.c_uint32,  # flow_only
        ctypes.c_double,  # gap
        ctypes.c_uint32,  # used
        ctypes.c_uint32,  # dragging
        c_u32_p,
        ctypes.c_size_t,  # lens
        c_dbl_p,
        ctypes.c_size_t,  # out
    ]
    lib.stratum_route_fixed.restype = ctypes.c_int32

    lib.stratum_place_labels.argtypes = [
        c_dbl_p,
        ctypes.c_size_t,  # nodes
        ctypes.POINTER(ctypes.c_int32),
        ctypes.c_size_t,  # parents
        c_u32_p,
        ctypes.c_size_t,  # lines
        c_dbl_p,
        ctypes.c_size_t,  # labels
        c_dbl_p,
        ctypes.c_size_t,  # points
        ctypes.c_uint32,  # vertical
        *[ctypes.c_double] * 5,  # offset, size, padding
        ctypes.c_uint32,  # can_move
        c_dbl_p,
        ctypes.c_size_t,  # out
    ]
    lib.stratum_place_labels.restype = _LabelCanvasC
    doubles: list[Any] = [c_dbl_p, ctypes.c_size_t]
    numbers: list[Any] = [c_u32_p, ctypes.c_size_t]
    lib.stratum_place_layout_labels.argtypes = [
        *doubles * 4,  # x, y, width and height of each node
        ctypes.POINTER(ctypes.c_int32),
        ctypes.c_size_t,  # parents
        *numbers * 4,  # source, target, bend_start, bend_len
        *doubles * 6,  # bend_x, bend_y, label_w, label_h, room_lo, room_hi
        c_u8_p,
        ctypes.c_size_t,  # port_side
        c_dbl_p,
        ctypes.c_size_t,  # port_offset
        ctypes.c_uint32,  # whole
        ctypes.c_uint32,  # vertical
        *[ctypes.c_double] * 5,  # offset, size, padding
        ctypes.c_uint32,  # can_move
        c_dbl_p,
        ctypes.c_size_t,  # out
    ]
    lib.stratum_place_layout_labels.restype = _LabelCanvasC
    lib.stratum_to_svg.argtypes = [
        ctypes.c_double,
        ctypes.c_double,  # width, height
        ctypes.c_uint32,  # edge_routing
        c_dbl_p,
        ctypes.c_size_t,  # nodes
        c_u8_p,
        ctypes.c_size_t,  # groups
        c_dbl_p,
        ctypes.c_size_t,  # ports
        c_u32_p,
        ctypes.c_size_t,  # lines
        c_dbl_p,
        ctypes.c_size_t,  # points
        c_dbl_p,
        ctypes.c_size_t,  # labels
        c_u8_p,
        ctypes.c_size_t,  # text
        c_u32_p,
        ctypes.c_size_t,  # text_end
        ctypes.c_uint32,  # theme
        ctypes.c_double,  # padding
        c_u8_p,
        ctypes.c_size_t,  # out
    ]
    lib.stratum_to_svg.restype = ctypes.c_uint64

    _LIB = lib
    return lib


def _check_trap(lib: ctypes.CDLL) -> None:
    trap_code = int(lib.blood_last_trap_code())
    if trap_code != 0:
        raw_msg = lib.blood_last_trap_msg()
        msg = raw_msg.decode("utf-8", errors="replace") if raw_msg else "unknown trap"
        raise StratumNativeError(f"Blood trap {trap_code}: {msg}")


_C_TYPES: dict[str, Any] = {
    "d": ctypes.c_double,
    "i": ctypes.c_int32,
    "I": ctypes.c_uint32,
    "B": ctypes.c_uint8,
}


def _slice(code: str, values: Sequence[float] | bytes) -> tuple[Any, int]:
    """A pointer and a length, for an input slice of the library."""
    count = len(values)
    return (_C_TYPES[code] * count).from_buffer(array(code, values)) if count else None, count


def _bend_buffer(cap: int) -> Any:
    # ctypes asks for zeroed memory without touching it, so spare room costs almost nothing.
    return (ctypes.c_double * cap)() if cap else None


def _list(buf: Any, count: int, code: Literal["d", "I"] = "d") -> list[Any]:
    """The first ``count`` numbers of a ctypes array. Much faster than ``list(buf)``."""
    return memoryview(buf).cast("B").cast(code)[:count].tolist() if count else []


def _used_bends(buf: Any, total: int) -> array[float]:
    out = array("d")
    if total:
        out.frombytes(memoryview(buf)[:total].tobytes())
    return out


def native_version() -> int:
    """Return the ABI version compiled into libstratum."""
    return int(_load_lib().stratum_version())


def run_layout_flat(
    widths: list[float],
    heights: list[float],
    edge_src: list[int],
    edge_tgt: list[int],
    options: LayoutOptions,
    *,
    parallel: bool = False,
    constraints: list[int] | None = None,
    label_sizes: tuple[list[float], list[float]] | None = None,
    label_gaps: list[tuple[float, float]] | None = None,
    ports: tuple[list[int], list[float]] | None = None,
    previous: list[float] | None = None,
    label_places: list[LabelPlaces] | None = None,
    offset: tuple[float, float] = (0.0, 0.0),
) -> tuple[
    list[float],
    list[float],
    list[int],
    list[int],
    list[float],
    list[float],
    float,
    float,
]:
    """Execute the Blood layout kernel over contiguous C-backed array buffers.

    ``label_sizes`` holds one label width and height per edge. The core then widens the layer
    gaps to fit them, and ``label_gaps`` receives the flow-axis bounds of each edge's gap.
    ``label_places`` receives the places of the labels in a drawing with this ``offset``. An edge
    without a label then needs NaN as its label width.

    ``ports`` holds the side codes and offsets of the ports at both ends of each edge, two entries
    per edge with the source end first. The core uses them to order nodes with fewer crossings, and
    the bends lead from port to port.

    ``previous`` holds the middle of each node across the flow in an older layout, or NaN for a new
    node. Nodes in the same layer keep that order.
    """
    lib = _load_lib()
    n = len(widths)
    m = len(edge_src)

    w_arr = array("d", widths)
    h_arr = array("d", heights)
    src_arr = array("I", edge_src)
    tgt_arr = array("I", edge_tgt)

    c_w = (ctypes.c_double * n).from_buffer(w_arr) if n else None
    c_h = (ctypes.c_double * n).from_buffer(h_arr) if n else None
    c_src = (ctypes.c_uint32 * m).from_buffer(src_arr) if m else None
    c_tgt = (ctypes.c_uint32 * m).from_buffer(tgt_arr) if m else None
    use_constrained = constraints is not None and len(constraints) == n and any(constraints)
    use_ex = previous is not None or ((label_sizes is not None or ports is not None) and m > 0)
    bend_cap = int(
        lib.stratum_max_bends(
            n, c_src, m, c_tgt, m, int(parallel and not use_constrained and not use_ex)
        )
    )
    if ports is not None:
        # Ports can add 4 bends to each edge.
        bend_cap += 4 * m

    out_x_arr = array("d", [0.0]) * n
    out_y_arr = array("d", [0.0]) * n
    out_bs_arr = array("I", [0]) * m
    out_bl_arr = array("I", [0]) * m

    out_x = (ctypes.c_double * n).from_buffer(out_x_arr) if n else None
    out_y = (ctypes.c_double * n).from_buffer(out_y_arr) if n else None
    out_bs = (ctypes.c_uint32 * m).from_buffer(out_bs_arr) if m else None
    out_bl = (ctypes.c_uint32 * m).from_buffer(out_bl_arr) if m else None
    out_bx = _bend_buffer(bend_cap)
    out_by = _bend_buffer(bend_cap)

    c_opts = _StratumOptionsC(
        direction=int(options.direction),
        layering=int(options.layering),
        node_placement=int(options.node_placement),
        crossing_sweeps=options.crossing_sweeps,
        spacing_node_node=options.spacing_node_node,
        spacing_between_layers=options.spacing_between_layers,
        padding=options.padding,
        edge_routing=int(options.edge_routing),
        random_seed=options.random_seed,
    )

    c_arr = array("B", constraints) if use_constrained and constraints else None
    c_constraints = (ctypes.c_uint8 * n).from_buffer(c_arr) if c_arr is not None else None

    if use_ex:
        lw_arr = array("d", label_sizes[0] if label_sizes else [])
        lh_arr = array("d", label_sizes[1] if label_sizes else [])
        ps_arr = array("B", ports[0] if ports else [])
        po_arr = array("d", ports[1] if ports else [])
        pv_arr = array("d", previous or [])
        lo_arr = array("d", [0.0]) * m
        hi_arr = array("d", [0.0]) * m
        bounds = lib.stratum_layout_ex(
            c_w,
            n,
            c_h,
            n,
            c_src,
            m,
            c_tgt,
            m,
            c_constraints,
            n if use_constrained else 0,
            (ctypes.c_double * m).from_buffer(lw_arr) if lw_arr else None,
            len(lw_arr),
            (ctypes.c_double * m).from_buffer(lh_arr) if lh_arr else None,
            len(lh_arr),
            (ctypes.c_uint8 * len(ps_arr)).from_buffer(ps_arr) if ps_arr else None,
            len(ps_arr),
            (ctypes.c_double * len(po_arr)).from_buffer(po_arr) if po_arr else None,
            len(po_arr),
            (ctypes.c_double * len(pv_arr)).from_buffer(pv_arr) if pv_arr else None,
            len(pv_arr),
            ctypes.byref(c_opts),
            out_x,
            n,
            out_y,
            n,
            out_bs,
            m,
            out_bl,
            m,
            out_bx,
            bend_cap,
            out_by,
            bend_cap,
            (ctypes.c_double * m).from_buffer(lo_arr) if m else None,
            m,
            (ctypes.c_double * m).from_buffer(hi_arr) if m else None,
            m,
        )
        if label_gaps is not None and label_places is None:
            label_gaps.extend(zip(lo_arr, hi_arr, strict=True))
        if label_places is not None and label_sizes is not None and bounds.status == 0:
            placed = _place_layout_labels(
                lib,
                [(out_x, n), (out_y, n), (c_w, n), (c_h, n)],
                (None, 0),
                [(c_src, m), (c_tgt, m), (out_bs, m), (out_bl, m)],
                [(out_bx, bend_cap), (out_by, bend_cap)],
                label_sizes,
                [_slice("d", lo_arr), _slice("d", hi_arr)],
                [_slice("B", ps_arr), _slice("d", po_arr)],
                options,
                offset=offset,
                size=(bounds.width, bounds.height),
            )
            label_places.append(placed)
    elif use_constrained:
        bounds = lib.stratum_layout_constrained(
            c_w,
            n,
            c_h,
            n,
            c_src,
            m,
            c_tgt,
            m,
            c_constraints,
            n,
            ctypes.byref(c_opts),
            out_x,
            n,
            out_y,
            n,
            out_bs,
            m,
            out_bl,
            m,
            out_bx,
            bend_cap,
            out_by,
            bend_cap,
        )
    else:
        entry = lib.stratum_layout_parallel if parallel else lib.stratum_layout_flat
        bounds = entry(
            c_w,
            n,
            c_h,
            n,
            c_src,
            m,
            c_tgt,
            m,
            ctypes.byref(c_opts),
            out_x,
            n,
            out_y,
            n,
            out_bs,
            m,
            out_bl,
            m,
            out_bx,
            bend_cap,
            out_by,
            bend_cap,
        )

    _check_trap(lib)

    if bounds.status != 0:
        raise StratumNativeError(f"stratum_layout_flat failed with status {bounds.status}")

    total_bends = int(bounds.total_bends)
    if total_bends > bend_cap:
        raise StratumNativeError(f"{total_bends} bends do not fit the buffer of {bend_cap}")

    return (
        out_x_arr.tolist(),
        out_y_arr.tolist(),
        out_bs_arr.tolist(),
        out_bl_arr.tolist(),
        _list(out_bx, total_bends),
        _list(out_by, total_bends),
        float(bounds.width),
        float(bounds.height),
    )


def run_layout_compound(
    widths: list[float],
    heights: list[float],
    parents: list[int],
    edge_src: list[int],
    edge_tgt: list[int],
    options: LayoutOptions,
    *,
    group_padding: float,
    group_header_height: float,
    label_sizes: tuple[list[float], list[float]] | None = None,
    ports: tuple[list[int], list[float]] | None = None,
    offset: tuple[float, float] = (0.0, 0.0),
) -> CompoundLayoutResult:
    """Lay out nested containers and route every edge. ``parents`` holds -1 for the top level.

    ``label_sizes`` holds the widths and heights of the edge labels, one of each per edge, with NaN
    as the width of an edge without one. Only the places of labels have the ``offset`` in them.
    ``ports`` holds side codes and offsets, two of each per edge, the source end first. A negative
    offset is a share of the side: -0.5 is its middle.
    """
    lib = _load_lib()
    n = len(widths)
    m = len(edge_src)
    if len(heights) != n or len(parents) != n:
        raise ValueError(f"widths ({n}), heights and parents must have the same length")
    if len(edge_tgt) != m:
        raise ValueError(f"edge_src ({m}) and edge_tgt ({len(edge_tgt)}) length mismatch")

    port_side, port_offset = ports or ([], [])
    port_sides, port_offsets = _slice("B", port_side), _slice("d", port_offset)
    port_count = len(port_side)
    label_w, label_h = label_sizes or ([], [])
    label_count = len(label_w)
    out_room = (ctypes.c_double * (4 * label_count))()
    c_w, _ = _slice("d", widths)
    c_h, _ = _slice("d", heights)
    c_parents, _ = _slice("i", parents)
    c_src, _ = _slice("I", edge_src)
    c_tgt, _ = _slice("I", edge_tgt)
    out_x, out_y, out_w, out_h = ((ctypes.c_double * n)() for _ in range(4))
    out_bs = (ctypes.c_uint32 * m)()
    out_bl = (ctypes.c_uint32 * m)()
    # Ports can add 6 bends to each edge.
    bend_cap = (
        int(lib.stratum_max_bends_compound(c_parents, n, c_src, m, c_tgt, m)) + 3 * port_count
    )
    out_bx = _bend_buffer(bend_cap)
    out_by = _bend_buffer(bend_cap)

    c_opts = _StratumOptionsC(
        direction=int(options.direction),
        layering=int(options.layering),
        node_placement=int(options.node_placement),
        crossing_sweeps=options.crossing_sweeps,
        spacing_node_node=options.spacing_node_node,
        spacing_between_layers=options.spacing_between_layers,
        padding=options.padding,
        edge_routing=int(options.edge_routing),
        random_seed=options.random_seed,
    )
    bounds = lib.stratum_layout_compound_ex(
        c_w,
        n,
        c_h,
        n,
        c_parents,
        n,
        c_src,
        m,
        c_tgt,
        m,
        ctypes.byref(c_opts),
        group_padding,
        group_header_height,
        *_slice("d", label_w),
        *_slice("d", label_h),
        *port_sides,
        *port_offsets,
        out_x,
        n,
        out_y,
        n,
        out_w,
        n,
        out_h,
        n,
        out_bs,
        m,
        out_bl,
        m,
        out_bx,
        bend_cap,
        out_by,
        bend_cap,
        out_room,
        4 * label_count,
    )

    _check_trap(lib)
    if bounds.status != 0:
        raise StratumNativeError(f"stratum_layout_compound_ex failed with status {bounds.status}")
    total_bends = int(bounds.total_bends)
    if total_bends > bend_cap:
        raise StratumNativeError(f"{total_bends} bends do not fit the buffer of {bend_cap}")

    labels = None
    if label_sizes is not None:
        labels = _place_layout_labels(
            lib,
            [(out_x, n), (out_y, n), (out_w, n), (out_h, n)],
            (c_parents, n),
            [(c_src, m), (c_tgt, m), (out_bs, m), (out_bl, m)],
            [(out_bx, bend_cap), (out_by, bend_cap)],
            label_sizes,
            [(out_room, 4 * label_count), (None, 0)],
            [port_sides, port_offsets],
            options,
            offset=offset,
            size=(bounds.width, bounds.height),
        )

    return CompoundLayoutResult(
        x=_list(out_x, n),
        y=_list(out_y, n),
        width=_list(out_w, n),
        height=_list(out_h, n),
        bend_start=_list(out_bs, m, "I"),
        bend_len=_list(out_bl, m, "I"),
        bend_x=_list(out_bx, total_bends),
        bend_y=_list(out_by, total_bends),
        total_width=float(bounds.width),
        total_height=float(bounds.height),
        labels=labels,
    )


def _place_layout_labels(
    lib: ctypes.CDLL,
    boxes: Sequence[tuple[Any, int]],
    parents: tuple[Any, int],
    ends: Sequence[tuple[Any, int]],
    bends: Sequence[tuple[Any, int]],
    label_sizes: tuple[Sequence[float], Sequence[float]],
    rooms: Sequence[tuple[Any, int]],
    ports: Sequence[tuple[Any, int]],
    options: LayoutOptions,
    *,
    offset: tuple[float, float],
    size: tuple[float, float],
) -> LabelPlaces:
    """Place the labels of a layout from the arrays that it got and wrote, each with its length."""
    count = 6 * len(label_sizes[0])
    out = (ctypes.c_double * count)()
    canvas = lib.stratum_place_layout_labels(
        *chain(*boxes, parents, *ends, *bends),
        *_slice("d", label_sizes[0]),
        *_slice("d", label_sizes[1]),
        *chain(*rooms, *ports),
        int(parents[1] > 0 and int(options.edge_routing) == 0),
        int(int(options.direction) >= 2),
        *offset,
        *size,
        options.padding,
        1,
        out,
        count,
    )
    _check_trap(lib)
    return LabelPlaces(
        _list(out, count), (canvas.move_x, canvas.move_y), (canvas.width, canvas.height)
    )


def run_place_labels(
    nodes: Sequence[float],
    parents: Sequence[int],
    lines: Sequence[int],
    labels: Sequence[float],
    points: Sequence[float],
    *,
    vertical: bool,
    offset: tuple[float, float],
    size: tuple[float, float],
    padding: float,
    can_move: bool,
) -> tuple[list[float], tuple[float, float, float, float]]:
    """Place edge labels with ``stratum_core.place_labels``, which describes every input.

    Returns six values per label: x, y, width, height and its center. Then how far the drawing has
    to move, and its new size.
    """
    lib = _load_lib()
    out = (ctypes.c_double * len(labels))()
    canvas = lib.stratum_place_labels(
        *_slice("d", nodes),
        *_slice("i", parents),
        *_slice("I", lines),
        *_slice("d", labels),
        *_slice("d", points),
        int(vertical),
        *offset,
        *size,
        padding,
        int(can_move),
        out,
        len(out),
    )
    _check_trap(lib)
    return _list(out, len(out)), (canvas.move_x, canvas.move_y, canvas.width, canvas.height)


def run_to_svg(
    *,
    size: tuple[float, float],
    edge_routing: int,
    nodes: Sequence[float],
    groups: Sequence[int],
    ports: Sequence[float],
    lines: Sequence[int],
    points: Sequence[float],
    labels: Sequence[float],
    texts: Sequence[str],
    theme: int,
    padding: float,
) -> str:
    """Draw a graph as SVG with ``stratum_core.draw_svg``, which describes every input."""
    lib = _load_lib()
    encoded = [text.encode("utf-8", "replace") for text in texts]
    ends = list(accumulate(len(text) for text in encoded))
    inputs = (
        *size,
        edge_routing,
        *_slice("d", nodes),
        *_slice("B", groups),
        *_slice("d", ports),
        *_slice("I", lines),
        *_slice("d", points),
        *_slice("d", labels),
        *_slice("B", b"".join(encoded)),
        *_slice("I", ends),
        theme,
        padding,
    )
    # Enough for most drawings. The library says how much it needs.
    room = 2048 + 100 * len(nodes) + 60 * len(lines) + 20 * len(points) + 2 * ends[-1]
    while True:
        out = (ctypes.c_uint8 * room)()
        needed = int(lib.stratum_to_svg(*inputs, out, room))
        _check_trap(lib)
        if needed <= room:
            return bytes(memoryview(out)[:needed]).decode("utf-8")
        room = needed


def run_routes(
    nodes: Sequence[float],
    edges: Sequence[int],
    parents: Sequence[int],
    ports: tuple[list[int], list[float]] | None,
    *,
    direction: int,
    flow_only: bool,
    gap: float,
    dragging: bool,
    before: tuple[Sequence[int], Sequence[float]] | None,
) -> tuple[list[int], list[float]]:
    """Find paths for edges between nodes that keep their places.

    ``nodes`` holds x, y, width and height of each node, and ``edges`` the source and target of each
    edge. ``before`` is an earlier outcome for the same edges. Returns the number of points of each
    edge with the flags of the core, and a copy of ``nodes`` followed by x and y of all points.
    """
    lib = _load_lib()
    m = len(edges) // 2
    port_side, port_offset = ports or ([], [])
    old_lens, old_out = before or ((), ())
    cap = max(len(nodes) + 24 * m, len(old_out))
    while True:
        lens = (ctypes.c_uint32 * m)()
        out = (ctypes.c_double * cap)()
        memoryview(lens).cast("B")[: 4 * len(old_lens)] = array("I", old_lens).tobytes()
        memoryview(out).cast("B")[: 8 * len(old_out)] = array("d", old_out).tobytes()
        total = int(
            lib.stratum_route_fixed(
                *_slice("d", nodes),
                *_slice("I", edges),
                *_slice("i", parents),
                *_slice("B", port_side),
                *_slice("d", port_offset),
                direction,
                int(flow_only),
                gap,
                len(old_out),
                int(dragging),
                lens,
                m,
                out,
                cap,
            )
        )
        _check_trap(lib)
        if total < 0:
            raise StratumNativeError(f"stratum_route_fixed failed with status {total}")
        if total <= cap:
            return _list(lens, m, "I"), _list(out, total)
        cap = total


def run_layout_buffers(
    widths: BufferLike,
    heights: BufferLike,
    edge_src: BufferLike,
    edge_tgt: BufferLike,
    options: LayoutOptions | None = None,
    *,
    parallel: bool = False,
    constraints: BufferLike | None = None,
) -> BufferLayoutResult:
    """Zero-copy layout over contiguous float64, uint32, and optional uint8 buffers.

    Accepts ``array.array``, ``memoryview``, NumPy ``ndarray`` (float64/uint32/uint8),
    or any C-contiguous PEP 3118 buffer without copying through Python lists.
    """
    lib = _load_lib()
    opts = options or LayoutOptions()

    w_mv = memoryview(widths)
    h_mv = memoryview(heights)
    s_mv = memoryview(edge_src)
    t_mv = memoryview(edge_tgt)

    n = len(w_mv)
    m = len(s_mv)
    if len(h_mv) != n:
        raise ValueError(f"widths ({n}) and heights ({len(h_mv)}) length mismatch")
    if len(t_mv) != m:
        raise ValueError(f"edge_src ({m}) and edge_tgt ({len(t_mv)}) length mismatch")

    c_w = _as_c_double_ptr(widths, n)
    c_h = _as_c_double_ptr(heights, n)
    c_src = _as_c_u32_ptr(edge_src, m)
    c_tgt = _as_c_u32_ptr(edge_tgt, m)
    c_constraints = _as_c_u8_ptr(constraints, n) if constraints is not None else None
    use_constrained = c_constraints is not None and n > 0

    out_x_arr = array("d", [0.0]) * n
    out_y_arr = array("d", [0.0]) * n
    out_bs_arr = array("I", [0]) * m
    out_bl_arr = array("I", [0]) * m
    bend_cap = int(
        lib.stratum_max_bends(n, c_src, m, c_tgt, m, int(parallel and not use_constrained))
    )

    c_ox = (ctypes.c_double * n).from_buffer(out_x_arr) if n else None
    c_oy = (ctypes.c_double * n).from_buffer(out_y_arr) if n else None
    c_bs = (ctypes.c_uint32 * m).from_buffer(out_bs_arr) if m else None
    c_bl = (ctypes.c_uint32 * m).from_buffer(out_bl_arr) if m else None
    c_bx = _bend_buffer(bend_cap)
    c_by = _bend_buffer(bend_cap)

    c_opts = _StratumOptionsC(
        direction=int(opts.direction),
        layering=int(opts.layering),
        node_placement=int(opts.node_placement),
        crossing_sweeps=opts.crossing_sweeps,
        spacing_node_node=opts.spacing_node_node,
        spacing_between_layers=opts.spacing_between_layers,
        padding=opts.padding,
        edge_routing=int(opts.edge_routing),
        random_seed=opts.random_seed,
    )

    if use_constrained:
        bounds = lib.stratum_layout_constrained(
            c_w,
            n,
            c_h,
            n,
            c_src,
            m,
            c_tgt,
            m,
            c_constraints,
            n,
            ctypes.byref(c_opts),
            c_ox,
            n,
            c_oy,
            n,
            c_bs,
            m,
            c_bl,
            m,
            c_bx,
            bend_cap,
            c_by,
            bend_cap,
        )
    else:
        entry = lib.stratum_layout_parallel if parallel else lib.stratum_layout_flat
        bounds = entry(
            c_w,
            n,
            c_h,
            n,
            c_src,
            m,
            c_tgt,
            m,
            ctypes.byref(c_opts),
            c_ox,
            n,
            c_oy,
            n,
            c_bs,
            m,
            c_bl,
            m,
            c_bx,
            bend_cap,
            c_by,
            bend_cap,
        )

    _check_trap(lib)

    if bounds.status != 0:
        raise StratumNativeError(f"stratum_layout_flat failed with status {bounds.status}")

    total_bends = int(bounds.total_bends)
    if total_bends > bend_cap:
        raise StratumNativeError(f"{total_bends} bends do not fit the buffer of {bend_cap}")

    return BufferLayoutResult(
        x=out_x_arr,
        y=out_y_arr,
        bend_start=out_bs_arr,
        bend_len=out_bl_arr,
        bend_x=_used_bends(c_bx, total_bends),
        bend_y=_used_bends(c_by, total_bends),
        width=float(bounds.width),
        height=float(bounds.height),
    )
