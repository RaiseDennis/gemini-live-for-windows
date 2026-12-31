import type { Monitor } from "@/contracts/monitor.ts";
import type { PillContext } from "@/pill/context.ts";

// OLED care: a bright shape that never moves wears an OLED screen unevenly. While it is on, the frame
// round the shared display is not drawn, and the pill's window dims itself while nothing happens
// (pill/src/ui/window/oled-dim.svelte.ts).

/** Frames the display Gemini sees, unless OLED care leaves the frame out. */
export function frameShared({ context, monitor }: { context: PillContext; monitor: Monitor }) {
  const { deps } = context;
  if (deps.settings.isOledCareOn) {
    return;
  }

  deps.shareBorder.cover(monitor);
}

/** Saves the choice, and takes the frame of a running conversation away or puts it back at once. */
export async function setOledCare({ context, isOn }: { context: PillContext; isOn: boolean }) {
  const { state, deps } = context;
  await deps.settings.setOledCare(isOn);

  const shared = state.conversation?.monitor;
  if (isOn) {
    deps.shareBorder.hideBorder();
  } else if (shared !== undefined) {
    deps.shareBorder.cover(shared);
  }

  context.changed();
}
