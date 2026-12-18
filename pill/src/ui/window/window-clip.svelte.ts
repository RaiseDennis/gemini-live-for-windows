import { NOTHING_SHOWN } from "@gemini-live/protocol/view";
import type { WindowHandle } from "winui-svelte/components";

import { clipPillWindow } from "@/lib/pill-window.ts";
import { collapse } from "@/ui/fold/collapse.svelte.ts";
import { PillPart, placeOf } from "@/ui/window/places.svelte.ts";
import { regionOf } from "@/ui/window/window-region.ts";

/**
 * Keeps the window clipped to the part that shows (see `regionOf`), sending a region only when it
 * changes. Call it while a component initializes.
 *
 * @param options - The window's handle; its scale as state, so a new resolution or scaling (whose places,
 * in DIPs, stay the same) still sends the region again in the new physical pixels; and whether the
 * entrance is over: the orb's place is measured through the entrance's rise and scale, so a clip
 * taken then misses the orb where it settles and the window takes no click on it.
 */
export function clipToShownPart({
  handle,
  scale,
  isEntered
}: {
  handle: () => WindowHandle | undefined;
  scale: () => number;
  isEntered: () => boolean;
}) {
  let sentClip = JSON.stringify(null);

  function shownRegion() {
    void scale();
    const pill = placeOf(PillPart.PILL);
    const card = placeOf(PillPart.CARD);
    const root = placeOf(PillPart.ROOT);
    const windowHandle = handle();
    // No pill drawn (hidden, or a render that failed): the window would be an invisible pane over the
    // screen that takes every click, so it shows none of itself
    const isDrawn = pill !== undefined && root !== undefined && windowHandle !== undefined;
    if (!isDrawn) {
      return NOTHING_SHOWN;
    }

    // Through the entrance the whole window shows, as the pill rises and scales into its place
    if (!isEntered()) {
      return null;
    }

    return regionOf({
      pill,
      card,
      root,
      // Read off the window (the state only says when it changed); the client size follows it, as
      // winui-svelte refits the window before it reports a new scale
      scale: windowHandle.scale,
      client: windowHandle.appWindow.clientSize,
      isOrb: collapse.isCollapsed && !collapse.isGliding
    });
  }

  $effect(() => {
    const region = shownRegion();
    const key = JSON.stringify(region);
    if (key === sentClip) {
      return;
    }

    sentClip = key;
    void clipPillWindow(region);
  });
}
