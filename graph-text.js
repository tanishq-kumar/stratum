// Graphs as text, for the playground:
//   build -> test -> ship      wires
//   test -> build: failed      a word on the last wire
//   checks: build, test        a group. a group can be in another group
const key = (a, b) => `${a}>${b}`;
export const id = ([a, b]) => key(a, b);

function parse(raw) {
  const line = raw.trim();
  if (!line) return null;
  const said = (s) => s.match(/^(.+?):(?:\s+(.*))?$/);
  if (!line.includes("->")) {
    const group = said(line);
    if (group) return { group: group[1].trim(), members: (group[2] ?? "").split(",").map((s) => s.trim()).filter(Boolean) };
  }
  const names = line.split("->").map((s) => s.trim());
  const last = names.length > 1 && said(names.at(-1));
  if (last) names[names.length - 1] = last[1].trim();
  return { names, label: last ? (last[2] ?? "").trim() : "" };
}
const pairs = (names) => names.slice(1).map((b, i) => key(names[i], b));
const put = (names, label) => names.join(" -> ") + (label ? `: ${label}` : "");

/** A graph here is { nodes: [name], edges: [[from, to]], labels: Map of edge to word, groups: Map of group to members }. */
export function read(text) {
  const [nodes, edges, labels, groups, owner] = [new Set(), new Map(), new Map(), new Map(), new Map()];
  text.split("\n").forEach((raw, i) => {
    const line = parse(raw);
    if (!line) return;
    if (line.group) {
      if (!line.members.length) throw new Error(`line ${i + 1} needs boxes after the colon, like ${line.group}: build, test`);
      groups.set(line.group, [...new Set([...(groups.get(line.group) ?? []), ...line.members])]);
      return;
    }
    if (line.names.some((s) => !s)) throw new Error(`line ${i + 1} needs a name on both sides of each arrow.`);
    line.names.forEach((s) => nodes.add(s));
    for (let k = 1; k < line.names.length; k++) edges.set(key(line.names[k - 1], line.names[k]), [line.names[k - 1], line.names[k]]);
    if (line.label) labels.set(pairs(line.names).at(-1), line.label);
  });
  for (const [group, members] of groups) {
    if (nodes.has(group)) {
      if ([...edges.values()].some((e) => e.includes(group))) throw new Error(`${group} is a group. wires go from box to box.`);
      nodes.delete(group);
    }
    for (const m of members) {
      if (owner.has(m)) throw new Error(`${m} can only be in one group.`);
      owner.set(m, group);
      if (!groups.has(m)) nodes.add(m);
    }
  }
  for (const group of groups.keys()) {
    const seen = new Set();
    for (let g = group; g !== undefined; g = owner.get(g)) {
      if (seen.has(g)) throw new Error(`${group} can not be inside itself.`);
      seen.add(g);
    }
  }
  if (!nodes.size) throw new Error("type a line like: build -> test");
  return { nodes: [...nodes], edges: [...edges.values()], labels, groups };
}

/** The graph as text. Lines of `was`, the text so far, stay as they are. Only what changed is written again. */
export function write({ nodes, edges, labels, groups }, was = "", fit = 25) {
  const now = new Set(edges.map(id));
  const before = was.split("\n").map((raw) => [raw, parse(raw)]);
  const old = new Set(before.flatMap(([, line]) => (line?.names ? pairs(line.names) : [])));
  const lines = [];
  const done = new Set(); // groups that have a line
  for (const [raw, line] of before) {
    if (!line) { lines.push(""); continue; }
    if (line.group) {
      const members = groups.get(line.group);
      if (!members || done.has(line.group)) continue;
      done.add(line.group);
      lines.push([...members].sort().join() === [...line.members].sort().join() ? raw : `${line.group}: ${members.join(", ")}`);
      continue;
    }
    const all = pairs(line.names);
    if (line.names.every((n) => nodes.includes(n)) && all.every((k, i) => now.has(k) && (labels.get(k) ?? "") === (i + 1 === all.length ? line.label : ""))) { lines.push(raw); continue; }
    let names = [];
    const end = () => { if (names.length > 1) lines.push(put(names, labels.get(pairs(names).at(-1)))); };
    const add = (n) => {
      names.push(n);
      // Only the last wire of a line can have a word.
      if (names.length > 1 && labels.has(key(names.at(-2), n))) { end(); names = [n]; }
    };
    for (const n of line.names.filter((n) => nodes.includes(n))) {
      const last = names.at(-1);
      // A new box on this wire goes in here.
      const mid = names.length && !now.has(key(last, n)) && nodes.find((m) => [key(last, m), key(m, n)].every((k) => now.has(k) && !old.has(k)));
      if (mid) {
        add(mid);
        if (names.length > 1 && put([...names, n]).length > fit) { end(); names = [mid]; }
        add(n);
      } else if (!names.length || now.has(key(last, n))) add(n);
      else { end(); names = [n]; }
    }
    end();
  }
  const written = new Set(lines.flatMap((raw) => pairs(parse(raw)?.names ?? [])));
  const left = edges.filter((e) => !written.has(id(e)));
  // A new edge continues a line that ends where it starts, if it fits.
  for (let i = 0; i < left.length; i++) {
    const more = put(["", left[i][1]], labels.get(id(left[i])));
    const at = lines.findIndex((raw) => { const line = parse(raw); return line?.names && !line.label && line.names.at(-1) === left[i][0] && (raw + more).length <= fit; });
    if (at >= 0) { lines[at] = lines[at].trimEnd() + more; left.splice(i, 1); i = -1; }
  }
  const fresh = [];
  while (left.length) {
    const start = left.findIndex(([a]) => !left.some(([, b]) => b === a));
    let [edge] = left.splice(Math.max(start, 0), 1);
    const names = [...edge];
    while (!labels.has(id(edge))) {
      const next = left.findIndex((e) => e[0] === names.at(-1));
      if (next < 0 || put([...names, left[next][1]], labels.get(id(left[next]))).length > fit) break;
      [edge] = left.splice(next, 1);
      names.push(edge[1]);
    }
    fresh.push(put(names, labels.get(id(edge))));
  }
  // New wires go under the wires, before the groups at the end.
  const wires = lines.findLastIndex((raw) => parse(raw)?.names) + 1;
  const used = new Set([...edges.flat(), ...lines.flatMap((raw) => parse(raw)?.names ?? []), ...[...groups.values()].flat()]);
  lines.splice(wires, 0, ...fresh, ...nodes.filter((n) => !used.has(n)));
  for (const [group, members] of groups) if (!done.has(group)) lines.push(`${group}: ${members.join(", ")}`);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").replace(/^\n+|\s+$/g, "");
}
