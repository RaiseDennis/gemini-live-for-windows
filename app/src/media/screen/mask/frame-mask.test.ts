import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { MASK_BYTE, maskSpans, paintSpans, rectsInFrame, rowSpans } from "./frame-mask.ts";

// A display left of the primary one, captured whole and halved
const AREA = {
  x: -3840,
  y: -134,
  width: 3840,
  height: 2160
};
const HALF = {
  width: 1920,
  height: 1080
};

describe("rectsInFrame", () => {
  it("moves a window into the area's own pixels and scales it with the frame", () => {
    assert.deepEqual(
      rectsInFrame({
        rects: [
          {
            x: -3840 + 200,
            y: -134 + 100,
            width: 400,
            height: 60
          }
        ],
        area: AREA,
        size: HALF
      }),
      [
        {
          x: 100,
          y: 50,
          width: 200,
          height: 30
        }
      ]
    );
  });

  it("widens to whole pixels, so an odd edge is never left showing", () => {
    assert.deepEqual(
      rectsInFrame({
        rects: [
          {
            x: -3840 + 3,
            y: -134 + 3,
            width: 3,
            height: 3
          }
        ],
        area: AREA,
        size: HALF
      }),
      [
        {
          x: 1,
          y: 1,
          width: 2,
          height: 2
        }
      ]
    );
  });

  it("clips a window that hangs off the frame and drops one that misses it", () => {
    assert.deepEqual(
      rectsInFrame({
        rects: [
          {
            x: -20,
            y: -134 + 10,
            width: 100,
            height: 10
          },
          {
            x: 500,
            y: 500,
            width: 100,
            height: 100
          }
        ],
        area: AREA,
        size: HALF
      }),
      [
        {
          x: 1910,
          y: 5,
          width: 10,
          height: 5
        }
      ]
    );
  });

  it("keeps the scale of a region crop", () => {
    assert.deepEqual(
      rectsInFrame({
        rects: [
          {
            x: 110,
            y: 220,
            width: 40,
            height: 20
          }
        ],
        area: {
          x: 100,
          y: 200,
          width: 400,
          height: 200
        },
        size: {
          width: 200,
          height: 100
        }
      }),
      [
        {
          x: 5,
          y: 10,
          width: 20,
          height: 10
        }
      ]
    );
  });
});

describe("rowSpans", () => {
  it("is one span a row, four bytes a pixel", () => {
    assert.deepEqual(
      rowSpans({
        rects: [
          {
            x: 1,
            y: 2,
            width: 3,
            height: 2
          }
        ],
        width: 10
      }),
      [
        {
          offset: 2 * 40 + 4,
          length: 12
        },
        {
          offset: 3 * 40 + 4,
          length: 12
        }
      ]
    );
  });
});

describe("paintSpans", () => {
  it("greys exactly the masked pixels and nothing around them", () => {
    const size = {
      width: 4,
      height: 3
    };
    const bytes = new Uint8Array(size.width * size.height * 4);
    paintSpans({
      bytes,
      spans: maskSpans({
        masks: [
          {
            x: 1,
            y: 1,
            width: 2,
            height: 1
          }
        ],
        area: {
          x: 0,
          y: 0,
          ...size
        },
        size
      })
    });
    const painted = [...bytes.keys()].filter(index => bytes[index] === MASK_BYTE);
    assert.deepEqual(painted, [20, 21, 22, 23, 24, 25, 26, 27]);
  });
});
