// Labels and ports, which a stage does not draw itself.

/** Shows a layout on a stage, with its edge labels and ports on top. */
export function draw(stage, r, { down = false, ...more } = {}) {
  const layer = stage.root.querySelector(".notes");
  const items = [
    ...r.edges.filter((e) => e.labelPosition).map((e) => [e.label, e.labelPosition.cx, e.labelPosition.cy]),
    ...r.nodes.flatMap((n) => n.ports ?? []).map((p) => ["", p.x, p.y]),
  ];
  const marks = items.map(([text]) => Object.assign(document.createElement("span"), { className: text ? "says" : "dot", textContent: text }));
  layer.replaceChildren(...marks);
  stage.onbuild = () => items.forEach(([, x, y], i) => {
    marks[i].style.transform = `translate(${x * stage.s + stage.ox}px, ${y * stage.s + stage.oy}px) translate(-50%, -50%)`;
    marks[i].style.fontSize = `${12 * Math.min(stage.s, 1.1)}px`;
  });
  stage.down = down;
  stage.show(r, more);
}

/** Flat layouts give only the bends. A wire leaves and enters its box at the border next to the bend. */
export function ends(r) {
  const nodes = new Map(r.nodes.map((n) => [n.id, n]));
  const at = (n, [x, y]) => {
    if (x >= n.x && x <= n.x + n.width) return [x, y > n.y ? n.y + n.height : n.y];
    if (y >= n.y && y <= n.y + n.height) return [x > n.x ? n.x + n.width : n.x, y];
    return undefined;
  };
  for (const e of r.edges) {
    if (e.sourcePoint || !e.bends.length) continue;
    e.sourcePoint = at(nodes.get(e.source), e.bends[0]);
    e.targetPoint = at(nodes.get(e.target), e.bends.at(-1));
  }
  return r;
}
