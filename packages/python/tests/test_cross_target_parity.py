"""Cross-target parity test: Native x86_64 C-ABI (Python) vs Blood WASM (Node.js) (#55)."""

from __future__ import annotations

import json
import random
import shutil
import subprocess
from pathlib import Path

import pytest
import stratum
from test_compound_routes import random_nested_graph

REPO_ROOT = Path(__file__).resolve().parents[3]
WASM_PATH = REPO_ROOT / "packages" / "js" / "wasm" / "stratum.wasm"
JS_ENTRY = REPO_ROOT / "packages" / "js" / "src" / "index.mjs"


@pytest.mark.skipif(
    shutil.which("node") is None or not WASM_PATH.exists(),
    reason="node or compiled packages/js/wasm/stratum.wasm not available",
)
def test_native_c_abi_and_wasm_produce_identical_coordinates() -> None:
    nodes = [
        {"id": "a", "width": 100.0, "height": 40.0, "layer_constraint": "FIRST"},
        {"id": "b", "width": 120.0, "height": 50.0},
        {"id": "c", "width": 90.0, "height": 40.0},
        {"id": "d", "width": 110.0, "height": 44.0},
        {"id": "e", "width": 100.0, "height": 40.0, "layer_constraint": "LAST"},
    ]
    edges = [
        {"id": "e0", "source": "a", "target": "b"},
        {"id": "e1", "source": "a", "target": "c"},
        {"id": "e2", "source": "b", "target": "d"},
        {"id": "e3", "source": "c", "target": "d"},
        {"id": "e4", "source": "a", "target": "e"},
        {"id": "e5", "source": "b", "target": "b"},  # self-loop
    ]

    py_res = stratum.layout(
        nodes,
        edges,
        direction="RIGHT",
        layering="network_simplex",
        node_placement="brandes_koepf",
        edge_routing="orthogonal",
    )

    js_script = f"""
    import {{ initStratum, layout }} from {json.dumps(str(JS_ENTRY))};
    await initStratum();
    const res = layout(
      {json.dumps(nodes)},
      {json.dumps(edges)},
      {{
        direction: "RIGHT",
        layering: "network_simplex",
        nodePlacement: "brandes_koepf",
        edgeRouting: "orthogonal",
      }}
    );
    console.log(JSON.stringify(res));
    """
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_script],
        capture_output=True,
        text=True,
        check=True,
    )
    wasm_res = json.loads(proc.stdout)

    assert py_res["width"] == pytest.approx(wasm_res["width"], abs=1e-9)
    assert py_res["height"] == pytest.approx(wasm_res["height"], abs=1e-9)
    for pn, wn in zip(py_res["nodes"], wasm_res["nodes"], strict=True):
        assert pn["id"] == wn["id"]
        assert pn["x"] == pytest.approx(wn["x"], abs=1e-9)
        assert pn["y"] == pytest.approx(wn["y"], abs=1e-9)
    for pe, we in zip(py_res["edges"], wasm_res["edges"], strict=True):
        assert len(pe["bends"]) == len(we["bends"])
        for pb, wb in zip(pe["bends"], we["bends"], strict=True):
            assert pb[0] == pytest.approx(wb[0], abs=1e-9)
            assert pb[1] == pytest.approx(wb[1], abs=1e-9)


@pytest.mark.skipif(
    shutil.which("node") is None or not WASM_PATH.exists(),
    reason="node or compiled packages/js/wasm/stratum.wasm not available",
)
def test_native_and_wasm_place_edge_labels_identically() -> None:
    rng = random.Random(4)
    cases = []
    for case in range(48):
        n = rng.randint(2, 12)
        nodes = [
            {"id": f"n{i}", "width": rng.uniform(20.0, 120.0), "height": rng.uniform(20.0, 60.0)}
            for i in range(n)
        ]
        edges = []
        for j in range(rng.randint(1, 2 * n)):
            edge: dict[str, object] = {
                "id": f"e{j}",
                "source": f"n{rng.randrange(n)}",
                "target": f"n{rng.randrange(n)}",
            }
            if rng.random() < 0.5:
                edge["label"] = rng.choice(
                    [
                        "x" * rng.randint(0, 30),
                        "two\nlines " + "y" * rng.randint(0, 20),
                        rng.uniform(-1e9, 1e9),
                        10.0 ** rng.randint(-9, 24),
                        rng.randint(-1000, 1000),
                        True,
                    ]
                )
            elif rng.random() < 0.7:
                edge["labelWidth"] = rng.uniform(5.0, 160.0)
                edge["labelHeight"] = rng.uniform(5.0, 60.0)
            edges.append(edge)
        direction = ["RIGHT", "LEFT", "DOWN", "UP"][case % 4]
        routing = ["orthogonal", "polyline", "splines"][case % 3]
        cases.append((nodes, edges, direction, routing))

    js_script = f"""
    import {{ initStratum, layout }} from {json.dumps(str(JS_ENTRY))};
    await initStratum();
    const cases = {json.dumps(cases)};
    console.log(JSON.stringify(cases.map(
      ([nodes, edges, direction, edgeRouting]) => layout(nodes, edges, {{ direction, edgeRouting }})
    )));
    """
    proc = subprocess.run(
        ["node", "--input-type=module"],
        input=js_script,
        capture_output=True,
        text=True,
        check=True,
    )
    for (nodes, edges, direction, routing), wasm_res in zip(
        cases, json.loads(proc.stdout), strict=True
    ):
        py_res = stratum.layout(nodes, edges, direction=direction, edge_routing=routing)
        assert (py_res["width"], py_res["height"]) == pytest.approx(
            (wasm_res["width"], wasm_res["height"]), abs=1e-9
        )
        for pn, wn in zip(py_res["nodes"], wasm_res["nodes"], strict=True):
            assert (pn["x"], pn["y"]) == pytest.approx((wn["x"], wn["y"]), abs=1e-9)
        for pe, we in zip(py_res["edges"], wasm_res["edges"], strict=True):
            assert pe.get("label_position") == pytest.approx(we.get("labelPosition"), abs=1e-9)


