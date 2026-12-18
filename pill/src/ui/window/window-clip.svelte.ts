import { NOTHING_SHOWN } from "@gemini-live/protocol/view";
import type { WindowHandle } from "winui-svelte/components";

import { clipPillWindow } from "@/lib/pill-window.ts";
import { collapse } from "@/ui/fold/collapse.svelte.ts";
import { PillPart, placeOf } from "@/ui/window/places.svelte.ts";
import { orbRegionOf } from "@/ui/window/window-region.ts";

/**
 * The window is sized to what it holds (`sizeToContent`), so it shows all of itself, save two cases:
 * with no pill drawn (hidden, or a render that failed) it shows nothing and lets every click through,
 * and once the folded orb has settled it shows only the orb (see `orbRegionOf`). Sends a clip only
 * when it changes. Call it while a component initializes.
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

    const isSettledOrb = isEntered() && collapse.isCollapsed && !collapse.isGliding;
    if (!isSettledOrb) {
      return null;
    }

    return orbRegionOf({
      pill,
      root,
      // Read off the window (the state only says when it changed); the client size follows it, as
      // winui-svelte refits the window before it reports a new scale
      scale: windowHandle.scale,
      client: windowHandle.appWindow.clientSize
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
