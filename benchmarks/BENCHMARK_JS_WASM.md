# Stratum Native CLI & JS/WASM Benchmarks

Head-to-head benchmark comparing **Stratum Blood Native CLI**, **Stratum Blood WASM (`--opt z` & `--opt 3`)** in Node.js and Bun, **`dagre@0.8.5`**, **`elkjs@0.12.2`**, and native Blood / `py-layerd` reference numbers.

- **Platform**: `Linux x86_64`, Intel Core i5-11300H @ 3.10GHz
- **Runtimes**: Node.js `v26.15.1`, Bun `1.4.4`
- **`dagre` version**: this report uses the original `dagre@0.8.5` package. The maintained `@dagrejs/dagre@3.1.5` finishes more of these graphs; the main [README](../README.md) compares against that one.
- **Same methods**: Every engine uses the same methods: network simplex layering and Brandes–Köpf placement. They are the defaults of `elkjs` and `dagre`. Stratum's own defaults, also in its drop-in entrypoints, are longest path and simple placement: faster, but less work, so no speedup below uses them.
- **Methodology**: `warmups=3`, `iters=5`, median wall-time in `ms`, then the median of 3 runs of the script (`15s` cap for JS comparators; graph construction excluded from timed region).
- **Reproduce**: `just bench-wasm`

## Bundle Size (Raw & Gzip-9)

| Artifact | Raw bytes | Raw KiB | Gzip-9 bytes | Gzip-9 KiB |
|---|---:|---:|---:|---:|
| `stratum.wasm` (`--opt z --lto full`) | 223,967 | 218.7 | 85,157 | **83.2** |
| `stratum.fast.wasm` (`--opt 3 --lto full`) | 300,782 | 293.7 | 107,390 | **104.9** |
| `dagre/dist/dagre.min.js` | 283,803 | 277.2 | 65,295 | 63.8 |
| `elkjs/lib/elk.bundled.js` | 1,649,276 | 1,610.6 | 481,319 | 470.0 |

`stratum.wasm` is **5.7× smaller gzipped** (7.4× smaller raw) than `elkjs`. Next to `dagre` it is 1.3× larger gzipped and 1.3× smaller raw.

## Native Blood CLI (`./build/bin/stratum bench <n>`)

Stratum alone, on its fast default settings.

| Nodes | Edges | Fresh median (ms) | Fresh Heap (KiB) | Reused median (ms) | Reused Allocs |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 1,996 | **0.4 ms** | 461.4 | **0.4 ms** | **0** |
| 10,000 | 19,996 | **2.8 ms** | 3,424.7 | **2.2 ms** | **0** |
| 100,000 | 199,996 | **24.5 ms** | 32,516.5 | **18.3 ms** | **0** |

## Stratum WASM vs `dagre` & `elkjs` (Node.js `v26.15.1` & Bun `1.4.4`)

| Fixture | Nodes / Edges | Stratum WASM Node (`layoutBuffers`) | Stratum WASM Bun (`layoutBuffers`) | Stratum WASM Node (`layout`) | `dagre@0.8.5` | `elkjs@0.12.2` | Speedup vs `elkjs` / `dagre` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `chain-64` | 64 / 63 | **0.08 ms** | **0.06 ms** | 0.12 ms | 15.74 ms | 21.54 ms | **284×** / **207×** |
| `chain-1k` | 1,000 / 999 | **0.44 ms** | **0.57 ms** | 0.72 ms | 797.36 ms | 179.65 ms | **407×** / **1,810×** |
| `tree-1023` | 1,023 / 1,022 | **0.43 ms** | **0.41 ms** | 0.60 ms | 608.65 ms | 224.12 ms | **519×** / **1,410×** |
| `grid-32x32` | 1,024 / 1,984 | **0.45 ms** | **0.60 ms** | 0.82 ms | timeout (>15s) | 395.83 ms | **881×** / ∞ |
| `layered-10k` | 10,000 / 19,996 | **4.85 ms** | **4.89 ms** | 8.27 ms | crash (stack overflow) | crash (stack overflow) | — |
| `gpt2-10` | 2,047 / 2,544 | **1.40 ms** | **1.42 ms** | 1.69 ms | timeout (>15s) | 1,679.39 ms | **1,195×** / ∞ |
| `large-dataflow` | 11,695 / 13,652 | **8.28 ms** | **9.20 ms** | 10.71 ms | — | — | — |
| `transformer-x64` | 31,590 / 39,363 | **16.07 ms** | **16.49 ms** | 27.72 ms | — | — | — |
| `chain-100k` | 100,000 / 99,999 | **29.23 ms** | **29.87 ms** | 65.67 ms | — | — | — |

## Heavy Web Drop-In Benchmark (`stratum-layout/elk` & `stratum-layout/dagre` vs `elkjs` & `dagre`)

End-to-end drop-in API comparison (`node benchmarks/bench_web_dropin.mjs`, Node.js `v26.15.1`, `warmups=2`, `iters=5`, median wall-time, `15s` cap, median of 3 runs, same methods set on every engine):

