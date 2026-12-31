export type Direction = "RIGHT" | "LEFT" | "DOWN" | "UP" | 0 | 1 | 2 | 3;
export type Layering = "LONGEST_PATH" | "NETWORK_SIMPLEX" | "longest_path" | "network_simplex" | 0 | 1;
export type NodePlacement = "SIMPLE" | "BRANDES_KOEPF" | "simple" | "brandes_koepf" | 0 | 1;
export type EdgeRouting = "ORTHOGONAL" | "POLYLINE" | "SPLINES" | "orthogonal" | "polyline" | "splines" | 0 | 1 | 2;
export type LayerConstraint = "NONE" | "FIRST" | "LAST" | 0 | 1 | 2;
export type PortSide = "NORTH" | "SOUTH" | "EAST" | "WEST" | "TOP" | "BOTTOM" | "LEFT" | "RIGHT";

export interface PortSpec {
  id: string;
  side?: PortSide;
  offset?: number;
}

export interface PositionedPort {
  id: string;
  side: "NORTH" | "SOUTH" | "EAST" | "WEST";
  x: number;
  y: number;
}

export interface StratumInitOptions {
  /**
   * `"size"` is the default. `"fast"` is larger and faster. `"layout"` is the smallest: it has every layout,
   * but not `routeEdges()` and `routeReactFlow()`.
   */
  variant?: "size" | "fast" | "layout";
  source?: string | URL | ArrayBuffer | Uint8Array | Response | WebAssembly.Module;
}

export interface LayoutOptions {
  direction?: Direction;
  layering?: Layering;
  nodePlacement?: NodePlacement;
  edgeRouting?: EdgeRouting;
  thoroughness?: number;
  spacingNodeNode?: number;
  spacingBetweenLayers?: number;
  padding?: number;
  randomSeed?: number;
  offset?: [number, number];
  /**
   * An earlier result, or its nodes. Nodes that share a layer keep their order from it, so a small
   * edit does not move the rest of the graph. Not used for graphs with containers.
   */
  previous?: { nodes: PreviousNode[] } | PreviousNode[];
}

/** A node from `layout()`, or a React Flow node. */
export interface PreviousNode {
  id: string | number;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  position?: { x: number; y: number };
  measured?: { width?: number; height?: number };
}

export interface NodeInput {
  id: string | number;
  width?: number;
  height?: number;
  layerConstraint?: LayerConstraint;
  ports?: PortSpec[];
}

export interface EdgeInput {
  id?: string | number;
  source: string | number;
  target: string | number;
  sourceHandle?: string;
  targetHandle?: string;
  sourcePort?: string;
  targetPort?: string;
  /**
   * Label text. Only strings and numbers are labels; any other value counts as no text.
   * Without `labelWidth` the width is estimated from the longest line, and without
   * `labelHeight` the height from the number of lines.
   */
  label?: string | number;
  labelWidth?: number;
  labelHeight?: number;
}

export interface LabelPosition {
  x: number;
  y: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  ports?: PositionedPort[];
}

export interface PositionedEdge {
  id: string;
  source: string;
  target: string;
  bends: [number, number][];
  sourcePoint?: [number, number];
  targetPoint?: [number, number];
  labelPosition?: LabelPosition;
}

export interface LayoutResult {
  nodes: PositionedNode[];
  edges: PositionedEdge[];
  width: number;
  height: number;
}

export interface BufferLayoutResult {
  x: Float64Array;
  y: Float64Array;
  bendStart: Uint32Array;
  bendLen: Uint32Array;
  bendX: Float64Array;
  bendY: Float64Array;
  width: number;
  height: number;
  totalBends: number;
  /** Flow-axis bounds of the layer gap holding each edge label; set when label sizes are given. */
  labelLo?: Float64Array;
  labelHi?: Float64Array;
}

export interface CompoundBufferLayoutResult {
  x: Float64Array;
  y: Float64Array;
  width: Float64Array;
  height: Float64Array;
  totalWidth: number;
  totalHeight: number;
}

/**
 * Orthogonal routes hold the whole path: the first and last point are on the borders of the two
 * nodes, and every point between them is a bend. Splines get two control points, polylines none.
 */
