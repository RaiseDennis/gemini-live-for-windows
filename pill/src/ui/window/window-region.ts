import type { Place } from "@/ui/window/places.svelte.ts";

// The window is as big as what it holds, so it needs no clip but one: the folded orb, whose card and
// capsule stay in the layout (unseen), would leave the window their size around it, taking clicks there
const CLIP_MARGIN = 2;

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
