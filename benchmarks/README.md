# Stratum Benchmarks

- **Methodology**: median of `5` rounds, each `warmups=3` and up to `iters=15` in its own process; engines take turns. Runs timed from Python stop after `10` s.
- **Platform**: `Linux x86_64`, 11th Gen Intel(R) Core(TM) i5-11300H @ 3.10GHz, Python `3.14.10`
- **Without Python in between**: [native/results.json](native/results.json) races the Stratum core against `layerd` (Rust), `elkjs` and `dagre` directly.
- **Same methods everywhere**: network simplex layering, Brandes-Koepf placement, orthogonal edges. These are py-layerd's defaults. The fast settings column is Stratum's own default (longest path, simple placement), which does less work and is not used for any speedup.
- **Stratum build**: Blood `0.0.26` (`--opt 3`, `cdylib`)
- **py-layerd comparator**: `available (Rust --release)`

## Synthetic Regular

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `chain-64` | 64 / 63 | 0.01 ms / 0.01 MiB | 0.01 ms / 0 allocs | 0.01 ms | 0.03 ms / 23.3 MiB | 0.03 ms / 23.2 MiB | 0.22 ms / 22.4 MiB | **20.3x** |
| `chain-1k` | 1,000 / 999 | 0.14 ms / 0.23 MiB | 0.14 ms / 0 allocs | 0.08 ms | 0.17 ms / 23.9 MiB | 0.28 ms / 24.1 MiB | 3.23 ms / 23.9 MiB | **22.3x** |
| `tree-1023` | 1,023 / 1,022 | 0.15 ms / 0.21 MiB | 0.15 ms / 0 allocs | 0.10 ms | 0.18 ms / 23.9 MiB | 0.29 ms / 24.1 MiB | 4.53 ms / 24.2 MiB | **29.6x** |
| `grid-32x32` | 1,024 / 1,984 | 0.24 ms / 0.23 MiB | 0.23 ms / 0 allocs | 0.16 ms | 0.27 ms / 24.2 MiB | 0.44 ms / 24.4 MiB | 8.01 ms / 24.4 MiB | **33.7x** |
| `layered-10k` | 10,000 / 19,996 | 3.44 ms / 4.25 MiB | 3.50 ms / 0 allocs | 2.42 ms | 3.57 ms / 30.1 MiB | 5.95 ms / 35.3 MiB | 325.50 ms / 67.3 MiB | **94.5x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-regular-time-dark.svg"><img src="charts/synthetic-regular-time.svg" width="800" alt="Synthetic Regular: layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-regular-rss-dark.svg"><img src="charts/synthetic-regular-rss.svg" width="800" alt="Synthetic Regular: peak memory"></picture>

## Synthetic Wide & Stress

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `bipartite-32x32` | 64 / 1,024 | 0.08 ms / 0.04 MiB | 0.08 ms / 0 allocs | 0.06 ms | 0.10 ms / 23.8 MiB | 0.17 ms / 23.8 MiB | 0.67 ms / 23.2 MiB | **8.6x** |
| `fanout-1-100-1` | 102 / 200 | 0.02 ms / 0.02 MiB | 0.02 ms / 0 allocs | 0.01 ms | 0.10 ms / 23.7 MiB | 0.12 ms / 23.5 MiB | 0.42 ms / 22.8 MiB | **18.9x** |
| `dense-dag-500-5k` | 500 / 5,000 | 11.57 ms / 2.96 MiB | 11.61 ms / 0 allocs | 9.71 ms | 11.67 ms / 27.4 MiB | 12.74 ms / 30.2 MiB | 1094.83 ms / 99.1 MiB | **94.6x** |
| `cycle-100-800` | 100 / 800 | 8.88 ms / 2.38 MiB | 8.91 ms / 0 allocs | 7.67 ms | 8.92 ms / 26.1 MiB | 9.38 ms / 27.3 MiB | 118.89 ms / 41.4 MiB | **13.4x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-stress-time-dark.svg"><img src="charts/synthetic-stress-time.svg" width="800" alt="Synthetic Wide &amp; Stress: layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-stress-rss-dark.svg"><img src="charts/synthetic-stress-rss.svg" width="800" alt="Synthetic Wide &amp; Stress: peak memory"></picture>

## Large Models (layerd corpus)

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `gpt2-10` | 2,047 / 2,544 | 1.17 ms / 1.27 MiB | 1.16 ms / 0 allocs | 0.64 ms | 1.22 ms / 25.3 MiB | 1.49 ms / 25.8 MiB | 45.72 ms / 30.3 MiB | **39.2x** |
| `large-dataflow` | 11,695 / 13,652 | 7.51 ms / 5.49 MiB | 7.46 ms / 0 allocs | 4.74 ms | 7.60 ms / 31.7 MiB | 9.40 ms / 34.2 MiB | 1765.21 ms / 330.3 MiB | **235.1x** |
| `transformer-x64` | 31,590 / 39,363 | 21.64 ms / 16.28 MiB | 21.72 ms / 0 allocs | 9.16 ms | 21.86 ms / 47.0 MiB | 27.11 ms / 53.6 MiB | 18665.97 ms / 2187.2 MiB | **862.7x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/large-models-time-dark.svg"><img src="charts/large-models-time.svg" width="800" alt="Large Models (layerd corpus): layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/large-models-rss-dark.svg"><img src="charts/large-models-rss.svg" width="800" alt="Large Models (layerd corpus): peak memory"></picture>

## Scale Ladder (100k)

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `chain-100k` | 100,000 / 99,999 | 15.23 ms / 23.18 MiB | 16.13 ms / 0 allocs | 8.20 ms | 16.05 ms / 66.4 MiB | 30.89 ms / 87.7 MiB | 430.90 ms / 189.7 MiB | **28.3x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/scale-ladder-time-dark.svg"><img src="charts/scale-ladder-time.svg" width="800" alt="Scale Ladder (100k): layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/scale-ladder-rss-dark.svg"><img src="charts/scale-ladder-rss.svg" width="800" alt="Scale Ladder (100k): peak memory"></picture>

