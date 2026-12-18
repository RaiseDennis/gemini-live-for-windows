import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { FrameEdge, frameEdgeOf } from "./frame-edges.ts";

describe("frame edges", () => {
  const bounds = {
    x: -1920,
    y: 0,
    width: 1920,
    height: 1080
  };

  test("the four strips line the display's edges without overlapping", () => {
    const strips = Object.values(FrameEdge).map(edge =>
      frameEdgeOf({
        bounds,
        edge,
        thickness: 6
      })
    );
    assert.deepEqual(strips, [
      {
        x: -1920,
        y: 0,
        width: 1920,
        height: 6
      },
      {
        x: -1920,
        y: 1074,
        width: 1920,
        height: 6
      },
      {
        x: -1920,
        y: 6,
        width: 6,
        height: 1068
      },
      {
        x: -6,
        y: 6,
        width: 6,
        height: 1068
      }
    ]);
  });

  test("a display shorter than two strips gets no side strips", () => {
    const side = frameEdgeOf({
      bounds: {
        ...bounds,
        height: 4
      },
      edge: FrameEdge.LEFT,
      thickness: 6
    });
    assert.equal(side.height, 0);
  });
});
