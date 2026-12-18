import type { Region } from "@/contracts/monitor.ts";

/** The four sides of the border, each its own small window. */
export const FrameEdge = {
  TOP: "top",
  BOTTOM: "bottom",
  LEFT: "left",
  RIGHT: "right"
} as const;
export type FrameEdge = (typeof FrameEdge)[keyof typeof FrameEdge];

/**
 * Where one edge of the border round `bounds` lies, in physical pixels: the top and bottom strips span
 * the whole width, and the side strips fill the height between them, so the corners are drawn once.
 */
export function frameEdgeOf({ bounds, edge, thickness }: { bounds: Region; edge: FrameEdge; thickness: number }) {
  const sideHeight = Math.max(0, bounds.height - 2 * thickness);
  const strips: Record<FrameEdge, Region> = {
    [FrameEdge.TOP]: {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: thickness
    },
    [FrameEdge.BOTTOM]: {
      x: bounds.x,
      y: bounds.y + bounds.height - thickness,
      width: bounds.width,
      height: thickness
    },
    [FrameEdge.LEFT]: {
      x: bounds.x,
      y: bounds.y + thickness,
      width: thickness,
      height: sideHeight
    },
    [FrameEdge.RIGHT]: {
      x: bounds.x + bounds.width - thickness,
      y: bounds.y + thickness,
      width: thickness,
      height: sideHeight
    }
  };
  return strips[edge];
}
