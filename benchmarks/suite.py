"""layerd-style head-to-head benchmark suite: Stratum (Blood) vs py-layerd (Rust).

Every engine runs in its own process, several rounds over, and the engines take turns within a
round, so a busy moment on the machine cannot land on one of them alone. The result is the median
of the round medians, plus peak memory. Fixtures:
  - Synthetic Regular: chain-64, chain-1k, tree-1023, grid-32x32, layered-10k
  - Synthetic Stress:  bipartite-32x32, fanout-1-100-1, dense-dag-500-5k, cycle-100-800
  - Large Models:      gpt2-10, large-dataflow, transformer-x64 (from ../layerd/benchmark/fixtures/large-models)
  - Scale Ladder:      chain-100k

Run via:
    just bench-suite
"""

from __future__ import annotations

import argparse
import ctypes
import json
import platform
import random
import resource
import statistics
import subprocess
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from render_charts import chart_markdown, render_group

LAYERD_LARGE_MODELS = (
    Path(__file__).resolve().parents[2] / "layerd" / "benchmark" / "fixtures" / "large-models"
)


class _StratumBenchResultC(ctypes.Structure):
    _fields_ = [
        ("median_ns", ctypes.c_uint64),
        ("algo_heap_bytes", ctypes.c_uint64),
        ("algo_heap_allocs", ctypes.c_uint64),
        ("total_bends", ctypes.c_uint64),
        ("status", ctypes.c_int32),
    ]


# Every speedup compares like with like. These are the methods layerd uses by default, so Stratum
# is switched to them. "stratum_blood_default" is Stratum as it comes: longest path and simple
# placement, which is faster but does less work, so no speedup is taken from it.
SAME_METHODS = "network simplex layering, Brandes-Koepf placement, orthogonal edges"


def _options(engine: str) -> Any:
    from stratum.options import Layering, LayoutOptions, NodePlacement

    if engine == "stratum_blood_default":
        return LayoutOptions()
    return LayoutOptions(
        layering=Layering.NETWORK_SIMPLEX, node_placement=NodePlacement.BRANDES_KOEPF
    )


# A Python-timed run stops starting new iterations after this long, but always finishes one.
TIME_BUDGET_S = 10.0


def _timed(call: Callable[[], object], warmups: int, iters: int) -> float:
    """Median wall time of `call` in ms, within the time budget."""
    start = time.perf_counter()
    for _ in range(warmups):
        call()
        if time.perf_counter() - start > TIME_BUDGET_S:
            break
    times: list[float] = []
    start = time.perf_counter()
    while len(times) < iters and (not times or time.perf_counter() - start < TIME_BUDGET_S):
        t0 = time.perf_counter()
        call()
        times.append((time.perf_counter() - t0) * 1000.0)
    return statistics.median(times)


