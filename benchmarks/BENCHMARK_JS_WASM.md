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
| `stratum.wasm` (`--opt z --lto full`) | 166,641 | 162.7 | 68,589 | **67.0** |
| `stratum.fast.wasm` (`--opt 3 --lto full`) | 210,341 | 205.4 | 82,682 | **80.7** |
| `dagre/dist/dagre.min.js` | 283,803 | 277.2 | 65,295 | 63.8 |
| `elkjs/lib/elk.bundled.js` | 1,649,276 | 1,610.6 | 481,319 | 470.0 |

These files do not do the same work. `elkjs` contains many layout algorithms, and Stratum and `dagre` only a layered one. So the size of `elkjs` says little about its layered part.

## Native Blood CLI (`./build/bin/stratum bench <n>`)

Stratum alone, on its fast default settings.

| Nodes | Edges | Fresh median (ms) | Fresh Heap (KiB) | Reused median (ms) | Reused Allocs |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 1,996 | **0.5 ms** | 469.2 | **0.4 ms** | **0** |
| 10,000 | 19,996 | **3.3 ms** | 3,815.3 | **2.6 ms** | **0** |
| 100,000 | 199,996 | **29.4 ms** | 36,422.7 | **22.0 ms** | **0** |

## Stratum WASM vs `dagre` & `elkjs` (Node.js `v26.15.1` & Bun `1.4.4`)

| Fixture | Nodes / Edges | Stratum WASM Node (`layoutBuffers`) | Stratum WASM Bun (`layoutBuffers`) | Stratum WASM Node (`layout`) | `dagre@0.8.5` | `elkjs@0.12.2` | Speedup vs `elkjs` / `dagre` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `chain-64` | 64 / 63 | **0.08 ms** | **0.07 ms** | 0.13 ms | 15.24 ms | 21.35 ms | **278×** / **198×** |
| `chain-1k` | 1,000 / 999 | **0.91 ms** | **0.52 ms** | 0.57 ms | 785.62 ms | 190.59 ms | **209×** / **860×** |
| `tree-1023` | 1,023 / 1,022 | **0.49 ms** | **0.40 ms** | 0.49 ms | 578.89 ms | 208.10 ms | **429×** / **1,193×** |
| `grid-32x32` | 1,024 / 1,984 | **0.43 ms** | **0.88 ms** | 0.81 ms | timeout (>15s) | 386.55 ms | **898×** / ∞ |
| `layered-10k` | 10,000 / 19,996 | **6.71 ms** | **7.24 ms** | 12.12 ms | crash (stack overflow) | crash (stack overflow) | — |
| `gpt2-10` | 2,047 / 2,544 | **2.24 ms** | **2.45 ms** | 2.71 ms | timeout (>15s) | 1,648.19 ms | **734×** / ∞ |
| `large-dataflow` | 11,695 / 13,652 | **14.17 ms** | **13.75 ms** | 17.21 ms | — | — | — |
| `transformer-x64` | 31,590 / 39,363 | **34.22 ms** | **34.93 ms** | 42.95 ms | — | — | — |
| `chain-100k` | 100,000 / 99,999 | **30.09 ms** | **31.44 ms** | 69.20 ms | — | — | — |

## Heavy Web Drop-In Benchmark (`stratum-layout/elk` & `stratum-layout/dagre` vs `elkjs` & `dagre`)

End-to-end drop-in API comparison (`node benchmarks/bench_web_dropin.mjs`, Node.js `v26.15.1`, `warmups=2`, `iters=5`, median wall-time, `15s` cap, median of 3 runs, same methods set on every engine):

