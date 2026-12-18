import { argHandle, argPointer, argU32, bindFunction, Win32Type } from "./bind.ts";
import { readRect, Win32Bytes, withMemory } from "./memory.ts";

const DwmWindowAttribute = {
  EXTENDED_FRAME_BOUNDS: 9,
  CLOAKED: 14
} as const;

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
