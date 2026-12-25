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
| `stratum.wasm` (`--opt z --lto full`) | 128,639 | 125.6 | 51,872 | **50.7** |
| `stratum.fast.wasm` (`--opt 3 --lto full`) | 189,963 | 185.5 | 70,734 | **69.1** |
| `dagre/dist/dagre.min.js` | 283,803 | 277.2 | 65,295 | 63.8 |
| `elkjs/lib/elk.bundled.js` | 1,649,276 | 1,610.6 | 481,319 | 470.0 |

`stratum.wasm` is **9.2× smaller gzipped** (12.8× smaller raw) than `elkjs`, and **1.25× smaller gzipped** (2.2× smaller raw) than `dagre`.

## Native Blood CLI (`./build/bin/stratum bench <n>`)

Stratum alone, on its fast default settings.

| Nodes | Edges | Fresh median (ms) | Fresh Heap (KiB) | Reused median (ms) | Reused Allocs |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 1,996 | **0.4 ms** | 461.4 | **0.4 ms** | **0** |
| 10,000 | 19,996 | **2.8 ms** | 3,424.7 | **2.2 ms** | **0** |
| 100,000 | 199,996 | **24.3 ms** | 32,516.5 | **18.1 ms** | **0** |

## Stratum WASM vs `dagre` & `elkjs` (Node.js `v26.15.1` & Bun `1.4.4`)

| Fixture | Nodes / Edges | Stratum WASM Node (`layoutBuffers`) | Stratum WASM Bun (`layoutBuffers`) | Stratum WASM Node (`layout`) | `dagre@0.8.5` | `elkjs@0.12.2` | Speedup vs `elkjs` / `dagre` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `chain-64` | 64 / 63 | **0.08 ms** | **0.07 ms** | 0.12 ms | 17.15 ms | 23.45 ms | **289×** / **211×** |
| `chain-1k` | 1,000 / 999 | **0.53 ms** | **0.54 ms** | 0.75 ms | 846.82 ms | 189.75 ms | **359×** / **1,603×** |
| `tree-1023` | 1,023 / 1,022 | **0.43 ms** | **0.39 ms** | 0.61 ms | 617.90 ms | 216.75 ms | **500×** / **1,427×** |
| `grid-32x32` | 1,024 / 1,984 | **0.58 ms** | **0.64 ms** | 0.81 ms | timeout (>15s) | 398.92 ms | **687×** / ∞ |
| `layered-10k` | 10,000 / 19,996 | **4.98 ms** | **5.02 ms** | 8.77 ms | crash (stack overflow) | crash (stack overflow) | — |
| `gpt2-10` | 2,047 / 2,544 | **2.74 ms** | **2.80 ms** | 3.30 ms | timeout (>15s) | 1,662.70 ms | **607×** / ∞ |
| `large-dataflow` | 11,695 / 13,652 | **8.33 ms** | **8.82 ms** | 10.90 ms | — | — | — |
| `transformer-x64` | 31,590 / 39,363 | **32.05 ms** | **32.11 ms** | 41.88 ms | — | — | — |
| `chain-100k` | 100,000 / 99,999 | **29.05 ms** | **29.84 ms** | 68.01 ms | — | — | — |

`elkjs` finished `gpt2-10` inside the 15 s cap in 2 of the 3 runs; the time shown is the median of those two.

## Heavy Web Drop-In Benchmark (`strtm/elk` & `strtm/dagre` vs `elkjs` & `dagre`)

End-to-end drop-in API comparison (`node benchmarks/bench_web_dropin.mjs`, Node.js `v26.15.1`, `warmups=2`, `iters=5`, median wall-time, `15s` cap, median of 3 runs, same methods set on every engine):

