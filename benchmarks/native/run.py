#!/usr/bin/env python3
"""Stratum against layerd (Rust), elkjs and dagre, each called from its own language.

Every engine gets the same graphs and the same methods, and runs in its own process.
Writes results.json here. `just bench-native` builds the runners first.
"""

from __future__ import annotations

import argparse
import json
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE.parent))

from suite import _cpu_name, _load_fixture  # noqa: E402

FIXTURES = [
    "chain-1k",
    "grid-32x32",
    "bipartite-32x32",
    "gpt2-10",
    "layered-10k",
    "large-dataflow",
    "transformer-x64",
]
JS = ["node", str(HERE / "js/run.mjs")]
ENGINES: dict[str, list[str]] = {
    "stratum": [str(ROOT / "build/native/stratum_race")],
    "stratum-wasm": [*JS, "stratum-wasm"],
    "layerd": [str(ROOT / "build/layerd-target/release/layerd-native-bench")],
    "stratum-elk": [*JS, "stratum-elk"],
    "elkjs": [*JS, "elkjs"],
    "stratum-dagre": [*JS, "stratum-dagre"],
    "dagre": [*JS, "dagre"],
}
TIMEOUT_S = 60
WARMUPS, ITERS = 3, 15


def _run(engine: str, args: list[str]) -> dict[str, Any]:
    with tempfile.TemporaryFile("w+") as out, tempfile.TemporaryFile("w+") as err:
        cmd = ["timeout", "-s", "KILL", str(TIMEOUT_S), *ENGINES[engine], *args]
        proc = subprocess.Popen(cmd, stdout=out, stderr=err)
        code = proc.wait()
        out.seek(0)
        err.seek(0)
        errors = err.read()
        if code == 0:
            result: dict[str, Any] = json.loads(out.read())
            times = result.pop("times_ns")
            return {
                "status": "ok",
                "ms": statistics.median(times) / 1e6,
                **result,
            }
    if code in (137, -9):
        return {"status": "timeout"}
    if "Maximum call stack" in errors:
        return {"status": "stack overflow"}
    raise RuntimeError(f"{engine} failed: {errors[-500:]}")


def _race(name: str, rounds: int) -> dict[str, Any]:
    widths, heights, src, tgt = _load_fixture(name)
    sizes, edges = zip(widths, heights, strict=True), zip(src, tgt, strict=True)
    rows = [(len(widths), len(src)), *sizes, *edges]
    graph = ROOT / "build/native" / f"{name}.txt"
    graph.write_text("\n".join(f"{a} {b}" for a, b in rows) + "\n")

    # The caller of Stratum owns the bend buffer, so find the size this graph needs first.
    roomy = len(src) * 64 + 4_000_000
    bends = _run("stratum", [str(graph), "0", "1", str(roomy)])["bends"]
    if bends >= roomy:
        raise RuntimeError(f"{name}: bend buffer too small")

    runs: dict[str, list[dict[str, Any]]] = {e: [] for e in ENGINES}
    order = list(ENGINES)
    for r in range(rounds):
        turn = r % len(order)
        for engine in order[turn:] + order[:turn]:
            if runs[engine] and runs[engine][-1]["status"] != "ok":
                continue  # one timeout or crash is enough
            args = [str(graph), str(WARMUPS), str(ITERS)]
            if engine == "stratum":
                args.append(str(bends + 1))
            runs[engine].append(_run(engine, args))

    row: dict[str, Any] = {"nodes": len(widths), "edges": len(src), "engines": {}}
    for engine, results in runs.items():
        failed = [r["status"] for r in results if r["status"] != "ok"]
        if failed:
            row["engines"][engine] = {"status": failed[0]}
            continue
        ms = [r["ms"] for r in results]
        row["engines"][engine] = {
            "status": "ok",
            "ms": round(statistics.median(ms), 3),
            "ms_range": [round(min(ms), 3), round(max(ms), 3)],
        }
    return row


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixtures", default=",".join(FIXTURES))
    parser.add_argument("--rounds", type=int, default=3)
    parser.add_argument("--out", type=Path, default=HERE / "results.json")
    args = parser.parse_args()
    lock = json.loads((HERE / "js/package-lock.json").read_text())["packages"]
    report: dict[str, Any] = {
        "cpu": _cpu_name(),
        "rounds": args.rounds,
        "warmups": WARMUPS,
        "iters": ITERS,
        "timeout_s": TIMEOUT_S,
        "methods": "network simplex layering, Brandes-Koepf placement",
        "versions": {
            "layerd": subprocess.check_output(
                ["git", "-C", str(ROOT.parent / "layerd"), "rev-parse", "--short", "HEAD"],
                text=True,
            ).strip(),
            "elkjs": lock["node_modules/elkjs"]["version"],
            "dagre": lock["node_modules/@dagrejs/dagre"]["version"],
            "node": subprocess.check_output(["node", "--version"], text=True).strip(),
        },
        "fixtures": {},
    }
    for name in args.fixtures.split(","):
        report["fixtures"][name] = row = _race(name, args.rounds)
        print(name, json.dumps(row["engines"]), flush=True)
    args.out.write_text(json.dumps(report, indent=2) + "\n")


if __name__ == "__main__":
    main()
