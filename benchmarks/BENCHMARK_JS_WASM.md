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
| `stratum.wasm` (`--opt z --lto full`) | 157,316 | 153.6 | 64,753 | **63.2** |
| `stratum.fast.wasm` (`--opt 3 --lto full`) | 211,468 | 206.5 | 82,451 | **80.5** |
| `dagre/dist/dagre.min.js` | 283,803 | 277.2 | 65,295 | 63.8 |
| `elkjs/lib/elk.bundled.js` | 1,649,276 | 1,610.6 | 481,319 | 470.0 |

These files do not do the same work. `elkjs` contains many layout algorithms, and Stratum and `dagre` only a layered one. So the size of `elkjs` says little about its layered part.

## Native Blood CLI (`./build/bin/stratum bench <n>`)

Stratum alone, on its fast default settings.

| Nodes | Edges | Fresh median (ms) | Fresh Heap (KiB) | Reused median (ms) | Reused Allocs |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 1,996 | **0.5 ms** | 468.2 | **0.4 ms** | **0** |
| 10,000 | 19,996 | **3.2 ms** | 3,598.8 | **2.5 ms** | **0** |
| 100,000 | 199,996 | **28.4 ms** | 33,393.8 | **22.2 ms** | **0** |

## Stratum WASM vs `dagre` & `elkjs` (Node.js `v26.15.1` & Bun `1.4.4`)

| Fixture | Nodes / Edges | Stratum WASM Node (`layoutBuffers`) | Stratum WASM Bun (`layoutBuffers`) | Stratum WASM Node (`layout`) | `dagre@0.8.5` | `elkjs@0.12.2` | Speedup vs `elkjs` / `dagre` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `chain-64` | 64 / 63 | **0.09 ms** | **0.38 ms** | 0.20 ms | 14.61 ms | 22.31 ms | **252×** / **165×** |
| `chain-1k` | 1,000 / 999 | **0.45 ms** | **0.48 ms** | 0.88 ms | 753.70 ms | 180.44 ms | **397×** / **1,660×** |
| `tree-1023` | 1,023 / 1,022 | **0.48 ms** | **0.46 ms** | 0.66 ms | 576.22 ms | 204.72 ms | **430×** / **1,210×** |
| `grid-32x32` | 1,024 / 1,984 | **0.60 ms** | **0.61 ms** | 1.02 ms | timeout (>15s) | 389.70 ms | **644×** / ∞ |
| `layered-10k` | 10,000 / 19,996 | **5.76 ms** | **8.52 ms** | 9.86 ms | crash (stack overflow) | crash (stack overflow) | — |
| `gpt2-10` | 2,047 / 2,544 | **1.81 ms** | **2.02 ms** | 2.40 ms | timeout (>15s) | 1,595.83 ms | **882×** / ∞ |
| `large-dataflow` | 11,695 / 13,652 | **10.77 ms** | **11.65 ms** | 12.76 ms | — | — | — |
| `transformer-x64` | 31,590 / 39,363 | **30.89 ms** | **33.75 ms** | 38.66 ms | — | — | — |
| `chain-100k` | 100,000 / 99,999 | **23.69 ms** | **28.70 ms** | 58.27 ms | — | — | — |

## Heavy Web Drop-In Benchmark (`stratum-layout/elk` & `stratum-layout/dagre` vs `elkjs` & `dagre`)

End-to-end drop-in API comparison (`node benchmarks/bench_web_dropin.mjs`, Node.js `v26.15.1`, `warmups=2`, `iters=5`, median wall-time, `15s` cap, median of 3 runs, same methods set on every engine):