def _load_fixture(name: str) -> tuple[list[float], list[float], list[int], list[int]]:
    rng = random.Random(1)

    if name == "chain-64":
        n = 64
        return [100.0] * n, [40.0] * n, list(range(n - 1)), list(range(1, n))
    if name == "chain-1k":
        n = 1_000
        return [80.0] * n, [30.0] * n, list(range(n - 1)), list(range(1, n))
    if name == "tree-1023":
        n = 1_023
        src = [i // 2 for i in range(1, n)]
        tgt = list(range(1, n))
        return [80.0] * n, [30.0] * n, src, tgt
    if name == "grid-32x32":
        side = 32
        n = side * side
        src, tgt = [], []
        for r in range(side):
            for c in range(side):
                u = r * side + c
                if c + 1 < side:
                    src.append(u)
                    tgt.append(u + 1)
                if r + 1 < side:
                    src.append(u)
                    tgt.append(u + side)
        return [60.0] * n, [30.0] * n, src, tgt
    if name == "layered-10k":
        n = 10_000
        src, tgt = [], []
        for i in range(n - 1):
            src.append(i)
            tgt.append(i + 1)
            if i + 3 < n:
                src.append(i)
                tgt.append(i + 3)
        return [100.0] * n, [40.0] * n, src, tgt
    if name == "bipartite-32x32":
        n = 64
        src = [i for i in range(32) for _ in range(32)]
        tgt = [32 + j for _ in range(32) for j in range(32)]
        return [40.0] * n, [20.0] * n, src, tgt
    if name == "fanout-1-100-1":
        n = 102
        src = [0] * 100 + list(range(1, 101))
        tgt = list(range(1, 101)) + [101] * 100
        return [80.0] * n, [30.0] * n, src, tgt
    if name == "dense-dag-500-5k":
        n, m = 500, 5_000
        edges_set: set[tuple[int, int]] = set()
        while len(edges_set) < m:
            s = rng.randint(0, n - 2)
            t = rng.randint(s + 1, n - 1)
            edges_set.add((s, t))
        return [60.0] * n, [30.0] * n, [s for s, _ in edges_set], [t for _, t in edges_set]
    if name == "cycle-100-800":
        n, m = 100, 800
        edges_set = set()
        while len(edges_set) < m:
            s = rng.randint(0, n - 1)
            t = rng.randint(0, n - 1)
            if s != t:
                edges_set.add((s, t))
        return [60.0] * n, [30.0] * n, [s for s, _ in edges_set], [t for _, t in edges_set]
    if name == "chain-100k":
        n = 100_000
        return [80.0] * n, [30.0] * n, list(range(n - 1)), list(range(1, n))

    # Large real-world models from layerd/benchmark/fixtures/large-models/
    json_path = LAYERD_LARGE_MODELS / f"{name}.json"
    if json_path.exists():
        data = json.loads(json_path.read_text())
        n = int(data["node_count"])
        edges = data["edges"]
        src = [int(e[0]) for e in edges]
        tgt = [int(e[1]) for e in edges]
        return [100.0] * n, [40.0] * n, src, tgt

    raise ValueError(f"unknown fixture: {name}")


def _worker(engine: str, fixture: str, warmups: int, iters: int) -> None:
    widths, heights, src, tgt = _load_fixture(fixture)
    n, m = len(widths), len(src)

    if engine in ("stratum_blood", "stratum_blood_reuse", "stratum_blood_default"):
        from stratum._native import _load_lib, _StratumOptionsC

        lib = _load_lib()
        c_dbl_p = ctypes.POINTER(ctypes.c_double)
        c_u32_p = ctypes.POINTER(ctypes.c_uint32)
        lib.stratum_bench_layout.argtypes = [
            c_dbl_p,
            ctypes.c_size_t,
            c_dbl_p,
            ctypes.c_size_t,
            c_u32_p,
            ctypes.c_size_t,
            c_u32_p,
            ctypes.c_size_t,
            ctypes.POINTER(_StratumOptionsC),
            ctypes.c_uint32,
            ctypes.c_uint32,
            ctypes.c_uint32,
        ]
        lib.stratum_bench_layout.restype = _StratumBenchResultC

        opts = _options(engine)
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
        c_w = (ctypes.c_double * n)(*widths)
        c_h = (ctypes.c_double * n)(*heights)
        c_src = (ctypes.c_uint32 * m)(*src)
        c_tgt = (ctypes.c_uint32 * m)(*tgt)

        res = lib.stratum_bench_layout(
            c_w,
            n,
            c_h,
            n,
            c_src,
            m,
            c_tgt,
            m,
            ctypes.byref(c_opts),
            warmups,
            iters,
            1 if engine == "stratum_blood_reuse" else 0,
        )
        ms = res.median_ns / 1_000_000.0
        algo_mib = res.algo_heap_bytes / (1024.0 * 1024.0)
        rss_mib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
        out = {
            "ms": round(ms, 3),
            "algo_mib": round(algo_mib, 3),
            "allocs": int(res.algo_heap_allocs),
            "rss_mib": round(rss_mib, 2),
        }
    elif engine == "stratum_py_buffers":
        from array import array

        from stratum import layout_buffers

        opts = _options(engine)
        w_buf = array("d", widths)
        h_buf = array("d", heights)
        s_buf = array("I", src)
        t_buf = array("I", tgt)
        ms = _timed(lambda: layout_buffers(w_buf, h_buf, s_buf, t_buf, opts), warmups, iters)
        rss_mib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
        out = {
            "ms": round(ms, 3),
            "rss_mib": round(rss_mib, 2),
        }
    elif engine == "stratum_py":
        from stratum._native import run_layout_flat

        opts = _options(engine)
        ms = _timed(lambda: run_layout_flat(widths, heights, src, tgt, opts), warmups, iters)
        rss_mib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
        out = {
            "ms": round(ms, 3),
            "rss_mib": round(rss_mib, 2),
        }
    elif engine == "py_layerd":
        from py_layerd._core import (  # type: ignore[import-not-found]
            EdgeSpec,
            NodeSpec,
            layout_flat_py,
        )

        ns = [NodeSpec(i + 1, widths[i], heights[i]) for i in range(n)]
        es = [EdgeSpec(i + 1, src[i] + 1, tgt[i] + 1) for i in range(m)]
        ms = _timed(lambda: layout_flat_py(ns, es), warmups, iters)
        rss_mib = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024.0
        out = {
            "ms": round(ms, 3),
            "rss_mib": round(rss_mib, 2),
        }
    else:
        raise ValueError(f"unknown engine: {engine}")

    print(json.dumps(out))


def _run_sub(
    python_exe: str, engine: str, fixture: str, warmups: int, iters: int
) -> dict[str, Any] | None:
    proc = subprocess.run(
        [
            python_exe,
            str(Path(__file__).resolve()),
            "--worker",
            engine,
            fixture,
            str(warmups),
            str(iters),
        ],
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


def _run_rounds(
    engines: list[tuple[str, str]], fixture: str, warmups: int, iters: int, rounds: int
) -> dict[str, Any]:
    """Each engine's middle result over all rounds. `engines` is (name, python executable)."""
    runs: dict[str, list[dict[str, Any]]] = {name: [] for name, _ in engines}
    for r in range(rounds):
        turn = r % len(engines)
        for name, exe in engines[turn:] + engines[:turn]:
            out = _run_sub(exe, name, fixture, warmups, iters)
            if out is not None:
                runs[name].append(out)
    merged: dict[str, Any] = {}
    for name, outs in runs.items():
        if not outs:
            merged[name] = None
            continue
        merged[name] = {k: round(statistics.median(o[k] for o in outs), 3) for k in outs[0]}
        if "allocs" in merged[name]:
            merged[name]["allocs"] = int(merged[name]["allocs"])
        ms = [o["ms"] for o in outs]
        merged[name]["ms_range"] = [min(ms), max(ms)]
    return merged


GROUPS: list[tuple[str, str, list[str]]] = [
    (
        "synthetic-regular",
        "Synthetic Regular",
        ["chain-64", "chain-1k", "tree-1023", "grid-32x32", "layered-10k"],
    ),
    (
        "synthetic-stress",
        "Synthetic Wide & Stress",
        ["bipartite-32x32", "fanout-1-100-1", "dense-dag-500-5k", "cycle-100-800"],
    ),
    (
        "large-models",
        "Large Models (layerd corpus)",
        ["gpt2-10", "large-dataflow", "transformer-x64"],
    ),
    (
        "scale-ladder",
        "Scale Ladder (100k)",
        ["chain-100k"],
    ),
]


def _cpu_name() -> str:
    try:
        info = Path("/proc/cpuinfo").read_text()
    except OSError:
        return platform.processor() or "unknown CPU"
    return next((x.split(":", 1)[1].strip() for x in info.splitlines() if "model name" in x), "unknown CPU")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--worker", nargs=4, metavar=("ENGINE", "FIXTURE", "WARMUPS", "ITERS"))
    parser.add_argument("--warmups", type=int, default=3)
    parser.add_argument("--iters", type=int, default=15)
    parser.add_argument("--rounds", type=int, default=5)
    parser.add_argument(
        "--py-layerd-python",
        default=str(Path(__file__).resolve().parents[2] / "py-layerd" / ".venv" / "bin" / "python"),
    )
    args = parser.parse_args()

    if args.worker:
        _worker(args.worker[0], args.worker[1], int(args.worker[2]), int(args.worker[3]))
        return

    has_py_layerd = Path(args.py_layerd_python).exists()
    bench_dir = Path(__file__).resolve().parent
    results_dir = bench_dir / "results"
    charts_dir = bench_dir / "charts"
    results_dir.mkdir(parents=True, exist_ok=True)
    charts_dir.mkdir(parents=True, exist_ok=True)

    all_groups: list[dict[str, Any]] = []
    md: list[str] = [
        "# Stratum Benchmarks",
        "",
        f"- **Methodology**: median of `{args.rounds}` rounds, each `warmups={args.warmups}` and up to `iters={args.iters}` in its own process; engines take turns. Runs timed from Python stop after `{TIME_BUDGET_S:.0f}` s.",
        f"- **Platform**: `{platform.system()} {platform.machine()}`, {_cpu_name()}, Python `{platform.python_version()}`",
        "- **Without Python in between**: [native/results.json](native/results.json) races the Stratum core against `layerd` (Rust), `elkjs` and `dagre` directly.",
        f"- **Same methods everywhere**: {SAME_METHODS}. These are py-layerd's defaults. "
        "The fast settings column is Stratum's own default (longest path, simple placement), "
        "which does less work and is not used for any speedup.",
        "- **Stratum build**: Blood `0.0.23` (`--opt 3`, `cdylib`)",
        f"- **py-layerd comparator**: `{'available (Rust --release)' if has_py_layerd else 'not built'}`",
        "",
    ]

    for slug, title, fixtures in GROUPS:
        group_rows: list[dict[str, Any]] = []
        md.append(f"## {title}")
        md.append("")
        md.append(
            "| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) "
            "| Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |"
        )
        md.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|")

        for fx in fixtures:
            w, _, s, _ = _load_fixture(fx)
            n, m = len(w), len(s)
            names = [
                "stratum_blood",
                "stratum_blood_reuse",
                "stratum_blood_default",
                "stratum_py_buffers",
                "stratum_py",
            ]
            runners = [(name, sys.executable) for name in names]
            if has_py_layerd:
                runners.append(("py_layerd", args.py_layerd_python))
            engines = _run_rounds(runners, fx, args.warmups, args.iters, args.rounds)
            print(f"{fx}: {json.dumps(engines)}", file=sys.stderr, flush=True)

            sb = engines["stratum_blood"]
            sr = engines["stratum_blood_reuse"]
            sd = engines["stratum_blood_default"]
            sb_py = engines["stratum_py_buffers"]
            sp = engines["stratum_py"]
            pl = engines.get("py_layerd")

            sb_s = f"{sb['ms']:.2f} ms / {sb['algo_mib']:.2f} MiB" if sb else "n/a"
            sr_s = f"{sr['ms']:.2f} ms / {sr['allocs']} allocs" if sr else "n/a"
            sd_s = f"{sd['ms']:.2f} ms" if sd else "n/a"
            sbp_s = f"{sb_py['ms']:.2f} ms / {sb_py['rss_mib']:.1f} MiB" if sb_py else "n/a"
            sp_s = f"{sp['ms']:.2f} ms / {sp['rss_mib']:.1f} MiB" if sp else "n/a"
            pl_s = f"{pl['ms']:.2f} ms / {pl['rss_mib']:.1f} MiB" if pl else "n/a"
            if sb and pl and sb["ms"] > 0:
                speedup = f"**{pl['ms'] / sb['ms']:.1f}x**"
            else:
                speedup = "n/a"

            md.append(
                f"| `{fx}` | {n:,} / {m:,} | {sb_s} | {sr_s} | {sd_s} | {sbp_s} | {sp_s} | {pl_s} | {speedup} |"
            )
            group_rows.append({"name": fx, "nodes": n, "edges": m, "engines": engines})

        md.append("")
        group = {"slug": slug, "title": title, "rows": group_rows}
        render_group(group, charts_dir)
        md += chart_markdown(group)
        all_groups.append(group)

    (results_dir / "results.json").write_text(json.dumps(all_groups, indent=2))
    (bench_dir / "README.md").write_text("\n".join(md) + "\n")
    print("\n".join(md))


if __name__ == "__main__":
    main()