@pytest.mark.skipif(
    shutil.which("node") is None or not WASM_PATH.exists(),
    reason="node or compiled packages/js/wasm/stratum.wasm not available",
)
def test_python_and_wasm_route_nested_graphs_the_same_way() -> None:
    rng = random.Random(7)
    cases = []
    for i in range(80):
        nodes, edges = random_nested_graph(rng, 2 + i % 3)
        if i % 2:
            for edge in edges:
                if rng.random() < 0.6:
                    edge["label"] = "x" * rng.randint(0, 20)
        if i % 8 >= 4:
            sides = ["NORTH", "SOUTH", "EAST", "WEST"]
            for node in nodes:
                node["ports"] = [{"id": side, "side": side} for side in sides]
            for edge in edges:
                edge["sourceHandle"] = rng.choice([*sides, "none"])
                edge["targetHandle"] = rng.choice([*sides, "none"])
        options = {
            "direction": ["RIGHT", "LEFT", "DOWN", "UP"][i % 4],
            "nodePlacement": rng.choice(["simple", "brandes_koepf"]),
            "edgeRouting": rng.choice(["orthogonal", "orthogonal", "splines", "polyline"]),
            "spacingNodeNode": rng.choice([0, 7.3, 20]),
            "padding": rng.choice([0, 12]),
            "groupPadding": rng.choice([0, 24]),
            "parentKey": "parent_id",
        }
        cases.append({"nodes": nodes, "edges": edges, "options": options})
    js_script = f"""
    import {{ readFileSync }} from "node:fs";
    import {{ initStratum, layoutCompound }} from {json.dumps(str(JS_ENTRY))};
    await initStratum();
    const cases = JSON.parse(readFileSync(0, "utf8"));
    const out = cases.map((c) => layoutCompound(c.nodes, c.edges, c.options));
    process.stdout.write(JSON.stringify(out));
    """
    proc = subprocess.run(
        ["node", "--input-type=module", "-e", js_script],
        input=json.dumps(cases),
        capture_output=True,
        text=True,
        check=True,
    )
    for case, wasm in zip(cases, json.loads(proc.stdout), strict=True):
        options = case["options"]
        native = stratum.layout_compound(
            case["nodes"],
            case["edges"],
            direction=options["direction"],
            node_placement=options["nodePlacement"],
            edge_routing=options["edgeRouting"],
            spacing_node_node=options["spacingNodeNode"],
            padding=options["padding"],
            group_padding=options["groupPadding"],
        )
        assert (native["width"], native["height"]) == pytest.approx(
            (wasm["width"], wasm["height"]), abs=1e-9
        )
        for pn, wn in zip(native["nodes"], wasm["nodes"], strict=True):
            for key in ("x", "y", "width", "height"):
                assert pn[key] == pytest.approx(wn[key], abs=1e-9)
            for pp, wp in zip(pn.get("ports", []), wn.get("ports", []), strict=True):
                assert (pp["x"], pp["y"]) == pytest.approx((wp["x"], wp["y"]), abs=1e-9)
        for pe, we in zip(native["edges"], wasm["edges"], strict=True):
            native_points = [pe.get("source_point"), *pe["bends"], pe.get("target_point")]
            wasm_points = [we.get("sourcePoint"), *we["bends"], we.get("targetPoint")]
            assert len(native_points) == len(wasm_points)
            for pp, wp in zip(native_points, wasm_points, strict=True):
                assert (pp is None) == (wp is None)
                if pp is not None:
                    assert pp == pytest.approx(wp, abs=1e-9)
            label, wasm_label = pe.get("label_position"), we.get("labelPosition")
            assert (label is None) == (wasm_label is None)
            if label is not None:
                assert label == pytest.approx(wasm_label, abs=1e-9)
