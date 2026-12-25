from __future__ import annotations

from array import array

import pytest
from stratum import EdgeRouting, LayoutOptions, layout_buffers


def test_zero_copy_array_buffers() -> None:
    w = array("d", [100.0, 100.0, 100.0, 100.0])
    h = array("d", [40.0, 40.0, 40.0, 40.0])
    src = array("I", [0, 1, 2, 0])
    tgt = array("I", [1, 2, 3, 3])

    res = layout_buffers(w, h, src, tgt)
    assert len(res.x) == 4
    assert len(res.y) == 4
    assert res.x[0] < res.x[1] < res.x[2] < res.x[3]
    # Long edge 0 -> 3 produces 2 intermediate dummy waypoints
    assert res.bend_len[3] == 2
    assert res.width > 0.0
    assert res.height > 0.0


def test_zero_copy_memoryview_and_empty() -> None:
    empty_d = array("d")
    empty_i = array("I")
    res = layout_buffers(memoryview(empty_d), memoryview(empty_d), empty_i, empty_i)
    assert len(res.x) == 0
    assert res.width == 0.0


def test_zero_copy_readonly_bytes_and_format_validation() -> None:
    bad_w = array("f", [10.0, 20.0])  # float32 instead of float64
    h = array("d", [10.0, 20.0])
    s = array("I", [0])
    t = array("I", [1])
    with pytest.raises(ValueError, match="float64"):
        layout_buffers(bad_w, h, s, t)


def test_zero_copy_10k_chain() -> None:
    n = 10_000
    w = array("d", [80.0]) * n
    h = array("d", [30.0]) * n
    src = array("I", range(n - 1))
    tgt = array("I", range(1, n))
    opts = LayoutOptions(edge_routing=EdgeRouting.POLYLINE)
    res = layout_buffers(w, h, src, tgt, options=opts)
    assert len(res.x) == n
    assert res.x[0] < res.x[n - 1]
    assert len(res.bend_x) == 0
