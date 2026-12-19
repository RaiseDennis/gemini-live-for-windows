import { argHandle, argPointer, argU32, bindFunction, Win32Type } from "./bind.ts";
import { readRect, Win32Bytes, withMemory } from "./memory.ts";

const DwmWindowAttribute = {
  EXTENDED_FRAME_BOUNDS: 9,
  CLOAKED: 14,
  WINDOW_CORNER_PREFERENCE: 33,
  BORDER_COLOR: 34
} as const;

// DWMWCP_DONOTROUND and DWMWA_COLOR_NONE
const CORNER_SQUARE = 1;
const BORDER_NONE = 0xfffffffe;

const dwmSetWindowAttribute = bindFunction({
  library: "dwmapi.dll",
  entryPoint: "DwmSetWindowAttribute",
  parameters: [Win32Type.HANDLE, Win32Type.U32, Win32Type.POINTER, Win32Type.U32],
  returns: Win32Type.I32
});

/**
 * Turns off the rounded corners and the border Windows 11 draws round a top-level window, which on a window
 * a few pixels thick show as a rounded box and a shadow far larger than the window itself.
 */
export function removeWindowFrame(hwnd: bigint) {
  const attributes = [
    [DwmWindowAttribute.WINDOW_CORNER_PREFERENCE, CORNER_SQUARE],
    [DwmWindowAttribute.BORDER_COLOR, BORDER_NONE]
  ] as const;
  for (const [attribute, value] of attributes) {
    withMemory({
      size: Win32Bytes.DWORD,
      use(memory) {
        memory.writeU32(0, value);
        dwmSetWindowAttribute([argHandle(hwnd), argU32(attribute), argPointer(memory), argU32(Win32Bytes.DWORD)]);
      }
    });
  }
}

const dwmGetWindowAttribute = bindFunction({
  library: "dwmapi.dll",
  entryPoint: "DwmGetWindowAttribute",
  parameters: [Win32Type.HANDLE, Win32Type.U32, Win32Type.POINTER, Win32Type.U32],
  returns: Win32Type.I32
});

/** The window's frame without the invisible resize border and shadow Windows adds to GetWindowRect, in physical pixels; undefined when DWM refuses. */
export function extendedFrameBounds(hwnd: bigint) {
  return withMemory({
    size: Win32Bytes.RECT,
    use(memory) {
      const result = dwmGetWindowAttribute([
        argHandle(hwnd),
        argU32(DwmWindowAttribute.EXTENDED_FRAME_BOUNDS),
        argPointer(memory),
        argU32(Win32Bytes.RECT)
      ]);
      const isRead = result.number >= 0;
      return isRead ? readRect({ memory }) : undefined;
    }
  });
}

/** Whether DWM keeps the window off the screen although it is visible (a hidden WinUI or UWP window). */
export function isCloaked(hwnd: bigint) {
  return withMemory({
    size: Win32Bytes.DWORD,
    use(memory) {
      const result = dwmGetWindowAttribute([
        argHandle(hwnd),
        argU32(DwmWindowAttribute.CLOAKED),
        argPointer(memory),
        argU32(Win32Bytes.DWORD)
      ]);
      return result.number >= 0 && memory.readU32(0) !== 0;
    }
  });
}