| Workload | Nodes / Edges | `stratum/elk` | `elkjs@0.12.2` | ELK Speedup | `stratum/dagre` | `dagre@0.8.5` | Dagre Speedup | `stratum.reactFlow` | `stratum.layoutBuffers` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `workflow-500` (LLM/agent DAG) | 500 / 808 | **2.90 ms** | 188.65 ms | **65.0×** | **2.22 ms** | 854.89 ms | **385×** | **2.04 ms** | **0.61 ms** |
| `microservices-1500` (service mesh) | 1,500 / 2,539 | **7.72 ms** | 674.18 ms | **87.3×** | **6.21 ms** | timeout (>15s) | **∞** | **5.01 ms** | **2.01 ms** |
| `compound-2k` (40 nested groups × 50) | 2,040 / 2,479 | **7.98 ms** | 542.75 ms | **68.0×** | **5.28 ms** | crash (stack overflow) | **∞** | **4.52 ms** | — |
| `gpt2-10` (real GPT-2 compute graph) | 2,047 / 2,544 | **8.68 ms** | 1,693.51 ms | **195×** | **5.90 ms** | timeout (>15s) | **∞** | **4.03 ms** | **2.00 ms** |
| `large-dataflow` (real pipeline) | 11,695 / 13,652 | **46.06 ms** | timeout (>15s) | **∞** | **31.02 ms** | timeout (>15s) | **∞** | **20.15 ms** | **8.61 ms** |
| `transformer-x64` (real 64-layer model) | 31,590 / 39,363 | **141.93 ms** | crash (stack overflow) | **∞** | **82.32 ms** | crash (stack overflow) | **∞** | **51.93 ms** | **18.96 ms** |

## Modern LLM-Scale & 1M-Node WebAssembly Benchmark (Qwen3-235B, DeepSeek-R1, Llama-3 405B, Monorepo 500k, 1M Ops)

Reproduce with `node benchmarks/bench_llm_scale.mjs` (Node.js `v26.15.1`, `stratum.fast.wasm`, `warmups=1`, `iters=3`, median wall-time + peak WASM linear memory), same methods on every engine. "not run" means the script does not hand that graph to `elkjs` or `dagre`; it is not a claim that they fail on it. Topologies mirror the published layer, attention-head, and routed-expert counts of each architecture:

| Architecture / Workload | Nodes / Edges | Stratum WASM (`layoutBuffers`) | Stratum WASM (`reactFlow`) | Peak WASM RAM | `elkjs@0.12.2` | `dagre@0.8.5` |
|---|---:|---:|---:|---:|---:|---:|
| `moe-8x4` (MoE 24L × 8 experts) | 2,786 / 4,441 | **1.94 ms** (**1,561×**) | **9.39 ms** (**322×**) | **2.2 MiB** | 3,028.98 ms | timeout (>15s) |
| `moe-8x64` (MoE 64L × 64 experts) | 37,634 / 60,225 | **16.32 ms** | **86.38 ms** | **15.4 MiB** | timeout (>15s) | timeout (>15s) |
| `gpt3-96L` (GPT-3 96-layer dense) | 48,773 / 64,900 | **17.59 ms** | **78.39 ms** | **18.4 MiB** | timeout (>15s) | timeout (>15s) |
| `gpt3-96L-compound` (GPT-3 96L, 96 collapsible blocks) | 48,869 / 64,900 | — | **103.95 ms** | **6.1 MiB** | not run | not run |
| `qwen4-35b-a3b` (Qwen 4: 40L Gated DeltaNet+QSA, 256E+PLE+MTP) | 74,925 / 117,917 | **26.61 ms** | — | **29.0 MiB** | not run | not run |
| `llm-128L-100k` (Mega-LLM 128-layer, 100k+ ops) | 103,429 / 138,244 | **35.75 ms** | **189.21 ms** | **37.6 MiB** | timeout (>15s) | crash (stack overflow) |
| `qwen3-235b-94x128` (Qwen3-235B MoE, 94L × 128 experts) | 109,324 / 175,687 | **39.81 ms** | — | **41.9 MiB** | not run | not run |
| `deepseek-r1-61x256` (DeepSeek-R1/V3, 61L × 256 experts) | 141,217 / 227,226 | **50.74 ms** | — | **53.8 MiB** | not run | not run |
| `llama3-405b-126L` (Llama-3 405B, 126L × 128 heads) | 242,681 / 323,446 | **85.76 ms** | — | **86.1 MiB** | not run | not run |
| `monorepo-500k` (Hyperscale Monorepo DAG, 500k targets) | 500,000 / 1,232,500 | **2,891.67 ms** | — | **219.5 MiB** | not run | not run |
| `kimi-k3-1-pro` (Kimi K3.1 Pro 2.8T: 93L KDA+MLA, 896E+AttnRes) | 614,521 / 971,248 | **235.59 ms** | — | **227.7 MiB** | not run | not run |
| `mega-transformer-1M` (Mega-Transformer, 512L × 128H, ~1M ops) | 986,117 / 1,314,308 | **360.60 ms** | — | **345.6 MiB** | not run | not run |
