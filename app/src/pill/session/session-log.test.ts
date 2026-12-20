import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { EngineKind, LiveEventKind, LiveStatus } from "@/contracts/live-engine.ts";
import { KeyTrigger } from "@/core/instance/key-trigger.ts";
import { started } from "@/pill/testing/expected-view.ts";
import { createFakePill, settle } from "@/pill/testing/fake-pill.ts";

function summariesOf(logs: readonly string[]) {
  return logs.filter(line => line.startsWith("session ended: "));
}

describe("a session in the log", () => {
  it("opens with what it runs on and closes with how it went", async () => {
    const pill = await started();
    for (const text of ["What", "What is this"]) {
      pill.engine.emit({
        kind: LiveEventKind.TRANSCRIPT,
        text,
        isUser: true
      });
    }
    pill.engine.emit({
      kind: LiveEventKind.TRANSCRIPT,
      text: "A window",
      isUser: false
    });
    for (const status of [LiveStatus.RESUMING, LiveStatus.RESUMING, LiveStatus.LISTENING]) {
      pill.engine.emit({
        kind: LiveEventKind.STATUS,
        status
      });
    }
    await pill.controller.onTrigger(KeyTrigger.TAP);

    assert.match(pill.logs.find(line => line.startsWith("setup: ")) ?? "", /^setup: app 1\.0\.0, Windows .+, engine Google/);
    const summaries = summariesOf(pill.logs);
    assert.equal(summaries.length, 1);
    assert.match(
      summaries[0] ?? "",
      /^session ended: by the user; lasted [\d.]+ s; live after [\d.]+ s; turns: you 1, Gemini 1; interrupted 1 times$/
    );
  });

  it("says once why a session never went live", async () => {
    const pill = createFakePill();
    pill.prepareNextEngine({ fail: new Error("Gemini didn't start") });
    await pill.controller.onTrigger(KeyTrigger.TAP);
    await settle();
    const summaries = summariesOf(pill.logs);
    assert.equal(summaries.length, 1);
    assert.match(summaries[0] ?? "", /^session ended: Gemini didn't start; .*never went live/);
  });

  it("says that the API key is missing", async () => {
    const pill = createFakePill({
      engineKind: EngineKind.API_KEY,
      hasApiKey: false
    });
    await pill.controller.onTrigger(KeyTrigger.TAP);
    assert.match(summariesOf(pill.logs)[0] ?? "", /^session ended: no API key is set/);
  });
});
