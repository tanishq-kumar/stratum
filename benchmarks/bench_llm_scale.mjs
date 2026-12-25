#!/usr/bin/env node
/**
 * Modern LLM-Scale WebAssembly Benchmark for Stratum:
 *   - moe-8x4           (~3.3k nodes / ~5.5k edges)  — MoE slice vs elkjs & dagre
 *   - gpt3-96L          (~48k nodes  / ~65k edges)   — 96-layer dense GPT-3 compute graph
 *   - moe-8x64          (~53k nodes  / ~88k edges)   — 64-layer x 8-expert DeepSeek/Mixtral MoE
 *   - gpt3-96L-compound (~48k nodes, 96 containers)  — hierarchical collapsible block layout
 *   - llm-128L-100k     (~102k nodes / ~140k edges)  — 128-layer mega-LLM compute graph
 *
 * Measures median wall-time (ms) and peak WASM linear memory (MiB).
 *
 * Usage:
 *   node benchmarks/bench_llm_scale.mjs
 */

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), "..");
const JS_BENCH_DIR = "/tmp/stratum-js-bench";

const WARMUPS = 1;
const ITERS = 3;
const TIMEOUT_MS = 15000;
// Same methods for every engine. elkjs and dagre use these by default; Stratum has faster defaults.
const STRATUM_SAME = { layering: "network_simplex", nodePlacement: "brandes_koepf" };

function median(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[m - 1] + s[m]) / 2 : s[m];
}

function fmtMs(v) {
  if (v == null || !Number.isFinite(v)) return "n/a";
  return v < 1 ? `${v.toFixed(3)} ms` : `${v.toFixed(2)} ms`;
}

// ---------------------------------------------------------------------------
// Realistic Modern LLM Graph Generators
// ---------------------------------------------------------------------------

/**
 * Generates a realistic dense Transformer (GPT-3 / Llama style) with `numLayers` blocks
 * and `heads` parallel attention heads + FFN + residual skips.
 */
function makeDenseTransformer(numLayers, heads = 16, ffnSplits = 16, compound = false) {
  const nodes = [];
  const edges = [];
  const addNode = (id, parentId = null, w = 110, h = 36) => {
    const idx = nodes.length;
    nodes.push({ id, parentId, width: w, height: h });
    return idx;
  };
  const addEdge = (u, v) => edges.push([u, v]);

  let prevOut = addNode("embed_tok", null, 140, 44);
  const posEnc = addNode("embed_pos", null, 140, 44);
  const embSum = addNode("embed_add", null, 100, 36);
  addEdge(prevOut, embSum);
  addEdge(posEnc, embSum);
  prevOut = embSum;

  for (let l = 0; l < numLayers; l++) {
    const gid = compound ? `block_${l}` : null;
    if (compound) addNode(gid, null, 120, 60);

    const ln1 = addNode(`L${l}_ln1`, gid);
    addEdge(prevOut, ln1);

    const qkvSplit = addNode(`L${l}_qkv`, gid);
    addEdge(ln1, qkvSplit);

    const attnConcat = addNode(`L${l}_attn_concat`, gid);
    for (let h = 0; h < heads; h++) {
      // Realistic per-head ops: Q, K, V, RoPE_Q, RoPE_K, MatMul_QK, Scale, Mask, Softmax, MatMul_V (10 ops/head)
      const q = addNode(`L${l}_h${h}_q`, gid);
      const k = addNode(`L${l}_h${h}_k`, gid);
      const v = addNode(`L${l}_h${h}_v`, gid);
      const rq = addNode(`L${l}_h${h}_rq`, gid);
      const rk = addNode(`L${l}_h${h}_rk`, gid);
      const qk = addNode(`L${l}_h${h}_qk`, gid);
      const sc = addNode(`L${l}_h${h}_sc`, gid);
      const mk = addNode(`L${l}_h${h}_mk`, gid);
      const sm = addNode(`L${l}_h${h}_sm`, gid);
      const av = addNode(`L${l}_h${h}_av`, gid);

      addEdge(qkvSplit, q);
      addEdge(qkvSplit, k);
      addEdge(qkvSplit, v);
      addEdge(q, rq);
      addEdge(k, rk);
      addEdge(rq, qk);
      addEdge(rk, qk);
      addEdge(qk, sc);
      addEdge(sc, mk);
      addEdge(mk, sm);
      addEdge(sm, av);
      addEdge(v, av);
      addEdge(av, attnConcat);
    }

    const oProj = addNode(`L${l}_o_proj`, gid);
    addEdge(attnConcat, oProj);

    const res1 = addNode(`L${l}_res1`, gid);
    addEdge(prevOut, res1); // residual skip around attention
    addEdge(oProj, res1);

    const ln2 = addNode(`L${l}_ln2`, gid);
    addEdge(res1, ln2);

    const ffnMerge = addNode(`L${l}_ffn_merge`, gid);
    for (let s = 0; s < ffnSplits; s++) {
      // SwiGLU FFN shard: gate, up, silu, mul, down (5 ops/shard) + extra norm/bias/drop/cast/quant (5 ops) = 10 ops
      const g = addNode(`L${l}_f${s}_gate`, gid);
      const u = addNode(`L${l}_f${s}_up`, gid);
      const act = addNode(`L${l}_f${s}_silu`, gid);
      const mul = addNode(`L${l}_f${s}_mul`, gid);
      const dn = addNode(`L${l}_f${s}_down`, gid);
      addEdge(ln2, g);
      addEdge(ln2, u);
      addEdge(g, act);
      addEdge(act, mul);
      addEdge(u, mul);
      addEdge(mul, dn);
      addEdge(dn, ffnMerge);
    }

    const res2 = addNode(`L${l}_res2`, gid);
    addEdge(res1, res2); // residual skip around FFN
    addEdge(ffnMerge, res2);
    prevOut = res2;
  }

  const finalLn = addNode("final_ln", null, 120, 40);
  const lmHead = addNode("lm_head", null, 140, 44);
  addEdge(prevOut, finalLn);
  addEdge(finalLn, lmHead);

  return { nodes, edges, compound };
}

