import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { BRIDGE_SWAP_REPORT_KEY } from "@gemini-live/protocol/bridge-swap";

import { BridgeKind, installPageBridge, takeOverPage } from "./page_bridge.ts";

// A bare top window: the page the bridges run in, as far as taking it over goes
interface FakeWindow {
  top: unknown;
  glicBridgeInstalled?: boolean;
}

function freshWindow() {
  const page: FakeWindow = { top: undefined };
  page.top = page;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: page
  });
  return page;
}

describe("taking over the page", () => {
  beforeEach(() => {
    freshWindow();
  });

  test("the first bridge gets a fresh installation and nothing handed over", () => {
    const page = takeOverPage(BridgeKind.GLIC);
    assert.ok(page);
    assert.equal(page.handover, undefined);
    assert.equal(page.installation.isDisposed, false);
  });

  test("a newer bridge undoes the one before and gets what it handed over", () => {
    const first = takeOverPage(BridgeKind.GLIC);
    assert.ok(first);
    first.publish(() => ({ isSessionActive: true }));

    const second = takeOverPage(BridgeKind.GLIC);
    assert.ok(second);
    assert.equal(first.installation.isDisposed, true);
    assert.deepEqual(second.handover, { isSessionActive: true });
  });

  test("a bridge whose hand-over throws is still undone, and the next starts afresh", () => {
    const first = takeOverPage(BridgeKind.HOME);
    assert.ok(first);
    first.publish(() => {
      throw new Error("broken");
    });

    const second = takeOverPage(BridgeKind.HOME);
    assert.ok(second);
    assert.equal(first.installation.isDisposed, true);
    assert.equal(second.handover, undefined);
  });

  test("never runs in a frame, nor beside a bridge from before hot swapping", () => {
    const frame = freshWindow();
    frame.top = {};
    assert.equal(takeOverPage(BridgeKind.GLIC), undefined);

    const legacy = freshWindow();
    legacy.glicBridgeInstalled = true;
    assert.equal(takeOverPage(BridgeKind.GLIC), undefined);
  });
});

describe("installing a bridge", () => {
  beforeEach(() => {
    freshWindow();
  });

  test("reports what the new bridge rebuilt", () => {
    installPageBridge({
      kind: BridgeKind.GLIC,
      install: () => () => ({ live: 1 })
    });
    installPageBridge({
      kind: BridgeKind.GLIC,
      install({ rebuilt }) {
        rebuilt("host.adopted");
        return () => undefined;
      }
    });
    assert.deepEqual(window[BRIDGE_SWAP_REPORT_KEY], {
      isInstalled: true,
      rebuilt: ["host.adopted"]
    });
  });

  test("an install that throws is undone and reported, and the handover waits for the next bridge", () => {
    installPageBridge({
      kind: BridgeKind.GLIC,
      install: () => () => ({ live: 1 })
    });
    const undone: string[] = [];
    installPageBridge({
      kind: BridgeKind.GLIC,
      install({ installation }) {
        installation.onDispose(() => undone.push("patch"));
        throw new Error("broken save");
      }
    });
    assert.deepEqual(undone, ["patch"]);
    assert.deepEqual(window[BRIDGE_SWAP_REPORT_KEY], {
      isInstalled: false,
      rebuilt: [],
      error: "broken save"
    });

    const handed: unknown[] = [];
    installPageBridge({
      kind: BridgeKind.GLIC,
      install({ handover }) {
        handed.push(handover);
        return () => undefined;
      }
    });
    assert.deepEqual(handed, [{ live: 1 }]);
  });
});
