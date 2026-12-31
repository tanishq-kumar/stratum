import type { LayoutOptions } from "./index.js";

export interface ElkPoint {
  x: number;
  y: number;
}

export interface ElkPort {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  side?: string;
  offset?: number;
  layoutOptions?: Record<string, string | number>;
}

export interface ElkEdgeSection {
  id: string;
  startPoint: ElkPoint;
  endPoint: ElkPoint;
  bendPoints?: ElkPoint[];
}

export interface ElkEdge {
  id?: string;
  sources?: string[];
  targets?: string[];
  source?: string;
  target?: string;
  sourcePort?: string;
  targetPort?: string;
  sections?: ElkEdgeSection[];
  /** Container that the section points are relative to. Set for graphs with nested children. */
  container?: string;
  [key: string]: unknown;
}

export interface ElkNode {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  children?: ElkNode[];
  edges?: ElkEdge[];
  ports?: ElkPort[];
  layoutOptions?: Record<string, string | number>;
  [key: string]: unknown;
}

export interface ElkConstructorOptions {
  defaultLayoutOptions?: Record<string, string | number>;
  variant?: "size" | "fast" | "layout";
}

export interface ElkLayoutArgs extends LayoutOptions {
  layoutOptions?: Record<string, string | number>;
  defaultWidth?: number;
  defaultHeight?: number;
}

export function elkLayout(graph: ElkNode, options?: ElkLayoutArgs): ElkNode;

export class ELK {
  constructor(options?: ElkConstructorOptions);
  layout(graph: ElkNode, args?: ElkLayoutArgs): Promise<ElkNode>;
}

export default ELK;
