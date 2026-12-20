import type { WindowHandle } from "winui-svelte/components";
import { windowsDisplaySource } from "winui-svelte/devices/display";
import { DockDisplay, WindowAnchor } from "winui-svelte/window";

import { view } from "@/lib/view.svelte.ts";
import { Motion } from "@/ui/motion/motion.ts";

const DOCK_INSET = 6;

/**
 * Room below the pill's resting place, in device-independent pixels: the entrance rises from this far
 * down and the exit sinks this far, so the window reaches that deep and the motion is never cut by its
 * edge. The window sits this much lower, so the pill rests where it always did; at rest the room is
 * clipped out (window-clip.svelte.ts), drawing nothing and taking no clicks.
 */
export const RISE_ROOM = Motion.PILL_RISE;

/**
 * Docks the window at the bottom center of the display the pill is on, above other windows, with its rise
 * room (RISE_ROOM) reaching below the edge.
 *
 * @param handle - The window, once it exists.
 * @returns Whether it was docked: not before the window exists.
 */
export function dockPillWindow(handle: WindowHandle | undefined) {
  if (!handle) {
    return false;
  }

  // Moved onto the pill's display first, so docking to the current display lands there
  const target = view.displays.find(display => display.id === view.pillDisplay);
  if (target) {
    handle.appWindow.move({
      x: target.x + DOCK_INSET,
      y: target.y + DOCK_INSET
    });
  }

  // The library docks to corners; the center lies halfway between a left one and a right one
  handle.dock({
    anchor: WindowAnchor.bottomLeft,
    inset: DOCK_INSET,
    display: DockDisplay.current
  });
  const left = handle.appWindow.position;
  handle.dock({
    anchor: WindowAnchor.bottomRight,
    inset: DOCK_INSET,
    display: DockDisplay.current
  });
  const right = handle.appWindow.position;
  handle.appWindow.move({
    x: Math.round((left.x + right.x) / 2),
    y: right.y + Math.round(RISE_ROOM * handle.scale)
  });
  handle.presenter.isAlwaysOnTop = true;
  return true;
}

// As tall as the display's work area, whatever the card holds, with the card at the bottom. A window
// that followed the card moved at once while WinUI drew the content a frame later, so the pill shook
// as a step opened or closed. Only the part that shows is clipped (see clipToShownPart).
/**
 * Calls `onChange` the moment a display is attached, detached, moved or resized (a new resolution, the
 * taskbar moving), so the pill goes back to its place at once; the app's own display list follows a
 * couple of seconds later and docks it again, on its exact display.
 *
 * @param onChange - What to do on each change.
 * @returns A function that stops listening.
 */
export function followDisplayChanges(onChange: () => void) {
  // WinUI's display area watcher: an event per display added, removed or updated, no polling
  const stops = windowsDisplaySource().subscriptions.map(subscribe => subscribe(onChange));
  return () => {
    for (const stop of stops) {
      stop();
    }
  };
}
