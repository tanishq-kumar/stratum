/**
 * Clean-room ELK JSON compatible adapter for Stratum (Blood WASM).
 *
 * Usage:
 *   import ELK from "stratum-layout/elk";
 *   const elk = new ELK();
 *   const laidOut = await elk.layout(elkGraph);
 */

import { initStratum, layout, layoutCompound } from "./index.mjs";

function getOpt(opts, shortKey, longKey) {
  if (!opts) return undefined;
  if (opts[shortKey] !== undefined) return opts[shortKey];
  if (longKey && opts[longKey] !== undefined) return opts[longKey];
  return undefined;
}

function parseElkPadding(raw) {
  if (raw == null) return undefined;
  if (typeof raw === "number") return raw;
  const s = String(raw).trim();
  const num = Number(s);
  if (Number.isFinite(num)) return num;
  const matches = s.match(/[-+]?\d*\.?\d+/g);
  if (matches && matches.length > 0) {
    const vals = matches.map(Number).filter(Number.isFinite);
    if (vals.length > 0) return Math.max(...vals);
  }
  return undefined;
}

function parseElkOptions(rawOpts) {
  const out = {};
  if (!rawOpts) return out;

  const dir = getOpt(rawOpts, "elk.direction", "org.eclipse.elk.direction");
  if (dir != null) out.direction = String(dir);

  const routing = getOpt(rawOpts, "elk.edgeRouting", "org.eclipse.elk.edgeRouting");
  if (routing != null) out.edgeRouting = String(routing);

  const snn = getOpt(rawOpts, "elk.spacing.nodeNode", "org.eclipse.elk.spacing.nodeNode");
  if (snn != null) out.spacingNodeNode = Number(snn);

  const sbl = getOpt(
    rawOpts,
    "elk.layered.spacing.nodeNodeBetweenLayers",
    "org.eclipse.elk.layered.spacing.nodeNodeBetweenLayers",
  );
  if (sbl != null) out.spacingBetweenLayers = Number(sbl);

  const layering = getOpt(
    rawOpts,
    "elk.layered.layering.strategy",
    "org.eclipse.elk.layered.layering.strategy",
  );
  if (layering != null) {
    const norm = String(layering).toUpperCase();
    if (norm.includes("SIMPLEX")) out.layering = "NETWORK_SIMPLEX";
    else if (norm.includes("LONGEST")) out.layering = "LONGEST_PATH";
  }

  const placement = getOpt(
    rawOpts,
    "elk.layered.nodePlacement.strategy",
    "org.eclipse.elk.layered.nodePlacement.strategy",
  );
  if (placement != null) {
    const norm = String(placement).toUpperCase();
    if (norm.includes("BRANDES") || norm.includes("KOEPF")) out.nodePlacement = "BRANDES_KOEPF";
    else if (norm.includes("SIMPLE")) out.nodePlacement = "SIMPLE";
  }

  const thoroughness = getOpt(
    rawOpts,
    "elk.layered.thoroughness",
    "org.eclipse.elk.layered.thoroughness",
  );
  if (thoroughness != null) out.thoroughness = Number(thoroughness);

  const pad = parseElkPadding(getOpt(rawOpts, "elk.padding", "org.eclipse.elk.padding"));
  if (pad != null) out.padding = pad;

  return out;
}

function flattenElkTree(node, parentId, outNodes, outEdges, portOwner, defaultW, defaultH) {
  let hasCompound = false;
  const children = node.children ?? [];
  for (const child of children) {
    const cid = String(child.id);
    const entry = {
      id: cid,
      width: Number(child.width ?? defaultW),
      height: Number(child.height ?? defaultH),
    };
    if (parentId !== null) {
      entry.parentId = parentId;
      hasCompound = true;
    }
    if (Array.isArray(child.ports) && child.ports.length > 0) {
      entry.ports = child.ports.map((p) => {
        const pid = String(p.id);
        portOwner.set(pid, cid);
        const side =
          getOpt(p.layoutOptions, "elk.port.side", "org.eclipse.elk.port.side") ??
          p.side ??
          "EAST";
        const spec = { id: pid, side: String(side) };
        if (p.offset != null) spec.offset = Number(p.offset);
        return spec;
      });
    }
    outNodes.push(entry);
    if (Array.isArray(child.children) && child.children.length > 0) {
      hasCompound = true;
      flattenElkTree(child, cid, outNodes, outEdges, portOwner, defaultW, defaultH);
    }
  }

  const edges = node.edges ?? [];
  for (let idx = 0; idx < edges.length; idx++) {
    const edge = edges[idx];
    const rawSrc = Array.isArray(edge.sources) && edge.sources.length > 0 ? String(edge.sources[0]) : String(edge.source);
    const rawTgt = Array.isArray(edge.targets) && edge.targets.length > 0 ? String(edge.targets[0]) : String(edge.target);

    const srcOwner = portOwner.get(rawSrc);
    const tgtOwner = portOwner.get(rawTgt);
    const ge = {
      id: String(edge.id ?? `e${outEdges.length}_${idx}`),
      source: srcOwner ?? rawSrc,
      target: tgtOwner ?? rawTgt,
    };
    if (edge.sourcePort != null) ge.sourcePort = String(edge.sourcePort);
    else if (srcOwner) ge.sourcePort = rawSrc;

    if (edge.targetPort != null) ge.targetPort = String(edge.targetPort);
    else if (tgtOwner) ge.targetPort = rawTgt;

    const label = Array.isArray(edge.labels) ? edge.labels[0] : undefined;
    if (label) {
      if (label.text != null) ge.label = label.text;
      if (label.width != null) ge.labelWidth = Number(label.width);
      if (label.height != null) ge.labelHeight = Number(label.height);
    }

    outEdges.push(ge);
  }

  return hasCompound;
}

