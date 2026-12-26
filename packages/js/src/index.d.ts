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
  variant?: "size" | "fast";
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
  }
): BufferLayoutResult;

export function layout(
  nodes: NodeInput[],
  edges: EdgeInput[],
  options?: LayoutOptions
): LayoutResult;

export function layoutCompound(
  nodes: (NodeInput & { parentId?: string | number })[],
  edges: EdgeInput[],
  options?: LayoutOptions & {
    parentKey?: string;
    groupPadding?: number;
    groupHeaderHeight?: number;
    relativeChildren?: boolean;
  }
): LayoutResult;

export function reactFlow<N extends Record<string, unknown>, E extends Record<string, unknown>>(
  nodes: N[],
  edges: E[],
  options?: LayoutOptions & { defaultWidth?: number; defaultHeight?: number }
): { nodes: N[]; edges: E[]; width: number; height: number };

export const fromXyflow: typeof reactFlow;

export function jsonCanvas<T extends Record<string, unknown>>(
  canvas: T,
  options?: LayoutOptions
): T;