/**
 * Generates a Mixtral / DeepSeek-style Mixture-of-Experts Transformer:
 * `numLayers` layers x (`heads` attention heads + router -> `numExperts` parallel SwiGLU experts + shared expert -> combine).
 */
function makeMoETransformer(numLayers, numExperts = 8, heads = 12) {
  const nodes = [];
  const edges = [];
  const addNode = (id, w = 110, h = 36) => {
    const idx = nodes.length;
    nodes.push({ id, parentId: null, width: w, height: h });
    return idx;
  };
  const addEdge = (u, v) => edges.push([u, v]);

  let prevOut = addNode("embed_tok", 140, 44);

  for (let l = 0; l < numLayers; l++) {
    const ln1 = addNode(`L${l}_ln1`);
    addEdge(prevOut, ln1);

    const attnMerge = addNode(`L${l}_attn_merge`);
    for (let h = 0; h < heads; h++) {
      const q = addNode(`L${l}_h${h}_q`);
      const k = addNode(`L${l}_h${h}_k`);
      const v = addNode(`L${l}_h${h}_v`);
      const attn = addNode(`L${l}_h${h}_attn`);
      addEdge(ln1, q);
      addEdge(ln1, k);
      addEdge(ln1, v);
      addEdge(q, attn);
      addEdge(k, attn);
      addEdge(v, attn);
      addEdge(attn, attnMerge);
    }

    const res1 = addNode(`L${l}_res1`);
    addEdge(prevOut, res1);
    addEdge(attnMerge, res1);

    const ln2 = addNode(`L${l}_ln2`);
    addEdge(res1, ln2);

    // MoE Router: gate logits -> top-k -> softmax weights -> dispatch to 8 experts
    const routerGate = addNode(`L${l}_router_gate`);
    const topk = addNode(`L${l}_router_topk`);
    const weights = addNode(`L${l}_router_softmax`);
    const combine = addNode(`L${l}_moe_combine`);
    addEdge(ln2, routerGate);
    addEdge(routerGate, topk);
    addEdge(topk, weights);

    // 8 parallel routed experts (each with multi-stage SwiGLU + cross-connections)
    for (let ex = 0; ex < numExperts; ex++) {
      const disp = addNode(`L${l}_e${ex}_disp`);
      const w1 = addNode(`L${l}_e${ex}_w1`);
      const w3 = addNode(`L${l}_e${ex}_w3`);
      const silu = addNode(`L${l}_e${ex}_silu`);
      const mul = addNode(`L${l}_e${ex}_mul`);
      const w2 = addNode(`L${l}_e${ex}_w2`);
      const scale = addNode(`L${l}_e${ex}_scale`);
      addEdge(ln2, disp);
      addEdge(topk, disp);
      addEdge(disp, w1);
      addEdge(disp, w3);
      addEdge(w1, silu);
      addEdge(silu, mul);
      addEdge(w3, mul);
      addEdge(mul, w2);
      addEdge(w2, scale);
      addEdge(weights, scale);
      addEdge(scale, combine);
    }

    // DeepSeek-style always-on shared expert
    const sh1 = addNode(`L${l}_shared_up`);
    const shAct = addNode(`L${l}_shared_silu`);
    const sh2 = addNode(`L${l}_shared_down`);
    addEdge(ln2, sh1);
    addEdge(sh1, shAct);
    addEdge(shAct, sh2);
    addEdge(sh2, combine);

    const res2 = addNode(`L${l}_res2`);
    addEdge(res1, res2);
    addEdge(combine, res2);
    prevOut = res2;
  }

  const head = addNode("lm_head", 140, 44);
  addEdge(prevOut, head);
  return { nodes, edges, compound: false };
}

