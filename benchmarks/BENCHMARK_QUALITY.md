# Stratum Layout Quality & Speed Pareto Benchmark

Compares exact geometric layout quality (**node overlaps**, **edge crossings**, **total edge length**, **bounding-box area**) alongside **median wall-time** across **Stratum (Network Simplex + Brandes-Kopf)**, **Stratum (Longest-Path + Simple)**, **`py-layerd` (Rust)**, **`elkjs`**, and **`dagre`**.

| Fixture (n / e) | Engine | Overlaps | Edge Crossings | Edge Length (kpx) | Area (kpx²) | Median Time (ms) |
|---|---|---:|---:|---:|---:|---:|
| `pipeline-24` (24 / 30) | **Stratum (NS + BK)** | 0 | 0 | 7.13 | 322.4 | 0.070 |
| `pipeline-24` (24 / 30) | **Stratum (LP + Simple)** | 0 | 0 | 7.08 | 192.2 | 0.052 |
| `pipeline-24` (24 / 30) | **py-layerd (Rust)** | 0 | 0 | 6.89 | 229.4 | 0.317 |
| `pipeline-24` (24 / 30) | **elkjs** | 0 | 0 | 6.74 | 207.7 | 20.152 |
| `pipeline-24` (24 / 30) | **dagre** | 0 | 0 | 6.82 | 443.3 | 6.971 |
| `tree-63` (63 / 62) | **Stratum (NS + BK)** | 0 | 0 | 10.36 | 1124.7 | 0.109 |
| `tree-63` (63 / 62) | **Stratum (LP + Simple)** | 0 | 0 | 15.03 | 1124.7 | 0.096 |
| `tree-63` (63 / 62) | **py-layerd (Rust)** | 0 | 0 | 10.42 | 1124.7 | 0.323 |
| `tree-63` (63 / 62) | **elkjs** | 0 | 0 | 9.99 | 1124.7 | 26.430 |
| `tree-63` (63 / 62) | **dagre** | 0 | 0 | 8.70 | 1124.7 | 10.015 |
| `grid-8x8` (64 / 112) | **Stratum (NS + BK)** | 0 | 0 | 12.99 | 526.7 | 0.140 |
| `grid-8x8` (64 / 112) | **Stratum (LP + Simple)** | 0 | 0 | 12.99 | 526.7 | 0.130 |
| `grid-8x8` (64 / 112) | **py-layerd (Rust)** | 0 | 0 | 12.99 | 526.7 | 0.347 |
| `grid-8x8` (64 / 112) | **elkjs** | 0 | 0 | 12.23 | 526.7 | 28.500 |
| `grid-8x8` (64 / 112) | **dagre** | 0 | 0 | 11.62 | 526.7 | 23.412 |
| `bipartite-10x10` (20 / 40) | **Stratum (NS + BK)** | 0 | 148 | 7.25 | 78.7 | 0.075 |
| `bipartite-10x10` (20 / 40) | **Stratum (LP + Simple)** | 0 | 148 | 6.72 | 68.1 | 0.068 |
| `bipartite-10x10` (20 / 40) | **py-layerd (Rust)** | 0 | 150 | 7.50 | 83.0 | 0.216 |
| `bipartite-10x10` (20 / 40) | **elkjs** | 0 | 148 | 16.42 | 206.8 | 24.453 |
| `bipartite-10x10` (20 / 40) | **dagre** | 0 | 183 | 9.57 | 131.7 | 6.048 |
| `dag-99-220` (99 / 220) | **Stratum (NS + BK)** | 0 | 542 | 96.02 | 3477.4 | 0.795 |
| `dag-99-220` (99 / 220) | **Stratum (LP + Simple)** | 0 | 743 | 98.33 | 1802.7 | 0.813 |
| `dag-99-220` (99 / 220) | **py-layerd (Rust)** | 0 | 652 | 101.68 | 3339.1 | 3.849 |
| `dag-99-220` (99 / 220) | **elkjs** | 0 | 547 | 116.33 | 4900.2 | 96.026 |
| `dag-99-220` (99 / 220) | **dagre** | 0 | 608 | 120.44 | 6323.8 | 56.633 |

## 24 random graphs

About 100 nodes and 220 edges each. The columns are medians, except for overlaps, which are the total.

| Engine | Overlaps | Edge Crossings | Crossings vs `elkjs` | Fewer / more than `elkjs` | Edge Length (kpx) | Area (kpx²) |
|---|---:|---:|---:|---:|---:|---:|
| **Stratum (NS + BK)** | 0 | 490 | +0% | 12 / 12 | 93.51 | 3946.3 |
| **Stratum (LP + Simple)** | 0 | 620 | +23% | 0 / 24 | 89.88 | 1643.9 |
| **elkjs** | 0 | 493 | – | – | 125.33 | 5557.9 |
| **dagre** | 0 | 532 | +7% | 4 / 20 | 131.38 | 5755.7 |
