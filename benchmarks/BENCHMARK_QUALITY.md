# Stratum Layout Quality & Speed Pareto Benchmark

Compares exact geometric layout quality (**node overlaps**, **edge crossings**, **total edge length**, **bounding-box area**) alongside **median wall-time** across **Stratum (Network Simplex + Brandes-Kopf)**, **Stratum (Longest-Path + Simple)**, **`py-layerd` (Rust)**, **`elkjs`**, and **`dagre`**.

| Fixture (n / e) | Engine | Overlaps | Edge Crossings | Edge Length (kpx) | Area (kpx²) | Median Time (ms) |
|---|---|---:|---:|---:|---:|---:|
| `pipeline-24` (24 / 30) | **Stratum (NS + BK)** | 0 | 0 | 7.07 | 322.4 | 0.086 |
| `pipeline-24` (24 / 30) | **Stratum (LP + Simple)** | 0 | 0 | 6.80 | 192.2 | 0.067 |
| `pipeline-24` (24 / 30) | **py-layerd (Rust)** | 0 | 0 | 6.89 | 229.4 | 0.186 |
| `pipeline-24` (24 / 30) | **elkjs** | 0 | 0 | 6.74 | 207.7 | 23.806 |
| `pipeline-24` (24 / 30) | **dagre** | 0 | 0 | 6.82 | 443.3 | 14.910 |
| `tree-63` (63 / 62) | **Stratum (NS + BK)** | 0 | 0 | 10.36 | 1124.7 | 0.219 |
| `tree-63` (63 / 62) | **Stratum (LP + Simple)** | 0 | 0 | 15.03 | 1124.7 | 0.094 |
| `tree-63` (63 / 62) | **py-layerd (Rust)** | 0 | 0 | 10.42 | 1124.7 | 0.321 |
| `tree-63` (63 / 62) | **elkjs** | 0 | 0 | 9.99 | 1124.7 | 30.519 |
| `tree-63` (63 / 62) | **dagre** | 0 | 0 | 8.70 | 1124.7 | 18.307 |
| `grid-8x8` (64 / 112) | **Stratum (NS + BK)** | 0 | 0 | 12.99 | 526.7 | 0.134 |
| `grid-8x8` (64 / 112) | **Stratum (LP + Simple)** | 0 | 0 | 12.99 | 526.7 | 0.122 |
| `grid-8x8` (64 / 112) | **py-layerd (Rust)** | 0 | 0 | 12.99 | 526.7 | 0.394 |
| `grid-8x8` (64 / 112) | **elkjs** | 0 | 0 | 12.23 | 526.7 | 36.554 |
| `grid-8x8` (64 / 112) | **dagre** | 0 | 0 | 11.62 | 526.7 | 65.966 |
| `bipartite-10x10` (20 / 40) | **Stratum (NS + BK)** | 0 | 148 | 7.25 | 78.7 | 0.147 |
| `bipartite-10x10` (20 / 40) | **Stratum (LP + Simple)** | 0 | 148 | 6.72 | 68.1 | 0.104 |
| `bipartite-10x10` (20 / 40) | **py-layerd (Rust)** | 0 | 150 | 7.50 | 83.0 | 0.340 |
| `bipartite-10x10` (20 / 40) | **elkjs** | 0 | 148 | 16.42 | 206.8 | 38.630 |
| `bipartite-10x10` (20 / 40) | **dagre** | 0 | 172 | 10.15 | 133.5 | 16.958 |
| `dag-100-220` (100 / 220) | **Stratum (NS + BK)** | 0 | 547 | 90.67 | 4117.8 | 1.044 |
| `dag-100-220` (100 / 220) | **Stratum (LP + Simple)** | 0 | 745 | 83.14 | 1793.2 | 1.104 |
| `dag-100-220` (100 / 220) | **py-layerd (Rust)** | 4950 | 0 | 0.00 | 3.0 | 4.868 |
| `dag-100-220` (100 / 220) | **elkjs** | 0 | 547 | 116.33 | 5105.3 | 158.272 |
| `dag-100-220` (100 / 220) | **dagre** | 0 | 612 | 120.56 | 6411.5 | 155.049 |