function makeMonorepo(tiers, perTier) {
  const n = tiers * perTier;
  const maxEdges = n * 3;
  const widths = new Float64Array(n).fill(140);
  const heights = new Float64Array(n).fill(32);
  const src = new Uint32Array(maxEdges);
  const tgt = new Uint32Array(maxEdges);
  let ei = 0;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed;
  };
  for (let t = 0; t < tiers - 1; t++) {
    for (let k = 0; k < perTier; k++) {
      const u = t * perTier + k;
      src[ei] = u;
      tgt[ei] = (t + 1) * perTier + (rand() % perTier);
      ei++;
      src[ei] = u;
      tgt[ei] = (t + 1) * perTier + ((k + 1) % perTier);
      ei++;
      if (t + 3 < tiers && (k & 1) === 0) {
        src[ei] = u;
        tgt[ei] = (t + 3) * perTier + (rand() % perTier);
        ei++;
      }
    }
  }
  return { flat: true, widths, heights, src: src.subarray(0, ei), tgt: tgt.subarray(0, ei), compound: false };
}

function makeDenseTransformerFlat(layers, heads, ffnShards) {
  const opsPerLayer = 6 + heads * 10 + ffnShards * 5;
  const n = 3 + layers * opsPerLayer + 2;
  const edgesPerLayer = 7 + heads * 13 + ffnShards * 7;
  const m = 2 + layers * edgesPerLayer + 2;
  const widths = new Float64Array(n).fill(110);
  const heights = new Float64Array(n).fill(36);
  const src = new Uint32Array(m);
  const tgt = new Uint32Array(m);
  let ni = 0;
  let ei = 0;
  const addN = () => ni++;
  const addE = (u, v) => {
    src[ei] = u;
    tgt[ei] = v;
    ei++;
  };

  let prev = addN();
  const pos = addN();
  const emb = addN();
  addE(prev, emb);
  addE(pos, emb);
  prev = emb;
  for (let l = 0; l < layers; l++) {
    const ln1 = addN();
    const qkv = addN();
    const concat = addN();
    addE(prev, ln1);
    addE(ln1, qkv);
    for (let h = 0; h < heads; h++) {
      const q = addN(), k = addN(), v = addN(), rq = addN(), rk = addN();
      const qk = addN(), sc = addN(), mk = addN(), sm = addN(), av = addN();
      addE(qkv, q); addE(qkv, k); addE(qkv, v); addE(q, rq); addE(k, rk);
      addE(rq, qk); addE(rk, qk); addE(qk, sc); addE(sc, mk); addE(mk, sm);
      addE(sm, av); addE(v, av); addE(av, concat);
    }
    const oProj = addN(), res1 = addN(), ln2 = addN(), ffnMerge = addN();
    addE(concat, oProj); addE(prev, res1); addE(oProj, res1); addE(res1, ln2);
    for (let s = 0; s < ffnShards; s++) {
      const g = addN(), u = addN(), act = addN(), mul = addN(), dn = addN();
      addE(ln2, g); addE(ln2, u); addE(g, act); addE(act, mul); addE(u, mul); addE(mul, dn); addE(dn, ffnMerge);
    }
    const res2 = addN();
    addE(res1, res2);
    addE(ffnMerge, res2);
    prev = res2;
  }
  const fln = addN();
  const head = addN();
  addE(prev, fln);
  addE(fln, head);
  return { flat: true, widths: widths.subarray(0, ni), heights: heights.subarray(0, ni), src: src.subarray(0, ei), tgt: tgt.subarray(0, ei), compound: false };
}

