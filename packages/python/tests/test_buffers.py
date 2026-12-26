from __future__ import annotations

from array import array
from typing import Any

import pytest
from stratum import EdgeRouting, LayoutOptions, _native, layout_buffers


def test_zero_copy_array_buffers() -> None:
    w = array("d", [100.0, 100.0, 100.0, 100.0])
    h = array("d", [40.0, 40.0, 40.0, 40.0])
    src = array("I", [0, 1, 2, 0])
    tgt = array("I", [1, 2, 3, 3])

    res = layout_buffers(w, h, src, tgt)
    assert len(res.x) == 4
    assert len(res.y) == 4
    assert res.x[0] < res.x[1] < res.x[2] < res.x[3]
    # Long edge 0 -> 3 goes around the nodes in between: two bends out and two back
    assert res.bend_len[3] == 4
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


def _skip_graph(parts: int, n: int = 40, skip: int = 25) -> tuple[int, array[int], array[int]]:
    """`parts` separate chains, each with edges that jump far ahead and need many bends."""
    src, tgt = array("I"), array("I")
    for p in range(parts):
        for i in range(n):
            for j in (i + 1, i + skip):
                if j < n:
                    src.append(p * n + i)
                    tgt.append(p * n + j)
    return parts * n, src, tgt


@pytest.mark.parametrize("parallel", [False, True])
def test_many_bends_need_only_one_layout_run(
    monkeypatch: pytest.MonkeyPatch, parallel: bool
) -> None:
    n, src, tgt = _skip_graph(parts=2)
    lib = _native._load_lib()
    runs: list[str] = []

    class CountingLib:
        def __getattr__(self, name: str) -> Any:
            if name.startswith("stratum_layout"):
                runs.append(name)
            return getattr(lib, name)

    monkeypatch.setattr(_native, "_LIB", CountingLib())
    sizes = array("d", [50.0]) * n
    res = layout_buffers(sizes, sizes, src, tgt, parallel=parallel)

    assert len(runs) == 1
    assert len(res.bend_x) == sum(res.bend_len) > 2 * len(src)
    assert min(res.bend_len) > 0


def test_parallel_keeps_the_long_edge_limits_of_each_part() -> None:
    # Together the parts pass 2,048 nodes, where a single graph gets a much smaller bend limit.
    n, src, tgt = _skip_graph(parts=60)
    sizes = array("d", [50.0]) * n
    res = layout_buffers(sizes, sizes, src, tgt, parallel=True)
    one = layout_buffers(sizes[:40], sizes[:40], src[:54], tgt[:54])
    assert len(res.bend_x) == 60 * len(one.bend_x)
