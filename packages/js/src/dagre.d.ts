import type { LayoutOptions } from "./index.js";
import { initStratum } from "./index.js";

export interface DagreGraphLabel {
  rankdir?: "TB" | "BT" | "LR" | "RL";
  nodesep?: number;
  ranksep?: number;
  edgesep?: number;
  marginx?: number;
  marginy?: number;
  ranker?: "network-simplex" | "tight-tree" | "longest-path";
  width?: number;
  height?: number;
  [key: string]: unknown;
}

export interface DagreNodeLabel {
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  [key: string]: unknown;
}

export interface DagreEdgeLabel {
  /** Size of the edge label. The layout makes room for it and writes its center to `x` and `y`. */
  width?: number;
  height?: number;
  x?: number;
  y?: number;
  points?: Array<{ x: number; y: number }>;
  [key: string]: unknown;
}

export interface DagreEdgeObj {
  v: string;
  w: string;
  name?: string;
}

export interface GraphOptions {
  directed?: boolean;
  multigraph?: boolean;
  compound?: boolean;
}

export class Graph {
  constructor(opts?: GraphOptions);
  isDirected(): boolean;
  isMultigraph(): boolean;
  isCompound(): boolean;
  setGraph(label: DagreGraphLabel): this;
  graph(): DagreGraphLabel;
  setDefaultNodeLabel(fn: ((v: string) => DagreNodeLabel) | DagreNodeLabel): this;
  setDefaultEdgeLabel(fn: ((v: string, w: string, name?: string) => DagreEdgeLabel) | DagreEdgeLabel): this;
  setNode(v: string, value?: DagreNodeLabel): this;
  node(v: string): DagreNodeLabel | undefined;
  hasNode(v: string): boolean;
  removeNode(v: string): this;
  nodes(): string[];
  nodeCount(): number;
  setParent(v: string, parent?: string): this;
  parent(v: string): string | undefined;
  children(v?: string): string[];
  setEdge(v: string | DagreEdgeObj, w?: string | DagreEdgeLabel, value?: DagreEdgeLabel, name?: string): this;
  edge(v: string | DagreEdgeObj, w?: string, name?: string): DagreEdgeLabel | undefined;
  edges(): DagreEdgeObj[];
  edgeCount(): number;
}

export const graphlib: { Graph: typeof Graph };

export function layout(g: Graph, opts?: LayoutOptions & DagreGraphLabel): Graph;

export { initStratum };

declare const dagre: {
  graphlib: typeof graphlib;
  layout: typeof layout;
  initStratum: typeof initStratum;
};
export default dagre;