export interface CompoundRoutedBufferLayoutResult extends CompoundBufferLayoutResult {
  bendStart: Uint32Array;
  bendLen: Uint32Array;
  bendX: Float64Array;
  bendY: Float64Array;
  totalBends: number;
  /**
   * Set when label sizes are given, four values per edge: the gap between two layers that holds the
   * label, on the flow axis, and the range of its container across the flow. The range is 0..0 at the
   * top level, and all four are 0 for an edge without such a gap.
   */
  labelRoom?: Float64Array;
}

export interface CompoundLayoutOptions extends LayoutOptions {
  groupPadding?: number;
  groupHeaderHeight?: number;
}

export function initStratum(
  input?: string | URL | ArrayBuffer | Uint8Array | Response | WebAssembly.Module | StratumInitOptions
): Promise<number>;

export function stratumVersion(): number;

export function layoutBuffers(
  widths: Float64Array,
  heights: Float64Array,
  edgeSrc: Uint32Array,
  edgeTgt: Uint32Array,
  options?: LayoutOptions & {
    constraints?: Uint8Array | null;
    /** One label size per edge; layer gaps grow to fit them. */
    labelWidths?: Float64Array | null;
    labelHeights?: Float64Array | null;
    /**
     * Ports, used to order nodes with fewer crossings. Two entries per edge, the source end first.
     * Sides: 0 none, 1 north, 2 south, 3 east, 4 west. Offsets are pixels from the left or top corner.
     */
    portSides?: Uint8Array | null;
    portOffsets?: Float64Array | null;
    /** The middle of each node across the flow in a previous layout, or NaN for a new node. */
    previousMiddles?: Float64Array | null;
  }
): BufferLayoutResult;

export interface GraphExtras {
  /** Adds `labelWidths` and `labelHeights`; layer gaps grow to fit them. */
  labels?: boolean;
  /** Adds `portSides` and `portOffsets`. */
  ports?: boolean;
  /** Adds `constraints`. */
  constraints?: boolean;
  /** Adds `previousMiddles`. */
  previous?: boolean;
}

/**
 * A graph in the memory of the engine. Take its arrays from it each time you use them: an array that you keep in a
 * variable is empty after that memory grew, which any call of the package can do.
 */
export interface Graph {
  readonly nodeCount: number;
  readonly edgeCount: number;
  /** Write the size of each node here. */
  readonly widths: Float64Array;
  readonly heights: Float64Array;
  /** Edge e goes from node `from[e]` to node `to[e]`. */
  readonly from: Uint32Array;
  readonly to: Uint32Array;
  /** As the options of `layoutBuffers`, or null without the extra. */
  readonly labelWidths: Float64Array | null;
  readonly labelHeights: Float64Array | null;
  readonly portSides: Uint8Array | null;
  readonly portOffsets: Float64Array | null;
  readonly constraints: Uint8Array | null;
  readonly previousMiddles: Float64Array | null;
  /** The result. It stays until the next `layout()` or `free()` of this graph. */
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly bendStart: Uint32Array;
  readonly bendLen: Uint32Array;
  readonly bendX: Float64Array;
  readonly bendY: Float64Array;
  readonly labelLo: Float64Array | null;
  readonly labelHi: Float64Array | null;
  readonly width: number;
  readonly height: number;
  readonly totalBends: number;
  layout(options?: LayoutOptions): this;
  /** Gives the memory back. Do not use the arrays of this graph after it. */
  free(): void;
}

/** Memory for a graph that the engine reads and writes without a copy. */
export function createGraph(nodeCount: number, edgeCount: number, extras?: GraphExtras): Graph;

/** `parentIdx` holds the index of each node's container, or -1 for the top level. */
export function layoutCompoundBuffers(
  widths: Float64Array,
  heights: Float64Array,
  parentIdx: Int32Array,
  edgeSrc: Uint32Array,
  edgeTgt: Uint32Array,
  options?: CompoundLayoutOptions
): CompoundBufferLayoutResult;

/** `layoutCompoundBuffers` plus a route for every edge. */
export function layoutCompoundRoutedBuffers(
  widths: Float64Array,
  heights: Float64Array,
  parentIdx: Int32Array,
  edgeSrc: Uint32Array,
  edgeTgt: Uint32Array,
  options?: CompoundLayoutOptions & {
    /** One label size per edge; layer gaps and containers grow to fit them. */
    labelWidths?: Float64Array | null;
    labelHeights?: Float64Array | null;
    /** Ports, as for `layoutBuffers`. A negative offset is a share of the side: -0.5 is its middle. */
    portSides?: Uint8Array | null;
    portOffsets?: Float64Array | null;
  }
): CompoundRoutedBufferLayoutResult;

