import { ORB_SIZE } from "@/ui/fold/pill-size.ts";
import type { Place } from "@/ui/window/places.svelte.ts";

// The window is as big as what it holds, plus the rise room below it (window-dock.ts), so at rest it is
// clipped above that room; and the folded orb, whose card and capsule stay in the layout (unseen),
// would leave the window their size around it, so it is clipped to the orb
const CLIP_MARGIN = 2;

/**
 * The window at rest, in its physical pixels: what lies between the top of what it shows and the rise room.
 *
 * @param options - The window's scale, its client size, and in device-independent pixels the rise room
 * and where the region starts.
 * @returns The region.
 */
export function restRegionOf({
  scale,
  client,
  room,
  top
}: {
  scale: number;
  client: {
    width: number;
    height: number;
  };
  room: number;
  top: number;
}) {
  const y = Math.max(0, Math.floor(top * scale));
  return {
    x: 0,
    y,
    width: client.width,
    height: Math.max(0, client.height - Math.round(room * scale) - y)
  };
}

/**
 * The folded orb's part of the window, in its physical pixels. Places are measured against the root,
 * which sits on the window's bottom edge, so the orb's top is counted up from there. The pill keeps its full
 * size in the layout while folded, and the orb is its bottom right corner.
 *
 * @param options - The orb's and the root's places, the window's scale and its client size.
 * @returns The orb with a small margin.
 */
export function orbRegionOf({
  pill,
  root,
  scale,
  client
}: {
  pill: Place;
  root: Place;
  scale: number;
  client: {
    width: number;
    height: number;
  };
}) {
  const left = (pill.x + pill.width - ORB_SIZE) * scale;
  const top = client.height - (root.y + root.height - pill.y - pill.height + ORB_SIZE) * scale;
  return {
    x: Math.max(0, Math.floor(left) - CLIP_MARGIN),
    y: Math.max(0, Math.floor(top) - CLIP_MARGIN),
    width: Math.ceil(ORB_SIZE * scale) + CLIP_MARGIN * 2,
    height: Math.ceil(ORB_SIZE * scale) + CLIP_MARGIN * 2
  };
}