function makeMoEFlat(layers, experts, heads) {
  const opsPerLayer = 11 + heads * 4 + experts * 7;
  const n = 2 + layers * opsPerLayer;
  const edgesPerLayer = 13 + heads * 7 + experts * 11;
  const m = 1 + layers * edgesPerLayer;
  const widths = new Float64Array(n).fill(110);
  const heights = new Float64Array(n).fill(36);
  const src = new Uint32Array(m);
  const tgt = new Uint32Array(m);
  let ni = 0;
  let ei = 0;
  const addN = () => ni++;
  const addE = (u, v) => {
    src[ei] = u;
    tgt[ei] = v;
    ei++;
  };

  let prev = addN();
  for (let l = 0; l < layers; l++) {
    const ln1 = addN(), am = addN();
    addE(prev, ln1);
    for (let h = 0; h < heads; h++) {
      const q = addN(), k = addN(), v = addN(), a = addN();
      addE(ln1, q); addE(ln1, k); addE(ln1, v); addE(q, a); addE(k, a); addE(v, a); addE(a, am);
    }
    const res1 = addN(), ln2 = addN(), rg = addN(), tk = addN(), wt = addN(), cb = addN();
    addE(prev, res1); addE(am, res1); addE(res1, ln2); addE(ln2, rg); addE(rg, tk); addE(tk, wt);
    for (let ex = 0; ex < experts; ex++) {
      const d = addN(), w1 = addN(), w3 = addN(), si = addN(), mu = addN(), w2 = addN(), sc = addN();
      addE(ln2, d); addE(tk, d); addE(d, w1); addE(d, w3); addE(w1, si); addE(si, mu);
      addE(w3, mu); addE(mu, w2); addE(w2, sc); addE(wt, sc); addE(sc, cb);
    }
    const sh1 = addN(), sha = addN(), sh2 = addN(), res2 = addN();
    addE(ln2, sh1); addE(sh1, sha); addE(sha, sh2); addE(sh2, cb);
    addE(res1, res2); addE(cb, res2);
    prev = res2;
  }
  const head = addN();
  addE(prev, head);
  return { flat: true, widths: widths.subarray(0, ni), heights: heights.subarray(0, ni), src: src.subarray(0, ei), tgt: tgt.subarray(0, ei), compound: false };
}