export function layout(
  nodes: NodeInput[],
  edges: EdgeInput[],
  options?: LayoutOptions
): LayoutResult;

export function layoutCompound(
  nodes: (NodeInput & { parentId?: string | number })[],
  edges: EdgeInput[],
  options?: CompoundLayoutOptions & {
    parentKey?: string;
    relativeChildren?: boolean;
  }
): LayoutResult;

/** What `reactFlow` writes on a node. */
export type ReactFlowNodeResult = {
  /** Relative to the parent. */
  position: { x: number; y: number };
  /** The size. For a container, the size that fits its children. */
  measured: { width: number; height: number };
  /** In the coordinates of `position`. Other fields of the ports are kept. */
  ports?: (PositionedPort & { offset?: number })[];
};

/** What `reactFlow` writes on an edge, in absolute coordinates. */
export type ReactFlowEdgeResult = {
  bends?: [number, number][];
  bendPoints?: { x: number; y: number }[];
  /** Missing for `POLYLINE` and `SPLINES` edges without ports. */
  sourcePoint?: { x: number; y: number };
  targetPoint?: { x: number; y: number };
  /** The center of the label. */
  labelX?: number;
  labelY?: number;
  labelPosition?: LabelPosition;
};

/**
 * The result can be laid out again. Only `width` and `height`, or `style`, set the smallest size of a
 * container; `measured` does not.
 */
export function reactFlow<N extends Record<string, unknown>, E extends Record<string, unknown>>(
  nodes: N[],
  edges: E[],
  options?: LayoutOptions & {
    defaultWidth?: number;
    defaultHeight?: number;
    groupPadding?: number;
    groupHeaderHeight?: number;
  }
): {
  nodes: (N & ReactFlowNodeResult)[];
  edges: (E & ReactFlowEdgeResult)[];
  width: number;
  height: number;
};

export const fromXyflow: typeof reactFlow;

/** A node that keeps its place. All positions are absolute, also those of nodes in a group. */
export interface PlacedNodeInput {
  id: string | number;
  x: number;
  y: number;
  width?: number;
  height?: number;
  parentId?: string | number | null;
  ports?: PortSpec[];
}

export interface RoutedEdge extends PositionedEdge {
  /** On the borders of the two nodes. */
  sourcePoint: [number, number];
  targetPoint: [number, number];
}

export interface RouteOptions {
  /** Where most edges go. Ends without a port prefer the sides that fit it. Default: `RIGHT`. */
  direction?: Direction;
  /** Ends without a port only use the sides that fit `direction`. Default: false. */
  flowOnly?: boolean;
  /** The space that edges leave around nodes where there is room. Default: 10. */
  spacingEdgeNode?: number;
  /**
   * Set this for every step of a drag, so that a call always takes about the same time. If it is not
   * enough for a difficult edge, that edge may cross a node until the first call without `dragging`.
   */
  dragging?: boolean;
}

/**
 * Finds a path for every edge, and leaves all nodes where they are. Edges go around the nodes and
 * groups that they do not belong to, wherever there is a way.
 *
 * `previous` is the last result. Its edges stay the same objects if nothing about them changes.
 */
export function routeEdges(
  nodes: PlacedNodeInput[],
  edges: EdgeInput[],
  options?: RouteOptions & { previous?: { edges: PositionedEdge[] } | PositionedEdge[] | null }
): { edges: RoutedEdge[] };

/**
 * `routeEdges` for React Flow. It returns copies of the edges, with the fields that `reactFlow` writes.
 * `dragging` is only needed if your nodes do not have the `dragging` field of React Flow.
 */
export function routeReactFlow<E extends Record<string, unknown>>(
  nodes: Record<string, unknown>[],
  edges: E[],
  options?: RouteOptions & {
    previous?: { edges: Record<string, unknown>[] } | Record<string, unknown>[] | null;
    defaultWidth?: number;
    defaultHeight?: number;
  }
): {
  edges: (E & ReactFlowEdgeResult & Required<Pick<ReactFlowEdgeResult, "sourcePoint" | "targetPoint">>)[];
};

export function jsonCanvas<T extends Record<string, unknown>>(
  canvas: T,
  options?: LayoutOptions
): T;
