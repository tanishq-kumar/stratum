# React Flow

`reactFlow()` takes your nodes and edges and returns copies with positions, ports, edge routes and label places. This page shows how to draw all of that. If you only need positions, pass `nodes` to `<ReactFlow>` and you are done.

## What you get back

| Field | On | Coordinates |
| --- | --- | --- |
| `position` | nodes | relative to the parent, as React Flow expects |
| `measured` | nodes | the size; for a container, the size that fits its children |
| `ports[].x`, `ports[].y` | nodes with `ports` | the same as `position`, so subtract it to place a handle |
| `sourcePoint`, `targetPoint` | edges | absolute; missing for `POLYLINE` and `SPLINES` edges without ports |
| `bendPoints` | edges with bends | absolute |
| `labelPosition` | edges with a `label` | absolute: the box in `x`, `y`, `width`, `height`, and its center in `cx`, `cy` |

React Flow gives node and edge components only `data`, so the example copies these fields there.

## Example

Nodes in a group, handles from ports, routed edges and labels:

```jsx
import { useMemo, useState } from "react";
import {
  BaseEdge, EdgeLabelRenderer, Handle, MarkerType, Position, ReactFlow, useEdgesState, useNodesState,
} from "@xyflow/react";
import { initStratum, reactFlow } from "stratum-layout";
import "@xyflow/react/dist/style.css";

await initStratum();

const size = { width: 140, height: 50 };
const input = { id: "in", side: "WEST", type: "target" };
const output = { id: "out", side: "EAST", type: "source", offset: 12 };

const startNodes = [
  { id: "ask", type: "box", data: { title: "ask" }, ports: [output], ...size },
  { id: "tools", type: "group", data: {} },
  { id: "search", type: "box", parentId: "tools", data: { title: "search" }, ports: [input, output], ...size },
  { id: "read", type: "box", parentId: "tools", data: { title: "read" }, ports: [input, output], ...size },
  { id: "answer", type: "box", data: { title: "answer" }, ports: [input], ...size },
].map((n) => ({ position: { x: 0, y: 0 }, ...n }));

const connect = (source, target, label) => ({
  id: `${source}-${target}`, source, target, sourceHandle: "out", targetHandle: "in", label,
});
const startEdges = [
  connect("ask", "search", "question"),
  connect("search", "read", "pages"),
  connect("read", "answer"),
  connect("ask", "answer", "known"),
];

const layOut = (nodes, edges) =>
  reactFlow(nodes, edges, { direction: "RIGHT", spacingBetweenLayers: 40, spacingNodeNode: 30 });
const first = layOut(startNodes, startEdges);

const sides = { NORTH: Position.Top, SOUTH: Position.Bottom, EAST: Position.Right, WEST: Position.Left };

function Box({ data }) {
  return (
    <div style={{ ...size, display: "grid", placeItems: "center", border: "1px solid", borderRadius: 6 }}>
      {data.title}
      {data.handles.map((h) => (
        <Handle key={h.id} id={h.id} type={h.type} position={sides[h.side]} style={h.style} />
      ))}
    </div>
  );
}

function RoutedEdge({ data, label, markerEnd }) {
  const { from, bends, to, labelBox } = data.route;
  const path = `M ${[from, ...bends, to].map((p) => `${p.x} ${p.y}`).join(" L ")}`;
  return (
    <>
      <BaseEdge path={path} markerEnd={markerEnd} />
      {labelBox && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: "absolute", zIndex: 1, display: "grid", placeItems: "center", fontSize: 12, background: "white",
              left: labelBox.x, top: labelBox.y, width: labelBox.width, height: labelBox.height,
            }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { box: Box };
const edgeTypes = { routed: RoutedEdge };
const defaultEdgeOptions = { markerEnd: { type: MarkerType.ArrowClosed } };

// Adds what the components need, only for drawing.
function drawNode(n) {
  if (n.type === "group") return { ...n, style: { ...n.style, ...n.measured } };
  const handles = n.ports.map((p) => ({
    id: p.id,
    type: p.type,
    side: p.side,
    style: p.side === "EAST" || p.side === "WEST" ? { top: p.y - n.position.y } : { left: p.x - n.position.x },
  }));
  return { ...n, data: { ...n.data, handles } };
}
const drawEdge = (e) => ({
  ...e,
  type: "routed",
  data: { route: { from: e.sourcePoint, bends: e.bendPoints ?? [], to: e.targetPoint, labelBox: e.labelPosition } },
});

export default function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState(first.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(first.edges);
  const [routed, setRouted] = useState(true);
  const drawnNodes = useMemo(() => nodes.map(drawNode), [nodes]);
  const drawnEdges = useMemo(() => (routed ? edges.map(drawEdge) : edges), [edges, routed]);

  const layOutAgain = () => {
    const next = layOut(nodes, edges);
    setNodes(next.nodes);
    setEdges(next.edges);
    setRouted(true);
  };

  return (
    <div style={{ height: "100vh" }}>
      <button onClick={layOutAgain}>lay out again</button>
      <ReactFlow
        nodes={drawnNodes}
        edges={drawnEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        defaultEdgeOptions={defaultEdgeOptions}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStart={() => setRouted(false)} // the routes no longer fit
        fitView
      />
    </div>
  );
}
```

