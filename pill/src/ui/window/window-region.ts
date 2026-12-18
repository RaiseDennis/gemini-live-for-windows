import type { Place } from "@/ui/window/places.svelte.ts";

// The window is as big as what it holds, plus the rise room below it (window-dock.ts), so at rest it is
// clipped above that room; and the folded orb, whose card and capsule stay in the layout (unseen),
// would leave the window their size around it, so it is clipped to the orb
const CLIP_MARGIN = 2;

/**
 * The window at rest, in its physical pixels: all of it above the rise room.
 *
 * @param options - The window's scale, its client size and the rise room in device-independent pixels.
 * @returns The region above the room.
 */
export function restRegionOf({
  scale,
  client,
  room
}: {
  scale: number;
  client: {
    width: number;
    height: number;
  };
  room: number;
}) {
  return {
    x: 0,
    y: 0,
    width: client.width,
    height: Math.max(0, client.height - Math.round(room * scale))
  };
}

/**
 * The folded orb's part of the window, in its physical pixels. Places are measured against the root,
 * which sits on the window's bottom edge, so the orb's top is counted up from there.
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
  const top = client.height - (root.y + root.height - pill.y) * scale;
  return {
    x: Math.max(0, Math.floor(pill.x * scale) - CLIP_MARGIN),
    y: Math.max(0, Math.floor(top) - CLIP_MARGIN),
    width: Math.ceil(pill.width * scale) + CLIP_MARGIN * 2,
    height: Math.ceil(pill.height * scale) + CLIP_MARGIN * 2
  };
}
