# Stratum Layout Quality & Speed Pareto Benchmark

Compares exact geometric layout quality (**node overlaps**, **edge crossings**, **total edge length**, **bounding-box area**) alongside **median wall-time** across **Stratum (Network Simplex + Brandes-Kopf)**, **Stratum (Longest-Path + Simple)**, **`py-layerd` (Rust)**, **`elkjs`**, and **`dagre`**.

| Fixture (n / e) | Engine | Overlaps | Edge Crossings | Edge Length (kpx) | Area (kpx²) | Median Time (ms) |
|---|---|---:|---:|---:|---:|---:|
| `pipeline-24` (24 / 30) | **Stratum (NS + BK)** | 0 | 0 | 7.13 | 322.4 | 0.062 |
| `pipeline-24` (24 / 30) | **Stratum (LP + Simple)** | 0 | 0 | 7.08 | 192.2 | 0.051 |
| `pipeline-24` (24 / 30) | **py-layerd (Rust)** | 0 | 0 | 6.89 | 229.4 | 0.184 |
| `pipeline-24` (24 / 30) | **elkjs** | 0 | 0 | 6.74 | 207.7 | 17.072 |
| `pipeline-24` (24 / 30) | **dagre** | 0 | 0 | 6.82 | 443.3 | 12.464 |
| `tree-63` (63 / 62) | **Stratum (NS + BK)** | 0 | 0 | 10.36 | 1124.7 | 0.106 |
| `tree-63` (63 / 62) | **Stratum (LP + Simple)** | 0 | 0 | 15.03 | 1124.7 | 0.087 |
| `tree-63` (63 / 62) | **py-layerd (Rust)** | 0 | 0 | 10.42 | 1124.7 | 0.300 |
| `tree-63` (63 / 62) | **elkjs** | 0 | 0 | 9.99 | 1124.7 | 26.691 |
| `tree-63` (63 / 62) | **dagre** | 0 | 0 | 8.70 | 1124.7 | 12.628 |
| `grid-8x8` (64 / 112) | **Stratum (NS + BK)** | 0 | 0 | 12.99 | 526.7 | 0.137 |
| `grid-8x8` (64 / 112) | **Stratum (LP + Simple)** | 0 | 0 | 12.99 | 526.7 | 0.124 |
| `grid-8x8` (64 / 112) | **py-layerd (Rust)** | 0 | 0 | 12.99 | 526.7 | 0.347 |
| `grid-8x8` (64 / 112) | **elkjs** | 0 | 0 | 12.23 | 526.7 | 24.407 |
| `grid-8x8` (64 / 112) | **dagre** | 0 | 0 | 11.62 | 526.7 | 28.901 |
| `bipartite-10x10` (20 / 40) | **Stratum (NS + BK)** | 0 | 148 | 7.25 | 78.7 | 0.080 |
| `bipartite-10x10` (20 / 40) | **Stratum (LP + Simple)** | 0 | 148 | 6.72 | 68.1 | 0.069 |
| `bipartite-10x10` (20 / 40) | **py-layerd (Rust)** | 0 | 150 | 7.50 | 83.0 | 0.197 |
| `bipartite-10x10` (20 / 40) | **elkjs** | 0 | 148 | 16.42 | 206.8 | 23.290 |
| `bipartite-10x10` (20 / 40) | **dagre** | 0 | 172 | 10.15 | 133.5 | 11.014 |
| `dag-99-220` (99 / 220) | **Stratum (NS + BK)** | 0 | 542 | 96.02 | 3477.4 | 0.697 |
| `dag-99-220` (99 / 220) | **Stratum (LP + Simple)** | 0 | 743 | 98.33 | 1802.7 | 0.722 |
| `dag-99-220` (99 / 220) | **py-layerd (Rust)** | 0 | 652 | 101.68 | 3339.1 | 3.783 |
| `dag-99-220` (99 / 220) | **elkjs** | 0 | 547 | 116.33 | 4900.2 | 86.604 |
| `dag-99-220` (99 / 220) | **dagre** | 0 | 608 | 120.44 | 6323.8 | 105.869 |
