# Stratum Benchmarks

- **Methodology**: median of `5` rounds, each `warmups=3` and up to `iters=15` in its own process; engines take turns. Runs timed from Python stop after `10` s.
- **Platform**: `Linux x86_64`, 11th Gen Intel(R) Core(TM) i5-11300H @ 3.10GHz, Python `3.14.10`
- **Without Python in between**: [native/results.json](native/results.json) races the Stratum core against `layerd` (Rust), `elkjs` and `dagre` directly.
- **Same methods everywhere**: network simplex layering, Brandes-Koepf placement, orthogonal edges. These are py-layerd's defaults. The fast settings column is Stratum's own default (longest path, simple placement), which does less work and is not used for any speedup.
- **Stratum build**: Blood `0.0.23` (`--opt 3`, `cdylib`)
- **py-layerd comparator**: `available (Rust --release)`

## Synthetic Regular

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `chain-64` | 64 / 63 | 0.01 ms / 0.01 MiB | 0.01 ms / 0 allocs | 0.01 ms | 0.03 ms / 32.8 MiB | 0.03 ms / 32.8 MiB | 0.23 ms / 32.8 MiB | **17.3x** |
| `chain-1k` | 1,000 / 999 | 0.19 ms / 0.23 MiB | 0.19 ms / 0 allocs | 0.12 ms | 0.22 ms / 32.8 MiB | 0.32 ms / 32.8 MiB | 3.31 ms / 32.8 MiB | **17.5x** |
| `tree-1023` | 1,023 / 1,022 | 0.23 ms / 0.20 MiB | 0.20 ms / 0 allocs | 0.15 ms | 0.23 ms / 32.8 MiB | 0.34 ms / 32.8 MiB | 4.66 ms / 32.8 MiB | **20.5x** |
| `grid-32x32` | 1,024 / 1,984 | 0.28 ms / 0.22 MiB | 0.28 ms / 0 allocs | 0.20 ms | 0.31 ms / 32.8 MiB | 0.47 ms / 32.8 MiB | 8.18 ms / 32.8 MiB | **28.9x** |
| `layered-10k` | 10,000 / 19,996 | 3.27 ms / 4.00 MiB | 3.22 ms / 0 allocs | 2.06 ms | 3.41 ms / 32.8 MiB | 5.30 ms / 32.8 MiB | 334.34 ms / 66.4 MiB | **102.3x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-regular-time-dark.svg"><img src="charts/synthetic-regular-time.svg" width="800" alt="Synthetic Regular: layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-regular-rss-dark.svg"><img src="charts/synthetic-regular-rss.svg" width="800" alt="Synthetic Regular: peak memory"></picture>

## Synthetic Wide & Stress

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `bipartite-32x32` | 64 / 1,024 | 0.68 ms / 0.04 MiB | 0.68 ms / 0 allocs | 0.66 ms | 0.74 ms / 32.8 MiB | 0.82 ms / 32.8 MiB | 0.68 ms / 32.8 MiB | **1.0x** |
| `fanout-1-100-1` | 102 / 200 | 0.03 ms / 0.03 MiB | 0.04 ms / 0 allocs | 0.03 ms | 0.05 ms / 32.8 MiB | 0.07 ms / 32.8 MiB | 0.43 ms / 32.8 MiB | **13.2x** |
| `dense-dag-500-5k` | 500 / 5,000 | 9.01 ms / 2.59 MiB | 8.90 ms / 0 allocs | 7.24 ms | 9.04 ms / 32.8 MiB | 9.81 ms / 32.8 MiB | 1143.76 ms / 98.9 MiB | **126.9x** |
| `cycle-100-800` | 100 / 800 | 6.65 ms / 2.38 MiB | 6.65 ms / 0 allocs | 5.24 ms | 6.75 ms / 32.8 MiB | 7.13 ms / 32.8 MiB | 125.25 ms / 39.7 MiB | **18.8x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-stress-time-dark.svg"><img src="charts/synthetic-stress-time.svg" width="800" alt="Synthetic Wide &amp; Stress: layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-stress-rss-dark.svg"><img src="charts/synthetic-stress-rss.svg" width="800" alt="Synthetic Wide &amp; Stress: peak memory"></picture>

## Large Models (layerd corpus)

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `gpt2-10` | 2,047 / 2,544 | 0.98 ms / 0.88 MiB | 0.98 ms / 0 allocs | 0.60 ms | 1.02 ms / 32.8 MiB | 1.39 ms / 32.8 MiB | 47.46 ms / 32.8 MiB | **48.3x** |
| `large-dataflow` | 11,695 / 13,652 | 6.58 ms / 3.69 MiB | 6.53 ms / 0 allocs | 4.71 ms | 6.60 ms / 32.8 MiB | 8.38 ms / 32.8 MiB | 1828.40 ms / 330.3 MiB | **277.8x** |
| `transformer-x64` | 31,590 / 39,363 | 11.87 ms / 10.46 MiB | 11.75 ms / 0 allocs | 7.61 ms | 12.36 ms / 40.0 MiB | 17.16 ms / 45.5 MiB | 19705.75 ms / 2187.2 MiB | **1660.0x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/large-models-time-dark.svg"><img src="charts/large-models-time.svg" width="800" alt="Large Models (layerd corpus): layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/large-models-rss-dark.svg"><img src="charts/large-models-rss.svg" width="800" alt="Large Models (layerd corpus): peak memory"></picture>

## Scale Ladder (100k)

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `chain-100k` | 100,000 / 99,999 | 20.41 ms / 22.41 MiB | 20.28 ms / 0 allocs | 12.05 ms | 21.09 ms / 61.7 MiB | 37.06 ms / 83.1 MiB | 447.09 ms / 186.2 MiB | **21.9x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/scale-ladder-time-dark.svg"><img src="charts/scale-ladder-time.svg" width="800" alt="Scale Ladder (100k): layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/scale-ladder-rss-dark.svg"><img src="charts/scale-ladder-rss.svg" width="800" alt="Scale Ladder (100k): peak memory"></picture>