| Workload | Nodes / Edges | `stratum/elk` | `elkjs@0.12.2` | ELK Speedup | `stratum/dagre` | `dagre@0.8.5` | Dagre Speedup | `stratum.reactFlow` | `stratum.layoutBuffers` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `workflow-500` (LLM/agent DAG) | 500 / 808 | **4.82 ms** | 176.39 ms | **36.6×** | **2.67 ms** | 801.24 ms | **300×** | **2.78 ms** | **1.34 ms** |
| `microservices-1500` (service mesh) | 1,500 / 2,539 | **9.39 ms** | 622.10 ms | **66.3×** | **8.30 ms** | timeout (>15s) | **∞** | **7.82 ms** | **3.92 ms** |
| `compound-2k` (40 nested groups × 50) | 2,040 / 2,479 | **12.06 ms** | 502.43 ms | **41.7×** | **8.95 ms** | crash (stack overflow) | **∞** | **7.54 ms** | — |
| `gpt2-10` (real GPT-2 compute graph) | 2,047 / 2,544 | **8.56 ms** | 1,553.08 ms | **181×** | **7.22 ms** | timeout (>15s) | **∞** | **5.62 ms** | **2.65 ms** |
| `large-dataflow` (real pipeline) | 11,695 / 13,652 | **36.56 ms** | timeout (>15s) | **∞** | **33.84 ms** | timeout (>15s) | **∞** | **21.42 ms** | **11.22 ms** |
| `transformer-x64` (real 64-layer model) | 31,590 / 39,363 | **103.61 ms** | crash (stack overflow) | **∞** | **101.79 ms** | crash (stack overflow) | **∞** | **60.51 ms** | **30.89 ms** |

## Modern LLM-Scale & 1M-Node WebAssembly Benchmark (Qwen3-235B, DeepSeek-R1, Llama-3 405B, Monorepo 500k, 1M Ops)

Reproduce with `node benchmarks/bench_llm_scale.mjs` (Node.js `v26.15.1`, `stratum.fast.wasm`, `warmups=1`, `iters=3`, median wall-time + peak WASM linear memory), same methods on every engine. "not run" means the script does not hand that graph to `elkjs` or `dagre`; it is not a claim that they fail on it. Topologies mirror the published layer, attention-head, and routed-expert counts of each architecture:

| Architecture / Workload | Nodes / Edges | Stratum WASM (`layoutBuffers`) | Stratum WASM (`reactFlow`) | Peak WASM RAM | `elkjs@0.12.2` | `dagre@0.8.5` |
|---|---:|---:|---:|---:|---:|---:|
| `moe-8x4` (MoE 24L × 8 experts) | 2,786 / 4,441 | **3.10 ms** (**936×**) | **11.54 ms** (**251×**) | **2.9 MiB** | 2,901.02 ms | timeout (>15s) |
| `moe-8x64` (MoE 64L × 64 experts) | 37,634 / 60,225 | **21.39 ms** | **63.47 ms** | **24.0 MiB** | timeout (>15s) | timeout (>15s) |
| `gpt3-96L` (GPT-3 96-layer dense) | 48,773 / 64,900 | **24.50 ms** | **78.75 ms** | **28.4 MiB** | timeout (>15s) | timeout (>15s) |
| `gpt3-96L-compound` (GPT-3 96L, 96 collapsible blocks) | 48,869 / 64,900 | — | **136.21 ms** | **55.3 MiB** | not run | not run |
| `qwen4-35b-a3b` (Qwen 4: 40L Gated DeltaNet+QSA, 256E+PLE+MTP) | 74,925 / 117,917 | **42.02 ms** | — | **46.0 MiB** | not run | not run |
| `llm-128L-100k` (Mega-LLM 128-layer, 100k+ ops) | 103,429 / 138,244 | **51.19 ms** | **153.83 ms** | **58.8 MiB** | timeout (>15s) | crash (stack overflow) |
| `qwen3-235b-94x128` (Qwen3-235B MoE, 94L × 128 experts) | 109,324 / 175,687 | **60.75 ms** | — | **66.9 MiB** | not run | not run |
| `deepseek-r1-61x256` (DeepSeek-R1/V3, 61L × 256 experts) | 141,217 / 227,226 | **78.59 ms** | — | **86.1 MiB** | not run | not run |
| `llama3-405b-126L` (Llama-3 405B, 126L × 128 heads) | 242,681 / 323,446 | **140.42 ms** | — | **135.6 MiB** | not run | not run |
| `monorepo-500k` (Hyperscale Monorepo DAG, 500k targets) | 500,000 / 1,232,500 | **1,293.17 ms** | — | **371.8 MiB** | not run | not run |
| `kimi-k3-1-pro` (Kimi K3.1 Pro 2.8T: 93L KDA+MLA, 896E+AttnRes) | 614,521 / 971,248 | **373.46 ms** | — | **366.9 MiB** | not run | not run |
| `mega-transformer-1M` (Mega-Transformer, 512L × 128H, ~1M ops) | 986,117 / 1,314,308 | **571.56 ms** | — | **546.2 MiB** | not run | not run |
