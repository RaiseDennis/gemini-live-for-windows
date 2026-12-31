import { GlowMode } from "@gemini-live/protocol/view";
import { untrack } from "svelte";
import { linear } from "svelte/easing";
import { Tween } from "svelte/motion";
import { mediaQuery } from "winui-svelte/window";

import { arePreviewsOpen } from "@/lib/display/display-previews.svelte.ts";
import { view } from "@/lib/view.svelte.ts";
import { Motion, REDUCED_MOTION_QUERY } from "@/ui/motion/motion.ts";

// How long nothing has to happen before the pill dims
const IDLE_MILLISECONDS = 10_000;
const LIT = 1;
// Not 0: the pill stays findable, and still tells that Gemini is listening. A window's fully clear pixels
// can also let the pointer through (the app's window-surround.svelte.ts), and then nothing would wake it.
const DIMMED = 0.15;

/**
 * OLED care's dimming: while the setting is on, the pill and its card fade to a faint outline once nothing
 * has been said, changed or pointed at for a while, and come back the moment something is. Call it while a
 * component initializes.
 *
 * @returns Whether the pill is dimmed, the opacity to draw it with, and `wake` for the pointer reaching it.
 */
export function oledDim() {
  const reducedMotion = mediaQuery(REDUCED_MOTION_QUERY);
  const opacity = new Tween(LIT, { easing: linear });
  let isDimmed = $state(false);
  let wakes = $state(0);

  // The setup card and a camera note wait for the person, so they are never dimmed under them; the display
  // picker's previews are being looked at
  const isWaitingForPerson = $derived(
    view.isExtensionNeeded ||
      view.isKeyPromptShown ||
      view.extensionSetup !== null ||
      view.isSigningIn ||
      view.cameraProblem !== null
  );
  const canDim = $derived(view.isOledCareOn && view.isShown && !isWaitingForPerson && !arePreviewsOpen());

  // What the pill shows, as one text, so any change of it counts as something happening
  const shown = $derived(
    JSON.stringify([view.status, view.statusDetail, view.isMuted, view.lines, view.links, view.sharedDisplay])
  );

  function wake() {
    // Untracked: an effect that wakes the pill must not run again on its own write
    wakes = untrack(() => wakes) + 1;
  }

  // Gemini's voice, whose level moves while it speaks. Each move counts, not how loud it is: the last level
  // is held through silence. The microphone's is left out, as a noisy room would keep the pill lit for good;
  // what the person says wakes it as a caption.
  const isGeminiHeard = $derived(view.glow.mode === GlowMode.LEVEL && !view.glow.isUser);
  const geminiLevel = $derived(isGeminiHeard ? view.glow.level : 0);

  $effect(() => {
    void shown;
    void wakes;
    void geminiLevel;
    isDimmed = false;

    if (!canDim) {
      return;
    }

    const idle = setTimeout(() => {
      isDimmed = true;
    }, IDLE_MILLISECONDS);
    return () => clearTimeout(idle);
  });

  $effect(() => {
    const duration = isDimmed ? Motion.DIM_MILLISECONDS : Motion.STANDARD_MILLISECONDS;
    void opacity.set(isDimmed ? DIMMED : LIT, { duration: reducedMotion.matches ? 0 : duration });
  });

  return {
    get isDimmed() {
      return isDimmed;
    },
    get opacity() {
      return opacity.current;
    },
    wake
  };
}
