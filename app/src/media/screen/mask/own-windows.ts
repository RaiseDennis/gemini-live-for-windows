import type { PixelRect } from "@/media/screen/capture-geometry.ts";
import { argHandle, argI32, argPointer, argU32, bindFunction, NO_HANDLE, Win32Type } from "@/win32/bind.ts";
import { extendedFrameBounds, isCloaked } from "@/win32/dwmapi.ts";
import { createRectRgn, deleteObject } from "@/win32/gdi.ts";
import { readRect, Win32Bytes, withMemory } from "@/win32/memory.ts";
import { processIdOfWindow } from "@/win32/user32.ts";

// Every window of this process that Windows shows (the pill, its caption card, flyouts and menus, the
// sign-in and web host windows, the share border) as the rectangles it covers on the virtual screen, so
// a screen frame can paint them out before Gemini sees it. Callbacks cannot reach JavaScript, so the
// windows are walked down the Z order rather than through EnumWindows.

const GW_HWNDNEXT = 2;
const WDA_EXCLUDEFROMCAPTURE = 0x11;
// GetWindowRgn's answer when the window has no region: all of it shows
const REGION_ERROR = 0;
// A safety stop for the walk; a desktop has a few hundred top-level windows
const MAX_WINDOWS = 4096;
// A region of more rectangles than this (a rounded or elliptic shape) is masked by its bounding box
const MAX_REGION_RECTS = 64;
// RGNDATAHEADER: dwSize, iType, nCount, nRgnSize, then rcBound; the rectangles follow it
const RegionData = {
  COUNT_OFFSET: 8,
  BOUND_OFFSET: 16,
  HEADER_BYTES: 32
} as const;

const getTopWindow = bindFunction({
  library: "user32.dll",
  entryPoint: "GetTopWindow",
  parameters: [Win32Type.HANDLE],
  returns: Win32Type.HANDLE
});

const getWindow = bindFunction({
  library: "user32.dll",
  entryPoint: "GetWindow",
  parameters: [Win32Type.HANDLE, Win32Type.U32],
  returns: Win32Type.HANDLE
});

const isWindowVisible = bindFunction({
  library: "user32.dll",
  entryPoint: "IsWindowVisible",
  parameters: [Win32Type.HANDLE],
  returns: Win32Type.BOOL32
});

const isIconic = bindFunction({
  library: "user32.dll",
  entryPoint: "IsIconic",
  parameters: [Win32Type.HANDLE],
  returns: Win32Type.BOOL32
});

const getWindowRect = bindFunction({
  library: "user32.dll",
  entryPoint: "GetWindowRect",
  parameters: [Win32Type.HANDLE, Win32Type.POINTER],
  returns: Win32Type.BOOL32
});

const getWindowRgn = bindFunction({
  library: "user32.dll",
  entryPoint: "GetWindowRgn",
  parameters: [Win32Type.HANDLE, Win32Type.HANDLE],
  returns: Win32Type.I32
});

const getWindowDisplayAffinity = bindFunction({
  library: "user32.dll",
  entryPoint: "GetWindowDisplayAffinity",
  parameters: [Win32Type.HANDLE, Win32Type.POINTER],
  returns: Win32Type.BOOL32
});

const getRegionData = bindFunction({
  library: "gdi32.dll",
  entryPoint: "GetRegionData",
  parameters: [Win32Type.HANDLE, Win32Type.U32, Win32Type.POINTER],
  returns: Win32Type.U32
});

function isExcludedFromCapture(hwnd: bigint) {
  return withMemory({
    size: Win32Bytes.DWORD,
    use(memory) {
      const isRead = getWindowDisplayAffinity([argHandle(hwnd), argPointer(memory)]).number !== 0;
      return isRead && memory.readU32(0) === WDA_EXCLUDEFROMCAPTURE;
    }
  });
}

// Shown on screen and in a capture: Windows already leaves out a window excluded from capture (the
// pill while the display pickers preview), and painting over it would hide what is really behind it
function isCaptured(hwnd: bigint) {
  return (
    isWindowVisible([argHandle(hwnd)]).number !== 0 &&
    isIconic([argHandle(hwnd)]).number === 0 &&
    !isCloaked(hwnd) &&
    !isExcludedFromCapture(hwnd)
  );
}

function windowRect(hwnd: bigint) {
  return withMemory({
    size: Win32Bytes.RECT,
    use(memory) {
      const isRead = getWindowRect([argHandle(hwnd), argPointer(memory)]).number !== 0;
      return isRead ? readRect({ memory }) : undefined;
    }
  });
}

// The rectangles of `region` (relative to the window's corner), moved to the window's place on screen
function regionRects({ region, origin }: { region: bigint; origin: PixelRect }) {
  const size = getRegionData([argHandle(region), argU32(0), argPointer(null)]).number;
  const isSizeKnown = size >= RegionData.HEADER_BYTES;
  if (!isSizeKnown) {
    return [origin];
  }

  return withMemory({
    size,
    use(memory) {
      const isRead = getRegionData([argHandle(region), argU32(size), argPointer(memory)]).number !== 0;
      if (!isRead) {
        return [origin];
      }

      const count = memory.readU32(RegionData.COUNT_OFFSET);
      const local =
        count > MAX_REGION_RECTS
          ? [
              readRect({
                memory,
                offset: RegionData.BOUND_OFFSET
              })
            ]
          : Array.from({ length: count }, (_, index) =>
              readRect({
                memory,
                offset: RegionData.HEADER_BYTES + index * Win32Bytes.RECT
              })
            );
      return local.map(rect => ({
        ...rect,
        x: origin.x + rect.x,
        y: origin.y + rect.y
      }));
    }
  });
}

// What of the window shows: its region (the folded pill's orb, the share border's ring) when it is
// clipped to one, else its frame without the invisible resize border
function shownRects(hwnd: bigint) {
  const region = createRectRgn([argI32(0), argI32(0), argI32(0), argI32(0)]).address;
  try {
    const hasRegion = getWindowRgn([argHandle(hwnd), argHandle(region)]).number !== REGION_ERROR;
    const origin = windowRect(hwnd);
    if (origin === undefined) {
      return [];
    }

    if (hasRegion) {
      return regionRects({
        region,
        origin
      });
    }

    return [extendedFrameBounds(hwnd) ?? origin];
  } finally {
    deleteObject([argHandle(region)]);
  }
}

/** The rectangles, in physical pixels of the virtual screen, that this process's shown windows cover. */
export function ownWindowRects() {
  const rects: PixelRect[] = [];
  let hwnd = getTopWindow([argHandle(null)]).address;
  for (let walked = 0; hwnd !== NO_HANDLE && walked < MAX_WINDOWS; walked++) {
    const isOwnAndCaptured = processIdOfWindow(hwnd) === process.pid && isCaptured(hwnd);
    if (isOwnAndCaptured) {
      rects.push(...shownRects(hwnd));
    }

    hwnd = getWindow([argHandle(hwnd), argU32(GW_HWNDNEXT)]).address;
  }

  return rects;
}
