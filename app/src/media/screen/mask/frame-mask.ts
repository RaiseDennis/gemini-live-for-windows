import { Bgra } from "@/media/bgra.ts";
import { clipToSurface } from "@/media/screen/capture-geometry.ts";
import type { PixelRect, PixelSize } from "@/media/screen/capture-geometry.ts";

// Mid-grey in every channel, so one byte paints BGRA (GDI) and RGBA (stream) frames alike: a flat
// neutral reads as "nothing here", where black could pass for a switched-off display and white for a blank page
export const MASK_BYTE = 0x80;

/** One run of bytes to paint: part of one row of a frame. */
export interface ByteSpan {
  offset: number;
  length: number;
}

/**
 * `rects` (physical pixels of the virtual screen) in the pixels of a frame of `size` that shows `area`
 * of the virtual screen, scaled as the frame is and widened to whole pixels so no sliver of a masked
 * window survives the scaling. Rects that miss the frame are dropped.
 */
export function rectsInFrame({ rects, area, size }: { rects: readonly PixelRect[]; area: PixelRect; size: PixelSize }) {
  const scaleX = size.width / area.width;
  const scaleY = size.height / area.height;
  return rects.flatMap(rect => {
    const left = Math.floor((rect.x - area.x) * scaleX);
    const top = Math.floor((rect.y - area.y) * scaleY);
    const clipped = clipToSurface({
      region: {
        x: left,
        y: top,
        width: Math.ceil((rect.x + rect.width - area.x) * scaleX) - left,
        height: Math.ceil((rect.y + rect.height - area.y) * scaleY) - top
      },
      size
    });
    return clipped ? [clipped] : [];
  });
}

/** Each row of each rect as a byte span of a top-down, unpadded 32-bit frame `width` pixels wide. */
export function rowSpans({ rects, width }: { rects: readonly PixelRect[]; width: number }) {
  const stride = width * Bgra.BYTES_PER_PIXEL;
  return rects.flatMap(rect =>
    Array.from(
      { length: rect.height },
      (_, row) =>
        ({
          offset: (rect.y + row) * stride + rect.x * Bgra.BYTES_PER_PIXEL,
          length: rect.width * Bgra.BYTES_PER_PIXEL
        }) satisfies ByteSpan
    )
  );
}

/** The spans of a frame of `size` showing `area` that cover `masks`, for a painter to fill with `MASK_BYTE`. */
export function maskSpans({ masks, area, size }: { masks: readonly PixelRect[]; area: PixelRect; size: PixelSize }) {
  return rowSpans({
    rects: rectsInFrame({
      rects: masks,
      area,
      size
    }),
    width: size.width
  });
}

/** Paints `spans` of frame bytes in JavaScript memory with the mask colour. */
export function paintSpans({ bytes, spans }: { bytes: Uint8Array; spans: readonly ByteSpan[] }) {
  for (const { offset, length } of spans) {
    bytes.fill(MASK_BYTE, offset, offset + length);
  }
}
