import { argI32 } from "@/win32/bind.ts";
import { createRectRgn } from "@/win32/gdi.ts";
import { setWindowRegion } from "@/win32/user32.ts";

/** Clips the window to nothing: it stays where it is, shown, with no pixel of it on the display. */
export function cutEmptyRegion(hwnd: bigint) {
  setWindowRegion({
    hwnd,
    region: createRectRgn([argI32(0), argI32(0), argI32(0), argI32(0)]).address
  });
}

/**
 * Shows the whole window again, after cutEmptyRegion: as a rectangle its own size, not by taking the
 * region off, which made Windows draw its frame around the strip (a rounded corner and a shadow) and
 * left it undrawn.
 *
 * @param options - The window and its size in physical pixels.
 */
export function showWholeWindow({ hwnd, width, height }: { hwnd: bigint; width: number; height: number }) {
  setWindowRegion({
    hwnd,
    region: createRectRgn([argI32(0), argI32(0), argI32(width), argI32(height)]).address
  });
}