function makeQwen4Flat() {
  // Qwen 4 (35B-A3B): 40 layers = 10 x (3 Gated DeltaNet + 1 QSA), PLE table, 256 routed + 1 shared expert, MTP taps (19,23,27,31,35)
  const layers = 40;
  const experts = 256;
  const heads = 16;
  const opsPerLayer = 20 + heads * 4 + experts * 7;
  const n = 16 + layers * opsPerLayer;
  const edgesPerLayer = 28 + heads * 7 + experts * 11;
  const m = 32 + layers * edgesPerLayer;
  const widths = new Float64Array(n).fill(110);
  const heights = new Float64Array(n).fill(36);
  const src = new Uint32Array(m);
  const tgt = new Uint32Array(m);
  let ni = 0;
  let ei = 0;
  const addN = () => ni++;
  const addE = (u, v) => {
    src[ei] = u;
    tgt[ei] = v;
    ei++;
  };

  let prev = addN();
  const pleTable = addN();
  const mtpTapLayers = new Set([19, 23, 27, 31, 35]);
  const mtpTaps = [];

  for (let l = 0; l < layers; l++) {
    const ln1 = addN();
    const pleLookup = addN();
    const pleAdd = addN();
    addE(prev, ln1);
    addE(pleTable, pleLookup);
    addE(ln1, pleAdd);
    addE(pleLookup, pleAdd);

    const attnOut = addN();
    const isQSA = (l + 1) % 4 === 0;
    if (isQSA) {
      const pool4 = addN(), scorer = addN(), top512 = addN();
      addE(pleAdd, pool4);
      addE(pool4, scorer);
      addE(scorer, top512);
      for (let h = 0; h < heads; h++) {
        const q = addN(), k = addN(), v = addN(), sa = addN();
        addE(pleAdd, q); addE(top512, k); addE(top512, v);
        addE(q, sa); addE(k, sa); addE(v, sa); addE(sa, attnOut);
      }
    } else {
      const stateIn = addN(), gate = addN(), deltaUpdate = addN();
      addE(pleAdd, stateIn); addE(pleAdd, gate); addE(stateIn, deltaUpdate); addE(gate, deltaUpdate);
      for (let h = 0; h < heads; h++) {
        const q = addN(), k = addN(), v = addN(), dn = addN();
        addE(pleAdd, q); addE(deltaUpdate, k); addE(deltaUpdate, v);
        addE(q, dn); addE(k, dn); addE(v, dn); addE(dn, attnOut);
      }
    }

    const res1 = addN(), ln2 = addN(), rg = addN(), tk = addN(), wt = addN(), cb = addN();
    addE(prev, res1); addE(attnOut, res1); addE(res1, ln2); addE(ln2, rg); addE(rg, tk); addE(tk, wt);

    for (let ex = 0; ex < experts; ex++) {
      const d = addN(), w1 = addN(), w3 = addN(), si = addN(), mu = addN(), w2 = addN(), sc = addN();
      addE(ln2, d); addE(tk, d); addE(d, w1); addE(d, w3); addE(w1, si); addE(si, mu);
      addE(w3, mu); addE(mu, w2); addE(w2, sc); addE(wt, sc); addE(sc, cb);
    }
    const sh1 = addN(), sha = addN(), sh2 = addN(), res2 = addN();
    addE(ln2, sh1); addE(sh1, sha); addE(sha, sh2); addE(sh2, cb);
    addE(res1, res2); addE(cb, res2);
    if (mtpTapLayers.has(l)) mtpTaps.push(res2);
    prev = res2;
  }

  const mtpFuse = addN(), mtpHead = addN(), lmHead = addN();
  for (const t of mtpTaps) addE(t, mtpFuse);
  addE(mtpFuse, mtpHead);
  addE(prev, lmHead);

  return { flat: true, widths: widths.subarray(0, ni), heights: heights.subarray(0, ni), src: src.subarray(0, ei), tgt: tgt.subarray(0, ei), compound: false };
}

