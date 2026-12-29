// The graph of the playground as code for an app.
import { labelSize } from "./packages/js/src/labels.mjs";

const s = JSON.stringify;
const DEFAULTS = { layering: "longest_path", nodePlacement: "simple", spacingNodeNode: 20, spacingBetweenLayers: 20, edgeRouting: "ORTHOGONAL" };
const PY = { nodePlacement: "node_placement", spacingNodeNode: "spacing_node_node", spacingBetweenLayers: "spacing_node_between_layers", edgeRouting: "edge_routing" };
const KIND = { ORTHOGONAL: 0, POLYLINE: 1, SPLINES: 2, longest_path: 0, network_simplex: 1, simple: 0, brandes_koepf: 1 };

/** `nodes` and `edges` are what the layout was called with. */
export function code(lang, { nodes, edges, options }) {
  const nested = nodes.some((n) => n.parentId);
  const set = Object.entries(options).filter(([k, v]) => v !== undefined && DEFAULTS[k] !== v);
  if (lang === "blood") return blood(nodes, edges, set, nested);
  const py = lang === "py";
  const name = (k) => (py ? { parentId: "parent_id", sourcePort: "source_port", targetPort: "target_port" }[k] ?? k : k);
  const item = (o, keys) => {
    const fields = keys.filter((k) => o[k] !== undefined).map((k) => {
      const value = k === "ports" ? `[${o.ports.map((p) => item(p, ["id", "side"])).join(", ")}]` : s(o[k]);
      return py ? `"${name(k)}": ${value}` : `${k}: ${value}`;
    });
    return py ? `{${fields.join(", ")}}` : `{ ${fields.join(", ")} }`;
  };
  const tab = py ? "    " : "  ";
  const list = (all, keys) => (all.length ? `[\n${all.map((o) => `${tab}${item(o, keys)},\n`).join("")}]` : "[]");
  const N = list(nodes, ["id", "parentId", "width", "height", "ports"]);
  const E = list(edges, ["source", "target", "label", "sourcePort", "targetPort"]);
  if (py) {
    return `import stratum\n\nnodes = ${N}\nedges = ${E}\n\nresult = stratum.${nested ? "layout_compound" : "layout"}(\n    nodes, edges,\n${set.map(([k, v]) => `    ${PY[k] ?? k}=${s(v)},\n`).join("")})\nfor node in result["nodes"]:\n    print(node["id"], node["x"], node["y"])`;
  }
  const call = nested ? "layoutCompound" : "layout";
  return `import { initStratum, ${call} } from "stratum-layout";\nawait initStratum();\n\nconst nodes = ${N};\nconst edges = ${E};\n\nconst result = ${call}(nodes, edges, {\n${set.map(([k, v]) => `  ${k}: ${s(v)},\n`).join("")}});\nfor (const { id, x, y } of result.nodes) console.log(id, x, y);`;
}

function blood(nodes, edges, set, nested) {
  const at = new Map(nodes.map((n, i) => [n.id, i]));
  const text = (v) => s(v).replaceAll("$", "$$$$");
  const full = (v) => (Number.isInteger(v) ? `${v}.0` : String(v));
  const list = (all, type) => (all.length ? `[${all.map((v, i) => (i ? v : `${v}${type}`)).join(", ")}]` : "[]");
  const line = (name, all, type) => `    let ${name}${all.length ? "" : `: [${type}]`} = ${list(all, type)}\n`;
  let out = `namespace hello\n\npub fn main() needs { std.sys.Stdio } fails { std.sys.IoError, stratum_core.LayoutError } {\n    let names = [${nodes.map((n) => text(n.id)).join(", ")}]\n`;
  const more = [];
  if (nested) { out += line("parents", nodes.map((n) => (n.parentId ? at.get(n.parentId) : -1)), "i32"); more.push("parents: parents"); }
  out += line("widths", nodes.map((n) => full(n.width ?? 0)), "f64") + line("heights", nodes.map((n) => full(n.height ?? 0)), "f64");
  out += line("from", edges.map((e) => at.get(e.source)), "u32") + line("to", edges.map((e) => at.get(e.target)), "u32");
  if (edges.some((e) => e.label)) {
    out += `    // the room for each word, in pixels\n${line("label_widths", edges.map((e) => full(e.label ? labelSize(e.label)[0] : 0)), "f64")}${line("label_heights", edges.map((e) => full(e.label ? labelSize(e.label)[1] : 0)), "f64")}`;
    more.push("label_widths: label_widths", "label_heights: label_heights");
  }
  if (edges.some((e) => e.sourcePort)) {
    const sides = { EAST: 3, WEST: 4, NORTH: 1, SOUTH: 2 };
    const spec = edges.flatMap((e) => [[e.source, e.sourcePort], [e.target, e.targetPort]].map(([n, port]) => {
      const node = nodes[at.get(n)];
      const { side } = node.ports.find((p) => p.id === port);
      const same = node.ports.filter((p) => p.side === side);
      return [sides[side], ((side === "EAST" || side === "WEST" ? node.height : node.width) * (same.findIndex((p) => p.id === port) + 1)) / (same.length + 1)];
    }));
    out += `    // two for each wire: the side (1 top, 2 bottom, 3 right, 4 left) and the pixels from the corner\n${line("sides", spec.map((p) => p[0]), "u8")}${line("offsets", spec.map((p) => full(p[1])), "f64")}`;
    more.push("port_sides: sides", "port_offsets: offsets");
  }
  out += "\n    let options = stratum_core.default_options()\n";
  const BLOOD = { nodePlacement: "node_placement", spacingNodeNode: "spacing_node_node", spacingBetweenLayers: "spacing_between_layers", edgeRouting: "edge_routing" };
  for (const [k, v] of set) {
    if (k === "direction") { if (v === "DOWN") out += "    options.direction = 2 // down\n"; } else out += `    options.${BLOOD[k] ?? k} = ${typeof v === "number" ? full(v) : `${KIND[v]} // ${v.toLowerCase().replace("_", " ")}`}\n`;
  }
  out += `\n    let result = stratum_core.layout(\n        widths, heights, from, to, options,\n${more.map((m) => `        ${m},\n`).join("")}    )?\n`;
  return `${out}    for i in 0..names.len() {\n        std.sys.Stdio.write_out("\${names[i]} \${result.x[i]} \${result.y[i]}\\n")?\n    }\n}`;
}
