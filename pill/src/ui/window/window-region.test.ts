import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { orbRegionOf, restRegionOf } from "./window-region.ts";

const CLIENT = {
  width: 1008,
  height: 960
};
const SCALE = 2;
// The root fills the window's 480 device-independent pixels of height
const ROOT = {
  x: 0,
  y: 0,
  width: 504,
  height: 480
};

const RISE_ROOM = 24;

describe("window region", () => {
  it("at rest is what lies between the content's top and the rise room, in physical pixels", () => {
    const region = restRegionOf({
      scale: SCALE,
      client: CLIENT,
      room: RISE_ROOM,
      top: 100
    });
    assert.deepEqual(region, {
      x: 0,
      y: 200,
      width: 1008,
      height: 712
    });
  });

  it("is the orb with a small margin", () => {
    const region = orbRegionOf({
      pill: {
        x: 410,
        y: 396,
        width: 76,
        height: 76
      },
      root: ROOT,
      scale: SCALE,
      client: CLIENT
    });
    assert.deepEqual(region, {
      x: 818,
      y: 790,
      width: 156,
      height: 156
    });
  });
});