/**
 * ELK gives edge points relative to the innermost container that holds both ends. For an edge
 * between a node and its own ancestor, that is the ancestor itself.
 */
function edgeContainers(flatNodes, posById) {
  const parentOf = new Map(flatNodes.map((n) => [n.id, n.parentId ?? null]));
  const pathOf = (id) => {
    const path = [];
    for (let cur = id; cur != null && !path.includes(cur); cur = parentOf.get(cur)) path.push(cur);
    return path;
  };
  const origin = (id) => {
    let x = 0;
    let y = 0;
    for (const step of pathOf(id)) {
      x += posById.get(step).x;
      y += posById.get(step).y;
    }
    return [x, y];
  };
  const find = (source, target) => {
    if (source === target) return parentOf.get(source) ?? null;
    const above = new Set(pathOf(source));
    return pathOf(target).find((id) => above.has(id)) ?? null;
  };
  return { origin, find };
}

/**
 * Synchronous ELK JSON layout (requires `await initStratum()` beforehand).
 */
export function elkLayout(graph, options = {}) {
  const out = structuredClone(graph);
  const defaultW = options.defaultWidth ?? 100;
  const defaultH = options.defaultHeight ?? 40;
  const flatNodes = [];
  const flatEdges = [];
  const portOwner = new Map();

  const hasCompound = flattenElkTree(graph, null, flatNodes, flatEdges, portOwner, defaultW, defaultH);
  if (flatNodes.length === 0) {
    out.width = 0;
    out.height = 0;
    return out;
  }

  const mergedRawOpts = {
    ...(graph.layoutOptions ?? {}),
    ...(options.layoutOptions ?? {}),
  };
  const stratumOpts = {
    ...parseElkOptions(mergedRawOpts),
    ...options,
  };

  const res = hasCompound
    ? layoutCompound(flatNodes, flatEdges, { ...stratumOpts, parentKey: "parentId", relativeChildren: true })
    : layout(flatNodes, flatEdges, stratumOpts);

  const posById = new Map(res.nodes.map((n) => [n.id, n]));
  const edgeById = new Map(res.edges.map((e) => [e.id, e]));

  const containers = hasCompound ? edgeContainers(flatNodes, posById) : null;

  let edgeCursor = 0;
  function applyTree(container) {
    for (const child of container.children ?? []) {
      const cid = String(child.id);
      const p = posById.get(cid);
      if (p) {
        child.x = p.x;
        child.y = p.y;
        child.width = p.width;
        child.height = p.height;
        if (p.ports && Array.isArray(child.ports)) {
          const pMap = new Map(p.ports.map((pp) => [pp.id, pp]));
          for (const cp of child.ports) {
            const rp = pMap.get(String(cp.id));
            if (rp) {
              cp.x = rp.x - p.x;
              cp.y = rp.y - p.y;
            }
          }
        }
      }
      if (Array.isArray(child.children) && child.children.length > 0) {
        applyTree(child);
      }
    }

    const edges = container.edges ?? [];
    for (let idx = 0; idx < edges.length; idx++) {
      const edge = edges[idx];
      const eid = String(edge.id ?? `e${edgeCursor}_${idx}`);
      edgeCursor++;
      const re = edgeById.get(eid);
      if (!re) continue;
      const sn = posById.get(re.source);
      const tn = posById.get(re.target);
      let sp = re.sourcePoint ?? [sn.x + sn.width * 0.5, sn.y + sn.height * 0.5];
      let tp = re.targetPoint ?? [tn.x + tn.width * 0.5, tn.y + tn.height * 0.5];
      let bends = re.bends ?? [];
      if (containers) {
        // Routes are absolute here, while node positions are relative to their parent.
        const holder = containers.find(re.source, re.target);
        const [cx, cy] = holder === null ? [0, 0] : containers.origin(holder);
        const center = (node) => {
          const [x, y] = containers.origin(node.id);
          return [x + node.width * 0.5, y + node.height * 0.5];
        };
        const local = ([x, y]) => [x - cx, y - cy];
        sp = local(re.sourcePoint ?? center(sn));
        tp = local(re.targetPoint ?? center(tn));
        bends = bends.map(local);
        edge.container = holder ?? out.id;
      }
      const section = {
        id: `${eid}_s0`,
        startPoint: { x: sp[0], y: sp[1] },
        endPoint: { x: tp[0], y: tp[1] },
      };
      if (bends.length > 0) {
        section.bendPoints = bends.map(([x, y]) => ({ x, y }));
      }
      edge.sections = [section];
      if (re.labelPosition) {
        const { x, y, width, height } = re.labelPosition;
        Object.assign(edge.labels[0], { x, y, width, height });
      }
    }
  }

  applyTree(out);
  out.width = res.width;
  out.height = res.height;
  return out;
}

/**
 * Drop-in ELK-compatible class that auto-initializes Stratum WASM on first `layout()` call.
 */
export class ELK {
  constructor(options = {}) {
    this._defaultLayoutOptions = options.defaultLayoutOptions ?? {};
    this._variant = options.variant === "fast" ? "fast" : "size";
  }

  async layout(graph, args = {}) {
    await initStratum({ variant: this._variant });
    const mergedLayoutOptions = {
      ...this._defaultLayoutOptions,
      ...(graph.layoutOptions ?? {}),
      ...(args.layoutOptions ?? {}),
    };
    return elkLayout(graph, { ...args, layoutOptions: mergedLayoutOptions });
  }
}

export default ELK;