function makeKimiK31ProFlat() {
  // Kimi K3 / K3.1 Pro (~2.8T params): 93 layers (1 dense + 92 LatentMoE), 69 KDA + 24 Gated MLA,
  // 96 heads, AttnRes block_size=12 cross-block residual skips, 896 routed + 2 shared experts
  const layers = 93;
  const experts = 896;
  const heads = 96;
  const opsPerLayer = 24 + heads * 4 + experts * 7;
  const n = 16 + layers * opsPerLayer;
  const edgesPerLayer = 32 + heads * 7 + experts * 11;
  const m = 64 + layers * edgesPerLayer;
  const widths = new Float64Array(n).fill(110);
  const heights = new Float64Array(n).fill(36);
  const src = new Uint32Array(m);
  const tgt = new Uint32Array(m);
  let ni = 0;
  let ei = 0;
  const addN = () => ni++;
  const addE = (u, v) => {
    src[ei] = u;
    tgt[ei] = v;
    ei++;
  };

  let prev = addN();
  let attnResAnchor = prev;

  for (let l = 0; l < layers; l++) {
    const ln1 = addN();
    addE(prev, ln1);

    const attnOut = addN();
    const isGatedMLA = l % 4 === 3;
    if (isGatedMLA) {
      const kvCompress = addN(), qCompress = addN(), gate = addN();
      addE(ln1, kvCompress); addE(ln1, qCompress); addE(ln1, gate);
      for (let h = 0; h < heads; h++) {
        const q = addN(), k = addN(), v = addN(), a = addN();
        addE(qCompress, q); addE(kvCompress, k); addE(kvCompress, v);
        addE(q, a); addE(k, a); addE(v, a); addE(a, attnOut);
      }
      addE(gate, attnOut);
    } else {
      const kdaState = addN(), kdaGate = addN();
      addE(ln1, kdaState); addE(ln1, kdaGate);
      for (let h = 0; h < heads; h++) {
        const q = addN(), k = addN(), v = addN(), a = addN();
        addE(kdaState, q); addE(kdaState, k); addE(kdaGate, v);
        addE(q, a); addE(k, a); addE(v, a); addE(a, attnOut);
      }
    }

    const res1 = addN(), ln2 = addN();
    addE(prev, res1); addE(attnOut, res1); addE(res1, ln2);

    let ffnOut;
    if (l === 0) {
      const dUp = addN(), dGate = addN(), dAct = addN(), dMul = addN(), dDown = addN();
      addE(ln2, dUp); addE(ln2, dGate); addE(dGate, dAct); addE(dAct, dMul); addE(dUp, dMul); addE(dMul, dDown);
      ffnOut = dDown;
    } else {
      const latDown = addN(), rg = addN(), tk = addN(), wt = addN(), cb = addN(), latUp = addN();
      addE(ln2, latDown); addE(latDown, rg); addE(rg, tk); addE(tk, wt);
      for (let ex = 0; ex < experts; ex++) {
        const d = addN(), w1 = addN(), w3 = addN(), si = addN(), mu = addN(), w2 = addN(), sc = addN();
        addE(latDown, d); addE(tk, d); addE(d, w1); addE(d, w3); addE(w1, si); addE(si, mu);
        addE(w3, mu); addE(mu, w2); addE(w2, sc); addE(wt, sc); addE(sc, cb);
      }
      for (let s = 0; s < 2; s++) {
        const sh1 = addN(), sha = addN(), sh2 = addN();
        addE(ln2, sh1); addE(sh1, sha); addE(sha, sh2); addE(sh2, cb);
      }
      addE(cb, latUp);
      ffnOut = latUp;
    }

    const res2 = addN();
    addE(res1, res2);
    addE(ffnOut, res2);
    if ((l + 1) % 12 === 0) {
      addE(attnResAnchor, res2);
      attnResAnchor = res2;
    }
    prev = res2;
  }

  const lmHead = addN();
  addE(prev, lmHead);
  return { flat: true, widths: widths.subarray(0, ni), heights: heights.subarray(0, ni), src: src.subarray(0, ei), tgt: tgt.subarray(0, ei), compound: false };
}

function buildFixtureExact(name) {
  if (name === "moe-8x4") return makeMoETransformer(24, 8, 12);
  if (name === "gpt3-96L") return makeDenseTransformer(96, 32, 36, false);
  if (name === "moe-8x64") return makeMoETransformer(64, 64, 32);
  if (name === "gpt3-96L-compound") return makeDenseTransformer(96, 32, 36, true);
  if (name === "llm-128L-100k") return makeDenseTransformer(128, 48, 64, false);
  if (name === "qwen4-35b-a3b") return makeQwen4Flat();
  if (name === "deepseek-r1-61x256") return makeMoEFlat(61, 256, 128);
  if (name === "qwen3-235b-94x128") return makeMoEFlat(94, 128, 64);
  if (name === "llama3-405b-126L") return makeDenseTransformerFlat(126, 128, 128);
  if (name === "kimi-k3-1-pro") return makeKimiK31ProFlat();
  if (name === "monorepo-500k") return makeMonorepo(100, 5000);
  if (name === "mega-transformer-1M") return makeDenseTransformerFlat(512, 128, 128);
  throw new Error(`unknown fixture: ${name}`);
}

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