| Workload | Nodes / Edges | `stratum/elk` | `elkjs@0.12.2` | ELK Speedup | `stratum/dagre` | `dagre@0.8.5` | Dagre Speedup | `stratum.reactFlow` | `stratum.layoutBuffers` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `workflow-500` (LLM/agent DAG) | 500 / 808 | **4.27 ms** | 198.13 ms | **46.4×** | **2.92 ms** | 900.12 ms | **308×** | **2.56 ms** | **1.72 ms** |
| `microservices-1500` (service mesh) | 1,500 / 2,539 | **9.38 ms** | 657.69 ms | **70.1×** | **7.39 ms** | timeout (>15s) | **∞** | **6.19 ms** | **2.75 ms** |
| `compound-2k` (40 nested groups × 50) | 2,040 / 2,479 | **13.64 ms** | 547.11 ms | **40.1×** | **9.00 ms** | crash (stack overflow) | **∞** | **8.86 ms** | — |
| `gpt2-10` (real GPT-2 compute graph) | 2,047 / 2,544 | **9.81 ms** | 1,638.66 ms | **167×** | **6.88 ms** | timeout (>15s) | **∞** | **5.63 ms** | **2.53 ms** |
| `large-dataflow` (real pipeline) | 11,695 / 13,652 | **55.10 ms** | timeout (>15s) | **∞** | **38.09 ms** | timeout (>15s) | **∞** | **24.94 ms** | **14.77 ms** |
| `transformer-x64` (real 64-layer model) | 31,590 / 39,363 | **162.69 ms** | crash (stack overflow) | **∞** | **101.22 ms** | crash (stack overflow) | **∞** | **65.64 ms** | **34.07 ms** |

## Modern LLM-Scale & 1M-Node WebAssembly Benchmark (Qwen3-235B, DeepSeek-R1, Llama-3 405B, Monorepo 500k, 1M Ops)

Reproduce with `node benchmarks/bench_llm_scale.mjs` (Node.js `v26.15.1`, `stratum.fast.wasm`, `warmups=1`, `iters=3`, median wall-time + peak WASM linear memory), same methods on every engine. "not run" means the script does not hand that graph to `elkjs` or `dagre`; it is not a claim that they fail on it. Topologies mirror the published layer, attention-head, and routed-expert counts of each architecture:

| Architecture / Workload | Nodes / Edges | Stratum WASM (`layoutBuffers`) | Stratum WASM (`reactFlow`) | Peak WASM RAM | `elkjs@0.12.2` | `dagre@0.8.5` |
|---|---:|---:|---:|---:|---:|---:|
| `moe-8x4` (MoE 24L × 8 experts) | 2,786 / 4,441 | **3.77 ms** (**792×**) | **10.22 ms** (**292×**) | **3.0 MiB** | 2,984.12 ms | timeout (>15s) |
| `moe-8x64` (MoE 64L × 64 experts) | 37,634 / 60,225 | **24.22 ms** | **78.64 ms** | **25.0 MiB** | timeout (>15s) | timeout (>15s) |
| `gpt3-96L` (GPT-3 96-layer dense) | 48,773 / 64,900 | **27.97 ms** | **94.94 ms** | **29.6 MiB** | timeout (>15s) | timeout (>15s) |
| `gpt3-96L-compound` (GPT-3 96L, 96 collapsible blocks) | 48,869 / 64,900 | — | **168.91 ms** | **53.7 MiB** | not run | not run |
| `qwen4-35b-a3b` (Qwen 4: 40L Gated DeltaNet+QSA, 256E+PLE+MTP) | 74,925 / 117,917 | **48.01 ms** | — | **48.0 MiB** | not run | not run |
| `llm-128L-100k` (Mega-LLM 128-layer, 100k+ ops) | 103,429 / 138,244 | **59.27 ms** | **218.26 ms** | **61.4 MiB** | timeout (>15s) | crash (stack overflow) |
| `qwen3-235b-94x128` (Qwen3-235B MoE, 94L × 128 experts) | 109,324 / 175,687 | **68.47 ms** | — | **69.9 MiB** | not run | not run |
| `deepseek-r1-61x256` (DeepSeek-R1/V3, 61L × 256 experts) | 141,217 / 227,226 | **88.58 ms** | — | **89.9 MiB** | not run | not run |
| `llama3-405b-126L` (Llama-3 405B, 126L × 128 heads) | 242,681 / 323,446 | **156.23 ms** | — | **141.8 MiB** | not run | not run |
| `monorepo-500k` (Hyperscale Monorepo DAG, 500k targets) | 500,000 / 1,232,500 | **1,306.27 ms** | — | **389.6 MiB** | not run | not run |
| `kimi-k3-1-pro` (Kimi K3.1 Pro 2.8T: 93L KDA+MLA, 896E+AttnRes) | 614,521 / 971,248 | **415.46 ms** | — | **383.6 MiB** | not run | not run |
| `mega-transformer-1M` (Mega-Transformer, 512L × 128H, ~1M ops) | 986,117 / 1,314,308 | **638.95 ms** | — | **571.3 MiB** | not run | not run |
