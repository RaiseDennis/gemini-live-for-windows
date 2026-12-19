import { NOTHING_SHOWN } from "@gemini-live/protocol/view";
import type { WindowHandle } from "winui-svelte/components";

import { clipPillWindow } from "@/lib/pill-window.ts";
import { collapse } from "@/ui/fold/collapse.svelte.ts";
import { PillPart, placeOf } from "@/ui/window/places.svelte.ts";
import { RISE_ROOM } from "@/ui/window/window-dock.ts";
import { orbRegionOf, restRegionOf } from "@/ui/window/window-region.ts";

/**
 * The window is sized to what it holds (`sizeToContent`) and the rise room below it. With no pill
 * drawn (hidden, or a render that failed) it shows nothing and lets every click through; through the
 * entrance and exit it shows all of itself; at rest everything above the rise room (`restRegionOf`),
 * or only the folded orb once it has settled (`orbRegionOf`). Sends a clip only when it changes. Call
 * it while a component initializes.
 *
 * @param options - The window's handle; its scale as state, so a new resolution or scaling (whose places,
 * in DIPs, stay the same) still sends the clip again in the new physical pixels; and whether the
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
    const root = placeOf(PillPart.ROOT);
    const windowHandle = handle();
    const isDrawn = pill !== undefined && root !== undefined && windowHandle !== undefined;
    if (!isDrawn) {
      return NOTHING_SHOWN;
    }

    // Read off the window (the state only says when it changed); the client size follows it, as
    // winui-svelte refits the window before it reports a new scale
    const measured = {
      scale: windowHandle.scale,
      client: windowHandle.appWindow.clientSize
    };
    // Through the entrance and the exit the whole window shows, the rise room too: as a rectangle the
    // size of the window, since taking the region off (no region) left the window drawing nothing
    // until the next rectangle, which hid the rise
    if (!isEntered()) {
      return restRegionOf({
        ...measured,
        room: 0,
        top: 0
      });
    }

    const isSettledOrb = collapse.isCollapsed && !collapse.isGliding;
    return isSettledOrb
      ? orbRegionOf({
          pill,
          root,
          ...measured
        })
      : restRegionOf({
          ...measured,
          room: RISE_ROOM,
          // Above the topmost part, the glow keeps the room it has beside the pill
          top: (placeOf(PillPart.CARD)?.y ?? pill.y) - pill.x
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
