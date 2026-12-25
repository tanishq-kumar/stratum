//! Times `layerd::layout` called directly from Rust, on its default options.
//! Usage: layerd-native-bench <graph.txt> <warmups> <iters>
//! A graph that takes over 4 s is laid out once.

use std::time::Instant;

use layerd::{
    graph::{LGraph, port::PortSide},
    math::Vec2,
};

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let text = std::fs::read_to_string(&args[0]).expect("graph file");
    let warmups: usize = args[1].parse().expect("warmups");
    let iters: usize = args[2].parse().expect("iters");
    let nums: Vec<f64> = text
        .split_whitespace()
        .map(|t| t.parse().expect("number"))
        .collect();
    let (n, m) = (nums[0] as usize, nums[1] as usize);
    let (sizes, edges) = nums[2..2 + 2 * (n + m)].split_at(2 * n);

    let run = || {
        let mut graph = LGraph::new();
        let ports: Vec<_> = sizes
            .chunks(2)
            .map(|s| {
                let node = graph.add_node(Vec2::new(s[0], s[1]));
                (
                    graph.add_port(node, PortSide::West),
                    graph.add_port(node, PortSide::East),
                )
            })
            .collect();
        for e in edges.chunks(2) {
            graph.add_edge(ports[e[0] as usize].1, ports[e[1] as usize].0);
        }
        let start = Instant::now();
        layerd::layout(&mut graph);
        start.elapsed().as_nanos()
    };

    let budget = 4_000_000_000;
    let first = run();
    let mut times = vec![first];
    if first < budget {
        for _ in 1..warmups {
            run();
        }
        times.clear();
        while times.len() < iters && (times.is_empty() || times.iter().sum::<u128>() < budget) {
            times.push(run());
        }
    }
    println!("{{\"times_ns\":{times:?}}}");
}