| Workload | Nodes / Edges | `stratum/elk` | `elkjs@0.12.2` | ELK Speedup | `stratum/dagre` | `dagre@0.8.5` | Dagre Speedup | `stratum.reactFlow` | `stratum.layoutBuffers` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `workflow-500` (LLM/agent DAG) | 500 / 808 | **3.31 ms** | 191.38 ms | **57.8×** | **2.71 ms** | 855.31 ms | **315×** | **2.12 ms** | **0.63 ms** |
| `microservices-1500` (service mesh) | 1,500 / 2,539 | **7.62 ms** | 657.15 ms | **86.2×** | **4.98 ms** | timeout (>15s) | **∞** | **5.22 ms** | **2.18 ms** |
| `compound-2k` (40 nested groups × 50) | 2,040 / 2,479 | **7.77 ms** | 568.48 ms | **73.1×** | **5.35 ms** | crash (stack overflow) | **∞** | **4.51 ms** | — |
| `gpt2-10` (real GPT-2 compute graph) | 2,047 / 2,544 | **10.44 ms** | 1,732.94 ms | **165×** | **7.20 ms** | timeout (>15s) | **∞** | **5.66 ms** | **3.74 ms** |
| `large-dataflow` (real pipeline) | 11,695 / 13,652 | **46.53 ms** | timeout (>15s) | **∞** | **35.93 ms** | timeout (>15s) | **∞** | **19.95 ms** | **8.81 ms** |
| `transformer-x64` (real 64-layer model) | 31,590 / 39,363 | **160.84 ms** | crash (stack overflow) | **∞** | **96.32 ms** | crash (stack overflow) | **∞** | **61.36 ms** | **32.49 ms** |

## Modern LLM-Scale & 1M-Node WebAssembly Benchmark (Qwen3-235B, DeepSeek-R1, Llama-3 405B, Monorepo 500k, 1M Ops)

Reproduce with `node benchmarks/bench_llm_scale.mjs` (Node.js `v26.15.1`, `stratum.fast.wasm`, `warmups=1`, `iters=3`, median wall-time + peak WASM linear memory), same methods on every engine. "not run" means the script does not hand that graph to `elkjs` or `dagre`; it is not a claim that they fail on it. Topologies mirror the published layer, attention-head, and routed-expert counts of each architecture:

| Architecture / Workload | Nodes / Edges | Stratum WASM (`layoutBuffers`) | Stratum WASM (`reactFlow`) | Peak WASM RAM | `elkjs@0.12.2` | `dagre@0.8.5` |
|---|---:|---:|---:|---:|---:|---:|
| `moe-8x4` (MoE 24L × 8 experts) | 2,786 / 4,441 | **3.51 ms** (**952×**) | **8.78 ms** (**380×**) | **2.1 MiB** | 3,344.99 ms | timeout (>15s) |
| `moe-8x64` (MoE 64L × 64 experts) | 37,634 / 60,225 | **15.69 ms** | **74.34 ms** | **15.3 MiB** | timeout (>15s) | timeout (>15s) |
| `gpt3-96L` (GPT-3 96-layer dense) | 48,773 / 64,900 | **18.01 ms** | **102.00 ms** | **18.4 MiB** | timeout (>15s) | timeout (>15s) |
| `gpt3-96L-compound` (GPT-3 96L, 96 collapsible blocks) | 48,869 / 64,900 | — | **106.21 ms** | **6.1 MiB** | not run | not run |
| `qwen4-35b-a3b` (Qwen 4: 40L Gated DeltaNet+QSA, 256E+PLE+MTP) | 74,925 / 117,917 | **27.27 ms** | — | **28.9 MiB** | not run | not run |
| `llm-128L-100k` (Mega-LLM 128-layer, 100k+ ops) | 103,429 / 138,244 | **36.98 ms** | **172.73 ms** | **37.5 MiB** | timeout (>15s) | crash (stack overflow) |
| `qwen3-235b-94x128` (Qwen3-235B MoE, 94L × 128 experts) | 109,324 / 175,687 | **41.73 ms** | — | **41.9 MiB** | not run | not run |
| `deepseek-r1-61x256` (DeepSeek-R1/V3, 61L × 256 experts) | 141,217 / 227,226 | **53.35 ms** | — | **53.7 MiB** | not run | not run |
| `llama3-405b-126L` (Llama-3 405B, 126L × 128 heads) | 242,681 / 323,446 | **88.16 ms** | — | **86.1 MiB** | not run | not run |
| `monorepo-500k` (Hyperscale Monorepo DAG, 500k targets) | 500,000 / 1,232,500 | **3,008.23 ms** | — | **219.4 MiB** | not run | not run |
| `kimi-k3-1-pro` (Kimi K3.1 Pro 2.8T: 93L KDA+MLA, 896E+AttnRes) | 614,521 / 971,248 | **244.27 ms** | — | **227.6 MiB** | not run | not run |
| `mega-transformer-1M` (Mega-Transformer, 512L × 128H, ~1M ops) | 986,117 / 1,314,308 | **357.19 ms** | — | **345.6 MiB** | not run | not run |