With the dev server of Vite 5, 6 or 7, also add this to `vite.config.js`, so that it finds the WASM file:

```js
export default defineConfig({ optimizeDeps: { exclude: ["stratum-layout"] } });
```

## New paths while someone drags a node

`routeReactFlow()` finds new paths for the edges, and moves no node. Call it whenever nodes change:

```jsx
import { applyEdgeChanges, applyNodeChanges } from "@xyflow/react";
import { routeReactFlow } from "stratum-layout";

const [flow, setFlow] = useState(first); // { nodes, edges } from reactFlow()

const onNodesChange = useCallback((changes) => setFlow(({ nodes, edges }) => {
  const moved = applyNodeChanges(changes, nodes);
  return { nodes: moved, edges: routeReactFlow(moved, edges, { direction: "RIGHT", previous: edges }).edges };
}), []);
const onEdgesChange = useCallback((changes) => setFlow(({ nodes, edges }) => ({
  nodes, edges: applyEdgeChanges(changes, edges),
})), []);
```

The edges have the same fields as after `reactFlow()`, so `drawEdge` from the example works for them too. An edge without a change stays the same object. If you keep what you draw for it, React skips it:

```js
const drawings = new WeakMap();
function drawOnce(edge) {
  if (!drawings.has(edge)) drawings.set(edge, drawEdge(edge));
  return drawings.get(edge);
}
```

- **When a drag ends**: there is nothing to do. During a drag every call has a time limit, so a difficult edge may cross a node for a moment. React Flow sends one more change when the drag ends, and that call finishes all edges. If your nodes do not have React Flow's `dragging` field, set the option `dragging` yourself during a drag.
- **Groups**: edges go around groups, and into them only for their own nodes. Give groups a size with `style`, or let React Flow measure them.
- **Ports** need `side` and `offset`, as `reactFlow()` returns them. Without ports, an edge starts and ends at the side that fits best. With `flowOnly: true` it only uses the sides that fit `direction`.
- **What it does not do**: two edges can share a part of a line. If nodes lie on top of each other, some edges have to cross a node. Graphs with 1,000 nodes or more, or with many nodes on top of each other, take longer, so there it can be better to call it only when the drag ends.

## Laying out again

You can pass the returned nodes and edges to `reactFlow()` again, after an edit or with another direction:

- Containers fit their children again, so they can also shrink. Only `width` and `height`, or `style`, set a smallest size for a container. That is why the example adds the computed size in `drawNode`, and does not store it on the node.
- Ports keep their `offset` and your own fields, such as `type` above.
- Routes and label places are replaced. When the new layout has none for an edge, the old ones are removed.

When handles move without a change in the size of their node, tell React Flow with [`useUpdateNodeInternals`](https://reactflow.dev/api-reference/hooks/use-update-node-internals).
