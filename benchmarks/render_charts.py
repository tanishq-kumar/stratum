"""Draws the benchmark charts as standalone SVGs in Stratum's blood theme. No dependencies.

Every chart comes in two files, NAME.svg for light pages and NAME-dark.svg for dark ones, both
with a transparent background. `chart_markdown` links them so GitHub picks the right one.
"""

from __future__ import annotations

import json
import math
from html import escape
from pathlib import Path
from typing import Any

RED = "#dc1f3a"
# Name of the variant: (file suffix, main text, second voice)
THEMES = {"light": ("", "#34040e", RED), "dark": ("-dark", "#f6eee2", "#ff687a")}
FONT = 'font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"'

LABELS = {
    "stratum_blood": "stratum",
    "stratum_blood_reuse": "reused workspace",
    "stratum_blood_default": "fast settings",
    "stratum_py_buffers": "python zero-copy",
    "stratum_py": "python",
    "py_layerd": "py-layerd",
}

WIDTH = 800
BAR_X = 158
CHART_W = 440
BAR_H = 16
BAR_STEP = 21
TOP = 58
GROUP_HEAD = 24
GROUP_GAP = 22

BAYER = (
    (0, 32, 8, 40, 2, 34, 10, 42),
    (48, 16, 56, 24, 50, 18, 58, 26),
    (12, 44, 4, 36, 14, 46, 6, 38),
    (60, 28, 52, 20, 62, 30, 54, 22),
    (3, 35, 11, 43, 1, 33, 9, 41),
    (51, 19, 59, 27, 49, 17, 57, 25),
    (15, 47, 7, 39, 13, 45, 5, 37),
    (63, 31, 55, 23, 61, 29, 53, 21),
)
INKS = ("#34040e", "#7a0a1c", RED, "#ff687a", "#f6eee2")
STOPS = (0.17, 0.34, 0.60, 0.88, 1.08)
# Light on a round vein of blood, top row to bottom row.
SHEEN = (
    *(0.50, 0.66, 0.92, 0.98, 0.78, 0.66, 0.61, 0.60),
    *(0.58, 0.55, 0.51, 0.47, 0.42, 0.37, 0.31, 0.25),
)


def _pattern(name: str, pixels: dict[str, list[tuple[int, int]]]) -> str:
    paths = "".join(
        f'<path fill="{ink}" d="{"".join(f"M{x} {y}h1v1h-1z" for x, y in at)}"/>'
        for ink, at in pixels.items()
    )
    return (
        f'<pattern id="{name}" width="8" height="{BAR_H}" patternUnits="userSpaceOnUse" '
        f'shape-rendering="crispEdges">{paths}</pattern>'
    )


def _blood(name: str, lift: float) -> str:
    """A shaded vein, mixed from five inks by an ordered dither."""
    pixels: dict[str, list[tuple[int, int]]] = {}
    for y, sheen in enumerate(SHEEN):
        tone = min(sheen + lift, STOPS[-1])
        k = max(i for i in range(len(STOPS) - 1) if i == 0 or tone >= STOPS[i])
        part = (tone - STOPS[k]) / (STOPS[k + 1] - STOPS[k])
        for x in range(8):
            ink = INKS[k + 1] if part > (BAYER[y % 8][x] + 0.5) / 64 else INKS[k]
            pixels.setdefault(ink, []).append((x, y))
    return _pattern(name, pixels)


def _screen(name: str, density: float) -> str:
    """Flat red at the given density, nothing behind it."""
    dots = [
        (x, y) for y in range(BAR_H) for x in range(8) if (BAYER[y % 8][x] + 0.5) / 64 < density
    ]
    return _pattern(name, {RED: dots})


# The less native the path into Stratum, the thinner the blood. The other engine is an empty vein.
DEFS = "".join(
    (
        _blood("stratum_blood", 0.0),
        _blood("stratum_blood_reuse", 0.13),
        _screen("stratum_blood_default", 0.78),
        _screen("stratum_py_buffers", 0.5),
        _screen("stratum_py", 0.16),
    )
)


def _value(entry: dict[str, Any] | None, key: str) -> float:
    return float(entry[key]) if entry and entry.get(key) is not None else 0.0


def _tick_label(val: float, unit: str) -> str:
    return f"{val / 1000:,g} s" if unit == "ms" and val >= 1000 else f"{val:,g} {unit}"


def _axis(vals: list[float], unit: str) -> tuple[float, float, bool, list[float]]:
    """Low end, high end, whether it is a log axis, and tick values. Times are log, sizes linear."""
    if unit == "ms":
        lo = math.floor(math.log10(min(vals)))
        # A bar that ends on the axis would have no length.
        if math.log10(min(vals)) - lo < 0.15:
            lo -= 1
        hi = max(math.ceil(math.log10(max(vals))), lo + 1)
        return lo, hi, True, [float(f"1e{e}") for e in range(lo, hi + 1)]
    mag = 10.0 ** math.floor(math.log10(max(vals) / 4))
    step = next(m * mag for m in (1, 2, 5, 10) if max(vals) / (m * mag) <= 5)
    return 0.0, max(vals), False, [i * step for i in range(int(max(vals) / step) + 1)]