async function runWorker(engine, name) {
  const fx = buildFixtureExact(name);
  const n = fx.flat ? fx.widths.length : fx.nodes.length;
  const m = fx.flat ? fx.src.length : fx.edges.length;

  const sdkUrl = pathToFileURL(path.join(REPO_ROOT, "packages", "js", "src", "index.mjs")).href;
  const wasmUrl = pathToFileURL(path.join(REPO_ROOT, "packages", "js", "src", "wasm.mjs")).href;

  if (engine === "stratum-buffers") {
    const { initStratum, layoutBuffers } = await import(sdkUrl);
    const { getWasmRuntime } = await import(wasmUrl);
    await initStratum({ variant: "fast" });
    let widths, heights, src, tgt;
    if (fx.flat) {
      ({ widths, heights, src, tgt } = fx);
    } else {
      widths = new Float64Array(n);
      heights = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        widths[i] = fx.nodes[i].width;
        heights[i] = fx.nodes[i].height;
      }
      src = new Uint32Array(m);
      tgt = new Uint32Array(m);
      for (let i = 0; i < m; i++) {
        src[i] = fx.edges[i][0];
        tgt[i] = fx.edges[i][1];
      }
    }

    for (let i = 0; i < WARMUPS; i++) layoutBuffers(widths, heights, src, tgt, STRATUM_SAME);
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      const t0 = performance.now();
      layoutBuffers(widths, heights, src, tgt, STRATUM_SAME);
      samples.push(performance.now() - t0);
    }
    const wasmMiB = getWasmRuntime().exports.memory.buffer.byteLength / (1024 * 1024);
    process.stdout.write(JSON.stringify({ status: "ok", n, m, median_ms: median(samples), wasm_mib: wasmMiB }));
    return;
  }

  if (engine === "stratum-reactflow") {
    const { initStratum, reactFlow } = await import(sdkUrl);
    const { getWasmRuntime } = await import(wasmUrl);
    await initStratum({ variant: "fast" });
    const rfNodes = fx.nodes.map((nd) => ({
      id: nd.id,
      ...(nd.parentId ? { parentId: nd.parentId } : {}),
      measured: { width: nd.width, height: nd.height },
    }));
    const rfEdges = fx.edges.map(([u, v], idx) => ({
      id: `e${idx}`,
      source: fx.nodes[u].id,
      target: fx.nodes[v].id,
    }));

    for (let i = 0; i < WARMUPS; i++) reactFlow(rfNodes, rfEdges, { direction: "RIGHT", ...STRATUM_SAME });
    const samples = [];
    for (let i = 0; i < ITERS; i++) {
      const t0 = performance.now();
      reactFlow(rfNodes, rfEdges, { direction: "RIGHT", ...STRATUM_SAME });
      samples.push(performance.now() - t0);
    }
    const wasmMiB = getWasmRuntime().exports.memory.buffer.byteLength / (1024 * 1024);
    process.stdout.write(JSON.stringify({ status: "ok", n, m, median_ms: median(samples), wasm_mib: wasmMiB }));
    return;
  }

  const require = createRequire(path.join(JS_BENCH_DIR, "package.json"));
  const tStart = performance.now();
  const checkTimeout = () => {
    if (performance.now() - tStart > TIMEOUT_MS) {
      process.stdout.write(JSON.stringify({ status: "timeout", n, m }));
      process.exit(0);
    }
  };

  if (engine === "elkjs") {
    const ELK = require("elkjs");
    const elk = new ELK();
    const g = {
      id: "root",
      layoutOptions: {
        "elk.direction": "RIGHT",
        "elk.layered.layering.strategy": "NETWORK_SIMPLEX",
        "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      },
      children: fx.nodes.map((nd) => ({ id: nd.id, width: nd.width, height: nd.height })),
      edges: fx.edges.map(([u, v], idx) => ({
        id: `e${idx}`,
        sources: [fx.nodes[u].id],
        targets: [fx.nodes[v].id],
      })),
    };
    checkTimeout();
    const t0 = performance.now();
    await elk.layout(g);
    const dt = performance.now() - t0;
    process.stdout.write(JSON.stringify({ status: "ok", n, m, median_ms: dt }));
    return;
  }

  if (engine === "dagre") {
    const dagre = require("dagre");
    const g = new dagre.graphlib.Graph();
    g.setGraph({ rankdir: "LR", ranker: "network-simplex" });
    g.setDefaultEdgeLabel(() => ({}));
    for (const nd of fx.nodes) g.setNode(nd.id, { width: nd.width, height: nd.height });
    for (const [u, v] of fx.edges) g.setEdge(fx.nodes[u].id, fx.nodes[v].id);
    checkTimeout();
    const t0 = performance.now();
    dagre.layout(g);
    const dt = performance.now() - t0;
    process.stdout.write(JSON.stringify({ status: "ok", n, m, median_ms: dt }));
    return;
  }
}

