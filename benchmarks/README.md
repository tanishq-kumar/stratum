# Stratum Benchmarks

- **Methodology**: median of `5` rounds, each `warmups=3` and up to `iters=15` in its own process; engines take turns. Runs timed from Python stop after `10` s.
- **Platform**: `Linux x86_64`, 11th Gen Intel(R) Core(TM) i5-11300H @ 3.10GHz, Python `3.15.2`
- **Without Python in between**: [native/results.json](native/results.json) races the Stratum core against `layerd` (Rust), `elkjs` and `dagre` directly.
- **Same methods everywhere**: network simplex layering, Brandes-Koepf placement, orthogonal edges. These are py-layerd's defaults. The fast settings column is Stratum's own default (longest path, simple placement), which does less work and is not used for any speedup.
- **Stratum build**: Blood `0.0.23` (`--opt 3`, `cdylib`)
- **py-layerd comparator**: `available (Rust --release)`

## Synthetic Regular

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `chain-64` | 64 / 63 | 0.01 ms / 0.01 MiB | 0.01 ms / 0 allocs | 0.01 ms | 0.03 ms / 21.1 MiB | 0.03 ms / 21.1 MiB | 0.23 ms / 22.4 MiB | **17.3x** |
| `chain-1k` | 1,000 / 999 | 0.19 ms / 0.23 MiB | 0.20 ms / 0 allocs | 0.11 ms | 0.21 ms / 21.4 MiB | 0.31 ms / 21.4 MiB | 3.31 ms / 23.7 MiB | **17.2x** |
| `tree-1023` | 1,023 / 1,022 | 0.21 ms / 0.20 MiB | 0.21 ms / 0 allocs | 0.15 ms | 0.22 ms / 21.3 MiB | 0.33 ms / 21.4 MiB | 4.66 ms / 24.0 MiB | **22.5x** |
| `grid-32x32` | 1,024 / 1,984 | 0.28 ms / 0.22 MiB | 0.28 ms / 0 allocs | 0.20 ms | 0.30 ms / 21.4 MiB | 0.47 ms / 21.8 MiB | 8.16 ms / 24.1 MiB | **28.7x** |
| `layered-10k` | 10,000 / 19,996 | 3.23 ms / 4.00 MiB | 3.29 ms / 0 allocs | 2.07 ms | 3.35 ms / 27.0 MiB | 5.34 ms / 30.6 MiB | 346.04 ms / 70.1 MiB | **107.2x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-regular-time-dark.svg"><img src="charts/synthetic-regular-time.svg" width="800" alt="Synthetic Regular: layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-regular-rss-dark.svg"><img src="charts/synthetic-regular-rss.svg" width="800" alt="Synthetic Regular: peak memory"></picture>

## Synthetic Wide & Stress

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `bipartite-32x32` | 64 / 1,024 | 0.72 ms / 0.04 MiB | 0.68 ms / 0 allocs | 0.73 ms | 0.71 ms / 21.1 MiB | 0.77 ms / 21.2 MiB | 0.71 ms / 23.1 MiB | **1.0x** |
| `fanout-1-100-1` | 102 / 200 | 0.04 ms / 0.03 MiB | 0.04 ms / 0 allocs | 0.03 ms | 0.06 ms / 21.1 MiB | 0.07 ms / 21.1 MiB | 0.46 ms / 22.7 MiB | **12.8x** |
| `dense-dag-500-5k` | 500 / 5,000 | 8.87 ms / 2.59 MiB | 8.79 ms / 0 allocs | 7.11 ms | 17.76 ms / 24.2 MiB | 18.61 ms / 26.8 MiB | 1119.90 ms / 99.0 MiB | **126.3x** |
| `cycle-100-800` | 100 / 800 | 6.64 ms / 2.38 MiB | 6.66 ms / 0 allocs | 5.20 ms | 13.31 ms / 23.8 MiB | 13.70 ms / 24.8 MiB | 124.59 ms / 39.7 MiB | **18.8x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-stress-time-dark.svg"><img src="charts/synthetic-stress-time.svg" width="800" alt="Synthetic Wide &amp; Stress: layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-stress-rss-dark.svg"><img src="charts/synthetic-stress-rss.svg" width="800" alt="Synthetic Wide &amp; Stress: peak memory"></picture>

## Large Models (layerd corpus)

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `gpt2-10` | 2,047 / 2,544 | 0.98 ms / 0.88 MiB | 0.99 ms / 0 allocs | 0.59 ms | 2.01 ms / 22.4 MiB | 2.33 ms / 22.8 MiB | 46.84 ms / 30.1 MiB | **47.8x** |
| `large-dataflow` | 11,695 / 13,652 | 6.49 ms / 3.69 MiB | 6.49 ms / 0 allocs | 4.70 ms | 6.58 ms / 26.4 MiB | 8.27 ms / 29.1 MiB | 1802.81 ms / 330.3 MiB | **277.7x** |
| `transformer-x64` | 31,590 / 39,363 | 11.77 ms / 10.46 MiB | 11.60 ms / 0 allocs | 7.54 ms | 24.39 ms / 38.6 MiB | 29.55 ms / 43.9 MiB | 19460.60 ms / 2187.1 MiB | **1653.7x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/large-models-time-dark.svg"><img src="charts/large-models-time.svg" width="800" alt="Large Models (layerd corpus): layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/large-models-rss-dark.svg"><img src="charts/large-models-rss.svg" width="800" alt="Large Models (layerd corpus): peak memory"></picture>

## Scale Ladder (100k)

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `chain-100k` | 100,000 / 99,999 | 20.70 ms / 22.41 MiB | 21.50 ms / 0 allocs | 12.22 ms | 20.78 ms / 60.3 MiB | 38.10 ms / 81.7 MiB | 457.95 ms / 188.9 MiB | **22.1x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/scale-ladder-time-dark.svg"><img src="charts/scale-ladder-time.svg" width="800" alt="Scale Ladder (100k): layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/scale-ladder-rss-dark.svg"><img src="charts/scale-ladder-rss.svg" width="800" alt="Scale Ladder (100k): peak memory"></picture>

