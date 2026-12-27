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
| `chain-64` | 64 / 63 | 0.01 ms / 0.02 MiB | 0.01 ms / 0 allocs | 0.01 ms | 0.03 ms / 22.9 MiB | 0.03 ms / 22.9 MiB | 0.23 ms / 22.5 MiB | **18.8x** |
| `chain-1k` | 1,000 / 999 | 0.17 ms / 0.23 MiB | 0.17 ms / 0 allocs | 0.09 ms | 0.20 ms / 23.7 MiB | 0.31 ms / 23.8 MiB | 3.16 ms / 23.9 MiB | **18.1x** |
| `tree-1023` | 1,023 / 1,022 | 0.17 ms / 0.21 MiB | 0.17 ms / 0 allocs | 0.10 ms | 0.20 ms / 23.6 MiB | 0.31 ms / 23.7 MiB | 4.62 ms / 24.3 MiB | **27.0x** |
| `grid-32x32` | 1,024 / 1,984 | 0.25 ms / 0.23 MiB | 0.25 ms / 0 allocs | 0.16 ms | 0.28 ms / 23.9 MiB | 0.46 ms / 24.2 MiB | 8.17 ms / 24.3 MiB | **32.3x** |
| `layered-10k` | 10,000 / 19,996 | 3.93 ms / 4.46 MiB | 3.99 ms / 0 allocs | 2.60 ms | 4.18 ms / 30.1 MiB | 6.53 ms / 35.4 MiB | 328.49 ms / 67.4 MiB | **83.5x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-regular-time-dark.svg"><img src="charts/synthetic-regular-time.svg" width="800" alt="Synthetic Regular: layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-regular-rss-dark.svg"><img src="charts/synthetic-regular-rss.svg" width="800" alt="Synthetic Regular: peak memory"></picture>

## Synthetic Wide & Stress

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `bipartite-32x32` | 64 / 1,024 | 0.07 ms / 0.04 MiB | 0.07 ms / 0 allocs | 0.06 ms | 0.20 ms / 23.5 MiB | 0.28 ms / 23.6 MiB | 0.67 ms / 23.3 MiB | **9.3x** |
| `fanout-1-100-1` | 102 / 200 | 0.02 ms / 0.03 MiB | 0.02 ms / 0 allocs | 0.01 ms | 0.10 ms / 23.3 MiB | 0.12 ms / 23.3 MiB | 0.43 ms / 22.9 MiB | **21.3x** |
| `dense-dag-500-5k` | 500 / 5,000 | 12.13 ms / 2.96 MiB | 12.12 ms / 0 allocs | 9.96 ms | 12.23 ms / 27.1 MiB | 13.34 ms / 30.0 MiB | 1107.21 ms / 99.0 MiB | **91.3x** |
| `cycle-100-800` | 100 / 800 | 9.29 ms / 2.39 MiB | 9.31 ms / 0 allocs | 7.82 ms | 9.37 ms / 25.8 MiB | 9.82 ms / 26.9 MiB | 122.11 ms / 42.4 MiB | **13.1x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-stress-time-dark.svg"><img src="charts/synthetic-stress-time.svg" width="800" alt="Synthetic Wide &amp; Stress: layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/synthetic-stress-rss-dark.svg"><img src="charts/synthetic-stress-rss.svg" width="800" alt="Synthetic Wide &amp; Stress: peak memory"></picture>

## Large Models (layerd corpus)

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `gpt2-10` | 2,047 / 2,544 | 1.34 ms / 1.28 MiB | 1.34 ms / 0 allocs | 0.70 ms | 1.39 ms / 25.1 MiB | 1.67 ms / 25.4 MiB | 46.00 ms / 30.5 MiB | **34.3x** |
| `large-dataflow` | 11,695 / 13,652 | 8.30 ms / 5.75 MiB | 8.23 ms / 0 allocs | 5.10 ms | 8.37 ms / 31.7 MiB | 10.19 ms / 34.3 MiB | 1773.80 ms / 330.4 MiB | **213.8x** |
| `transformer-x64` | 31,590 / 39,363 | 23.25 ms / 16.98 MiB | 23.33 ms / 0 allocs | 9.65 ms | 23.77 ms / 47.0 MiB | 29.15 ms / 53.7 MiB | 18982.69 ms / 2187.1 MiB | **816.6x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/large-models-time-dark.svg"><img src="charts/large-models-time.svg" width="800" alt="Large Models (layerd corpus): layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/large-models-rss-dark.svg"><img src="charts/large-models-rss.svg" width="800" alt="Large Models (layerd corpus): peak memory"></picture>

## Scale Ladder (100k)

| Fixture | Nodes / Edges | Stratum Blood (ms / algo MiB) | Stratum Blood Reuse (ms / allocs) | Stratum Blood, fast settings (ms) | Stratum Py Zero-Copy (ms / RSS) | Stratum Python (ms / RSS) | py-layerd Rust (ms / RSS) | Speedup (Blood vs py-layerd) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `chain-100k` | 100,000 / 99,999 | 19.35 ms / 23.18 MiB | 19.01 ms / 0 allocs | 9.60 ms | 20.04 ms / 66.0 MiB | 35.91 ms / 87.4 MiB | 460.63 ms / 189.7 MiB | **23.8x** |

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/scale-ladder-time-dark.svg"><img src="charts/scale-ladder-time.svg" width="800" alt="Scale Ladder (100k): layout time"></picture>

<picture><source media="(prefers-color-scheme: dark)" srcset="charts/scale-ladder-rss-dark.svg"><img src="charts/scale-ladder-rss.svg" width="800" alt="Scale Ladder (100k): peak memory"></picture>