function spawnWorker(engine, name) {
  const res = spawnSync(process.execPath, [SCRIPT_PATH, "--worker", engine, name], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: TIMEOUT_MS + 2000,
    killSignal: "SIGKILL",
    maxBuffer: 16 * 1024 * 1024,
  });
  if ((res.error && res.error.code === "ETIMEDOUT") || res.signal) return { status: "timeout" };
  if (res.status !== 0) {
    const err = (res.stderr || res.stdout || "").trim();
    if (err.includes("Maximum call stack size exceeded")) return { status: "crash (stack overflow)" };
    if (err.includes("heap out of memory")) return { status: "crash (OOM)" };
    return { status: `error` };
  }
  const lines = (res.stdout || "").trim().split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trim().startsWith("{")) return JSON.parse(lines[i].trim());
  }
  return { status: "error" };
}

async function main() {
  const wIdx = process.argv.indexOf("--worker");
  if (wIdx >= 0) {
    await runWorker(process.argv[wIdx + 1], process.argv[wIdx + 2]);
    return;
  }

  const fixtures = [
    { name: "moe-8x4", label: "MoE 24L × 8 experts", flatOnly: false },
    { name: "moe-8x64", label: "MoE 64L × 64 experts", flatOnly: false },
    { name: "gpt3-96L", label: "GPT-3 96-layer dense", flatOnly: false },
    { name: "gpt3-96L-compound", label: "GPT-3 96L compound (96 blocks)", flatOnly: false },
    { name: "llm-128L-100k", label: "Mega-LLM 128-layer (100k+ ops)", flatOnly: false },
    { name: "qwen4-35b-a3b", label: "Qwen 4 (40L Gated DeltaNet+QSA, 256E+PLE+MTP)", flatOnly: true },
    { name: "qwen3-235b-94x128", label: "Qwen3-235B MoE (94L × 128 experts)", flatOnly: true },
    { name: "deepseek-r1-61x256", label: "DeepSeek-R1/V3 (61L × 256 experts)", flatOnly: true },
    { name: "llama3-405b-126L", label: "Llama-3 405B (126L × 128 heads)", flatOnly: true },
    { name: "monorepo-500k", label: "Hyperscale Monorepo DAG (500k targets)", flatOnly: true },
    { name: "kimi-k3-1-pro", label: "Kimi K3.1 Pro 2.8T (93L KDA+MLA, 896E+AttnRes)", flatOnly: true },
    { name: "mega-transformer-1M", label: "Mega-Transformer (512L × 128H, ~1M ops)", flatOnly: true },
  ];

  console.log("| Architecture / Workload | Nodes / Edges | Stratum WASM (`layoutBuffers`) | Stratum WASM (`reactFlow`) | Peak WASM RAM | `elkjs` | `dagre` |");
  console.log("|---|---:|---:|---:|---:|---:|---:|");

  for (const f of fixtures) {
    const isCompound = f.name.includes("compound");
    const sBuf = isCompound ? { status: "—" } : spawnWorker("stratum-buffers", f.name);
    const sRf = f.flatOnly ? { status: "—" } : spawnWorker("stratum-reactflow", f.name);
    // The JS engines only get graphs this script builds for them as objects, without containers.
    const comparable = !f.flatOnly && !isCompound;
    const rElk = comparable ? spawnWorker("elkjs", f.name) : { status: "not run" };
    const rDag = comparable ? spawnWorker("dagre", f.name) : { status: "not run" };

    const n = sRf.n ?? sBuf.n ?? 0;
    const m = sRf.m ?? sBuf.m ?? 0;
    const ram = sRf.wasm_mib ?? sBuf.wasm_mib;
    const fmt = (r) => (r.status === "ok" ? `**${fmtMs(r.median_ms)}**` : r.status);
    console.log(
      `| \`${f.name}\` (${f.label}) | ${n.toLocaleString("en-US")} / ${m.toLocaleString("en-US")} | ` +
        `${fmt(sBuf)} | ${fmt(sRf)} | ${ram ? `${ram.toFixed(1)} MiB` : "—"} | ` +
        `${rElk.status === "ok" ? fmtMs(rElk.median_ms) : rElk.status} | ` +
        `${rDag.status === "ok" ? fmtMs(rDag.median_ms) : rDag.status} |`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
