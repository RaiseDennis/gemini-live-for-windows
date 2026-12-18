import { argI32 } from "@/win32/bind.ts";
import { createRectRgn } from "@/win32/gdi.ts";
import { setWindowRegion } from "@/win32/user32.ts";

// SetWindowRgn's "no region": the whole window is shown
const WHOLE_WINDOW = 0n;

/** Clips the window to nothing: it stays where it is, shown, with no pixel of it on the display. */
export function cutEmptyRegion(hwnd: bigint) {
  setWindowRegion({
    hwnd,
    region: createRectRgn([argI32(0), argI32(0), argI32(0), argI32(0)]).address
  });
}

/** Shows the whole window again, after cutEmptyRegion. */
export function showWholeWindow(hwnd: bigint) {
  setWindowRegion({
    hwnd,
    region: WHOLE_WINDOW
  });
}
