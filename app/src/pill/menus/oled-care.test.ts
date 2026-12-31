import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { PillActionKind } from "@gemini-live/protocol/view";

import { KeyTrigger } from "@/core/instance/key-trigger.ts";
import { started } from "@/pill/testing/expected-view.ts";
import { SECONDARY } from "@/pill/testing/fake-monitors.ts";
import { createFakePill, settle } from "@/pill/testing/fake-pill.ts";

function framesDrawn(calls: readonly string[]) {
  return calls.filter(call => call.startsWith("cover"));
}

describe("OLED care", () => {
  it("is off until it is turned on", async () => {
    const pill = await started();
    assert.equal(pill.controller.view()?.isOledCareOn, false);
    assert.deepEqual(framesDrawn(pill.calls), ["cover 1"]);
  });

  it("takes the frame of a running conversation away, and puts it back", async () => {
    const pill = await started();
    await pill.controller.apply({
      kind: PillActionKind.SET_OLED_CARE,
      isOn: true
    });
    assert.equal(pill.world.isOledCareOn, true);
    assert.equal(pill.controller.view()?.isOledCareOn, true);
    assert.equal(pill.calls.at(-1), "hideBorder");

    await pill.controller.apply({
      kind: PillActionKind.SET_OLED_CARE,
      isOn: false
    });
    assert.equal(pill.controller.view()?.isOledCareOn, false);
    assert.equal(pill.calls.at(-1), "cover 1");
  });

  it("starts and shares another display with no frame while it is on", async () => {
    const pill = createFakePill();
    pill.world.isOledCareOn = true;
    await pill.controller.onTrigger(KeyTrigger.TAP);
    await settle();
    await pill.controller.apply({
      kind: PillActionKind.SHARE,
      displayId: SECONDARY.deviceName
    });
    assert.equal(pill.controller.view()?.sharedDisplay, SECONDARY.deviceName);
    assert.deepEqual(framesDrawn(pill.calls), []);
  });

  it("draws no frame when it is turned off with no conversation", async () => {
    const pill = createFakePill();
    pill.world.isOledCareOn = true;
    await pill.controller.apply({
      kind: PillActionKind.SET_OLED_CARE,
      isOn: false
    });
    assert.deepEqual(framesDrawn(pill.calls), []);
  });
});