def render_bar_chart(
    title: str,
    note: str,
    unit: str,
    rows: list[dict[str, Any]],
    metric_key: str,
    engines: list[str],
    out_path: Path,
) -> None:
    """Write one horizontal bar chart to `out_path`, and its dark twin beside it.

    The number on the right of a group is py-layerd divided by the first engine.
    """
    vals = [
        v for row in rows for e in engines if (v := _value(row["engines"].get(e), metric_key)) > 0
    ]
    lo, hi, log, ticks = _axis(vals or [1.0], unit)

    def x_of(val: float) -> float:
        return CHART_W * ((math.log10(val) if log else val) - lo) / (hi - lo)

    bars_h = len(engines) * BAR_STEP - (BAR_STEP - BAR_H)
    group_h = GROUP_HEAD + bars_h + GROUP_GAP
    height = TOP + len(rows) * group_h + 22

    for suffix, ink, soft in THEMES.values():

        def text(x: float, y: float, body: str, fill: str, size: int = 12, extra: str = "") -> str:
            return f'<text x="{x:.1f}" y="{y:.1f}" fill="{fill}" font-size="{size}" {extra}>{body}</text>'

        out = [
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{WIDTH}" height="{height}" '
            f'viewBox="0 0 {WIDTH} {height}" role="img" {FONT} font-weight="600">',
            f"<title>{escape(title)}: {escape(note)}</title>",
            f"<defs>{DEFS}</defs>",
            text(8, 24, escape(title), ink, 17, 'font-weight="800"'),
            text(8, 43, escape(note), soft, 12),
        ]
        for g, row in enumerate(rows):
            top = TOP + g * group_h + GROUP_HEAD
            size = f'<tspan dx="9" fill="{soft}" font-weight="500">{row["nodes"]:,} nodes</tspan>'
            out.append(text(8, top - 9, escape(row["name"]) + size, ink, 14))
            y0, y1 = top - 4, top + bars_h + 4
            for i, tick in enumerate(ticks):
                x = BAR_X + x_of(tick)
                # Grid marks sit only in the gaps between bars, so they never cross a number.
                dash = "" if i == 0 else f' stroke-dasharray="3 {BAR_STEP - 3}" opacity="0.6"'
                out.append(f'<path d="M{x:.1f} {y0}V{y1}" stroke="{RED}"{dash}/>')
            for i, eng in enumerate(engines):
                val = _value(row["engines"].get(eng), metric_key)
                y = top + i * BAR_STEP
                main = ink if i == 0 else soft
                out.append(
                    text(BAR_X - 10, y + 12, LABELS.get(eng, eng), main, 12, 'text-anchor="end"')
                )
                if val <= 0:
                    out.append(text(BAR_X + 8, y + 12, "not measured", soft))
                    continue
                w = max(x_of(val), 4.0)
                fill = f"url(#{eng})" if eng in LABELS and eng != "py_layerd" else "none"
                inset = 0 if eng in ("stratum_blood", "stratum_blood_reuse") else 0.75
                line = f' stroke="{RED}" stroke-width="1.5"' if inset else ""
                out.append(
                    f'<g transform="translate({BAR_X + 1} {y})"><rect x="{inset}" y="{inset}" '
                    f'width="{max(w - 2 * inset, 1):.1f}" height="{BAR_H - 2 * inset}" '
                    f'rx="{min(BAR_H / 2 - inset, w / 2):.2f}" fill="{fill}"{line}/></g>'
                )
                shown = f"{val:,.2f}" if val < 100 else f"{val:,.0f}"
                out.append(text(BAR_X + w + 9, y + 12, f"{shown} {unit}", main))
            first, other = (
                _value(row["engines"].get(e), metric_key) for e in (engines[0], "py_layerd")
            )
            if first > 0 and other > 0:
                big = 'text-anchor="end" font-weight="900"'
                out.append(
                    text(WIDTH - 8, top + bars_h / 2 + 9, f"{other / first:,.1f}×", RED, 24, big)
                )
        for tick in ticks:
            out.append(
                text(
                    BAR_X + x_of(tick),
                    height - 14,
                    _tick_label(tick, unit),
                    soft,
                    11,
                    'text-anchor="middle"',
                )
            )
        out.append("</svg>")
        path = out_path.with_name(f"{out_path.stem}{suffix}.svg")
        path.write_text("\n".join(out) + "\n", encoding="utf-8")


def render_group(group: dict[str, Any], charts_dir: Path) -> None:
    """Draw the time and memory charts of one fixture group."""
    rows = group["rows"]
    engines = [e for e in LABELS if any(row["engines"].get(e) for row in rows)]
    versus = " × is against py-layerd." if "py_layerd" in engines else ""
    render_bar_chart(
        group["title"],
        f"layout time. log scale, shorter is better.{versus}",
        "ms",
        rows,
        "ms",
        engines,
        charts_dir / f"{group['slug']}-time.svg",
    )
    render_bar_chart(
        group["title"],
        f"peak memory of the whole Python process. shorter is better.{versus}",
        "MiB",
        rows,
        "rss_mib",
        [e for e in engines if not e.startswith("stratum_blood")],
        charts_dir / f"{group['slug']}-rss.svg",
    )


def chart_markdown(group: dict[str, Any]) -> list[str]:
    """Markdown lines that show both charts of a group, dark or light to match the reader's page."""
    lines = []
    for kind, what in (("time", "layout time"), ("rss", "peak memory")):
        path = f"charts/{group['slug']}-{kind}"
        lines += [
            f'<picture><source media="(prefers-color-scheme: dark)" srcset="{path}-dark.svg">'
            f'<img src="{path}.svg" width="{WIDTH}" alt="{escape(group["title"])}: {what}"></picture>',
            "",
        ]
    return lines


if __name__ == "__main__":
    bench_dir = Path(__file__).resolve().parent
    results = json.loads((bench_dir / "results" / "results.json").read_text(encoding="utf-8"))
    (bench_dir / "charts").mkdir(parents=True, exist_ok=True)
    for grp in results:
        render_group(grp, bench_dir / "charts")
    print(f"drew {len(results) * 2} charts, each for light and dark pages")
