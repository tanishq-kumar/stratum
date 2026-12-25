"""Head-to-head wall-time & peak-RAM benchmark: Stratum (Blood) vs py-layerd (Rust).

Run from the stratum repo root after `just build-release`:
    uv run python benchmarks/compare_layerd.py [--quick]
"""

from __future__ import annotations

import argparse
import json
import random
import resource
import subprocess
import sys
import time
from pathlib import Path


def _gen_workload(kind: str) -> tuple[list[float], list[float], list[int], list[int]]:
    rng = random.Random(0)
    if kind == "chain_1k":
        n = 1_000
        return [80.0] * n, [30.0] * n, list(range(n - 1)), list(range(1, n))
    if kind == "chain_10k":
        n = 10_000
        return [80.0] * n, [30.0] * n, list(range(n - 1)), list(range(1, n))
    if kind == "chain_100k":
        n = 100_000
        return [80.0] * n, [30.0] * n, list(range(n - 1)), list(range(1, n))
    if kind == "layered_10k":
        n = 10_000
        src: list[int] = []
        tgt: list[int] = []
        for i in range(n - 1):
            src.append(i)
            tgt.append(i + 1)
            if i + 3 < n:
                src.append(i)
                tgt.append(i + 3)
        return [100.0] * n, [40.0] * n, src, tgt
    if kind == "multi_comp_16x500":
        comps, per = 16, 500
        n = comps * per
        src = []
        tgt = []
        for c in range(comps):
            base = c * per
            for j in range(per - 1):
                src.append(base + j)
                tgt.append(base + j + 1)
                if j + 4 < per:
                    src.append(base + j)
                    tgt.append(base + j + 4)
        return [80.0] * n, [30.0] * n, src, tgt
    if kind == "dense_dag_500_5k":
        n, m = 500, 5_000
        edges_set: set[tuple[int, int]] = set()
        while len(edges_set) < m:
            s = rng.randint(0, n - 2)
            t = rng.randint(s + 1, n - 1)
            edges_set.add((s, t))
        src = [s for s, _ in edges_set]
        tgt = [t for _, t in edges_set]
        return [60.0] * n, [30.0] * n, src, tgt
    raise ValueError(f"unknown workload: {kind}")


def _worker(engine: str, kind: str) -> None:
    widths, heights, src, tgt = _gen_workload(kind)
    n, m = len(widths), len(src)

    if engine in ("stratum", "stratum_par"):
        from stratum._native import run_layout_flat
        from stratum.options import LayoutOptions

        opts = LayoutOptions()
        # Warm import
        t0 = time.perf_counter()
        _, _, _, _, bx, _, w, h = run_layout_flat(
            widths, heights, src, tgt, opts, parallel=(engine == "stratum_par")
        )
        ms = (time.perf_counter() - t0) * 1000.0
        bends = len(bx)
    elif engine == "py_layerd":
        from py_layerd._core import EdgeSpec, NodeSpec, layout_flat_py  # type: ignore[import-not-found]

        ns = [NodeSpec(i + 1, widths[i], heights[i]) for i in range(n)]
        es = [EdgeSpec(i + 1, src[i] + 1, tgt[i] + 1) for i in range(m)]
        t0 = time.perf_counter()
        r = layout_flat_py(ns, es)
        ms = (time.perf_counter() - t0) * 1000.0
        bends = len(r.bend_x)
        w, h = float(r.width), float(r.height)
    else:
        raise ValueError(f"unknown engine: {engine}")

    rss_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
    print(
        json.dumps(
            {
                "engine": engine,
                "workload": kind,
                "nodes": n,
                "edges": m,
                "ms": round(ms, 2),
                "peak_rss_mib": round(rss_mb, 2),
                "bends": bends,
                "width": round(w, 1),
                "height": round(h, 1),
            }
        )
    )


def _run_sub(python_exe: str, engine: str, kind: str) -> dict[str, object] | None:
    proc = subprocess.run(
        [python_exe, str(Path(__file__).resolve()), "--worker", engine, kind],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        return None
    for line in reversed(proc.stdout.strip().splitlines()):
        if line.startswith("{"):
            return json.loads(line)  # type: ignore[no-any-return]
    return None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worker", nargs=2, metavar=("ENGINE", "WORKLOAD"))
    parser.add_argument("--quick", action="store_true")
    parser.add_argument(
        "--py-layerd-python",
        default=str(Path(__file__).resolve().parents[2] / "py-layerd" / ".venv" / "bin" / "python"),
    )
    args = parser.parse_args()

    if args.worker:
        _worker(args.worker[0], args.worker[1])
        return

    workloads = ["chain_1k", "chain_10k", "layered_10k", "multi_comp_16x500", "dense_dag_500_5k"]
    if not args.quick:
        workloads.append("chain_100k")

    has_py_layerd = Path(args.py_layerd_python).exists()
    rows: list[str] = [
        "| Workload | Nodes / Edges | Stratum (ms / MiB) | Stratum Parallel (ms / MiB) | py-layerd Rust (ms / MiB) |",
        "|---|---:|---:|---:|---:|",
    ]
    for kind in workloads:
        s1 = _run_sub(sys.executable, "stratum", kind)
        sp = _run_sub(sys.executable, "stratum_par", kind)
        pl = _run_sub(args.py_layerd_python, "py_layerd", kind) if has_py_layerd else None

        assert s1 is not None and sp is not None
        pl_str = f"{pl['ms']} ms / {pl['peak_rss_mib']} MiB" if pl else "n/a"
        rows.append(
            f"| `{kind}` | {s1['nodes']:,} / {s1['edges']:,} "
            f"| {s1['ms']} ms / {s1['peak_rss_mib']} MiB "
            f"| {sp['ms']} ms / {sp['peak_rss_mib']} MiB "
            f"| {pl_str} |"
        )
    print("\n".join(rows))


if __name__ == "__main__":
    main()
