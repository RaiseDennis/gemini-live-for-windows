import { argAddress, argU32, argU64, bindFunction, Win32Type } from "@/win32/bind.ts";

import { MASK_BYTE } from "./frame-mask.ts";
import type { ByteSpan } from "./frame-mask.ts";

const fillMemory = bindFunction({
  library: "kernel32.dll",
  entryPoint: "RtlFillMemory",
  parameters: [Win32Type.POINTER, Win32Type.U64, Win32Type.U32],
  returns: Win32Type.VOID
});

/** Paints `spans` of a native frame buffer at `address` with the mask colour, one fill a span. */
export function paintNativeSpans({ address, spans }: { address: bigint; spans: readonly ByteSpan[] }) {
  for (const { offset, length } of spans) {
    fillMemory([argAddress(address + BigInt(offset)), argU64(BigInt(length)), argU32(MASK_BYTE)]);
  }
}
