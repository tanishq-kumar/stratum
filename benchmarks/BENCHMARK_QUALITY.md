# Stratum Layout Quality & Speed Pareto Benchmark

Compares exact geometric layout quality (**node overlaps**, **edge crossings**, **total edge length**, **bounding-box area**) alongside **median wall-time** across **Stratum (Network Simplex + Brandes-Kopf)**, **Stratum (Longest-Path + Simple)**, **`py-layerd` (Rust)**, **`elkjs`**, and **`dagre`**.

| Fixture (n / e) | Engine | Overlaps | Edge Crossings | Edge Length (kpx) | Area (kpx²) | Median Time (ms) |
|---|---|---:|---:|---:|---:|---:|
| `pipeline-24` (24 / 30) | **Stratum (NS + BK)** | 0 | 0 | 7.07 | 322.4 | 0.082 |
| `pipeline-24` (24 / 30) | **Stratum (LP + Simple)** | 0 | 0 | 6.80 | 192.2 | 0.050 |
| `pipeline-24` (24 / 30) | **py-layerd (Rust)** | 0 | 0 | 6.89 | 229.4 | 0.208 |
| `pipeline-24` (24 / 30) | **elkjs** | 0 | 0 | 6.74 | 207.7 | 19.018 |
| `pipeline-24` (24 / 30) | **dagre** | 0 | 0 | 6.82 | 443.3 | 11.217 |
| `tree-63` (63 / 62) | **Stratum (NS + BK)** | 0 | 0 | 10.36 | 1124.7 | 0.103 |
| `tree-63` (63 / 62) | **Stratum (LP + Simple)** | 0 | 0 | 15.03 | 1124.7 | 0.093 |
| `tree-63` (63 / 62) | **py-layerd (Rust)** | 0 | 0 | 10.42 | 1124.7 | 0.304 |
| `tree-63` (63 / 62) | **elkjs** | 0 | 0 | 9.99 | 1124.7 | 24.100 |
| `tree-63` (63 / 62) | **dagre** | 0 | 0 | 8.70 | 1124.7 | 13.010 |
| `grid-8x8` (64 / 112) | **Stratum (NS + BK)** | 0 | 0 | 12.99 | 526.7 | 0.148 |
| `grid-8x8` (64 / 112) | **Stratum (LP + Simple)** | 0 | 0 | 12.99 | 526.7 | 0.116 |
| `grid-8x8` (64 / 112) | **py-layerd (Rust)** | 0 | 0 | 12.99 | 526.7 | 0.346 |
| `grid-8x8` (64 / 112) | **elkjs** | 0 | 0 | 12.23 | 526.7 | 32.667 |
| `grid-8x8` (64 / 112) | **dagre** | 0 | 0 | 11.62 | 526.7 | 30.898 |
| `bipartite-10x10` (20 / 40) | **Stratum (NS + BK)** | 0 | 148 | 7.25 | 78.7 | 0.070 |
| `bipartite-10x10` (20 / 40) | **Stratum (LP + Simple)** | 0 | 148 | 6.72 | 68.1 | 0.062 |
| `bipartite-10x10` (20 / 40) | **py-layerd (Rust)** | 0 | 150 | 7.50 | 83.0 | 0.196 |
| `bipartite-10x10` (20 / 40) | **elkjs** | 0 | 148 | 16.42 | 206.8 | 25.154 |
| `bipartite-10x10` (20 / 40) | **dagre** | 0 | 172 | 10.15 | 133.5 | 10.172 |
| `dag-99-220` (99 / 220) | **Stratum (NS + BK)** | 0 | 649 | 98.98 | 4625.4 | 0.566 |
| `dag-99-220` (99 / 220) | **Stratum (LP + Simple)** | 0 | 778 | 82.83 | 1745.8 | 0.550 |
| `dag-99-220` (99 / 220) | **py-layerd (Rust)** | 0 | 652 | 101.68 | 3339.1 | 3.885 |
| `dag-99-220` (99 / 220) | **elkjs** | 0 | 547 | 116.33 | 4900.2 | 94.168 |
| `dag-99-220` (99 / 220) | **dagre** | 0 | 608 | 120.44 | 6323.8 | 110.621 |
