"""Tests for zero-dependency ONNX and PyTorch FX compute-graph adapters."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from stratum import from_onnx, from_pytorch_fx, to_svg


@dataclass
class _FakeValueInfo:
    name: str


@dataclass
class _FakeOnnxNode:
    op_type: str
    name: str
    input: list[str]
    output: list[str]


@dataclass
class _FakeOnnxGraph:
    input: list[_FakeValueInfo]
    output: list[_FakeValueInfo]
    initializer: list[_FakeValueInfo]
    node: list[_FakeOnnxNode]


@dataclass
class _FakeOnnxModel:
    graph: _FakeOnnxGraph


@dataclass
class _FakeFxNode:
    name: str
    op: str
    target: Any
    all_input_nodes: list[_FakeFxNode] = field(default_factory=list)


@dataclass
class _FakeFxGraph:
    nodes: list[_FakeFxNode]


@dataclass
class _FakeFxModule:
    graph: _FakeFxGraph


def test_from_onnx_lays_out_residual_transformer_block() -> None:
    model = _FakeOnnxModel(
        graph=_FakeOnnxGraph(
            input=[_FakeValueInfo("x"), _FakeValueInfo("w_qkv")],
            initializer=[_FakeValueInfo("w_qkv")],
            output=[_FakeValueInfo("out")],
            node=[
                _FakeOnnxNode("LayerNormalization", "ln1", ["x"], ["h1"]),
                _FakeOnnxNode("MatMul", "qkv", ["h1", "w_qkv"], ["h2"]),
                _FakeOnnxNode("Add", "res1", ["x", "h2"], ["out"]),
            ],
        )
    )

    res = from_onnx(model, direction="DOWN")
    by_id = {n["id"]: n for n in res["nodes"]}

    # Initializer w_qkv excluded by default
    assert "init:w_qkv" not in by_id
    assert "input:x" in by_id
    assert "output:out" in by_id
    assert by_id["input:x"]["y"] < by_id["ln1"]["y"] < by_id["qkv"]["y"] < by_id["res1"]["y"]
    assert by_id["res1"]["y"] < by_id["output:out"]["y"]
    assert any(e["tensor"] == "h2" for e in res["edges"])

    # Renders cleanly to SVG
    svg = to_svg(res)
    assert "<svg" in svg and "LayerNormalization" in svg


def test_from_pytorch_fx_lays_out_graph_module() -> None:
    x = _FakeFxNode("x", "placeholder", "x")
    w = _FakeFxNode("weight", "get_attr", "linear.weight")
    lin = _FakeFxNode("linear", "call_module", "linear", [x, w])
    act = _FakeFxNode("silu", "call_function", "silu", [lin])
    out = _FakeFxNode("output", "output", "output", [act])
    gm = _FakeFxModule(graph=_FakeFxGraph(nodes=[x, w, lin, act, out]))

    res = from_pytorch_fx(gm, direction="RIGHT")
    by_id = {n["id"]: n for n in res["nodes"]}

    assert "weight" not in by_id  # get_attr skipped by default
    assert by_id["x"]["x"] < by_id["linear"]["x"] < by_id["silu"]["x"] < by_id["output"]["x"]
    assert len(res["edges"]) == 3
