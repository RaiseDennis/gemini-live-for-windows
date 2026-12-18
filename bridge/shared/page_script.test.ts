import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { PageScriptName } from "@gemini-live/protocol/page-scripts";
import { z } from "@gemini-live/protocol/zod";

import { guardedPart, installBridge } from "./page_script.ts";

// A bare top window: the page the bridges run in, as far as running a page script goes
interface FakeWindow {
  top: unknown;
  geminiLiveBridge?: { dispose(): unknown };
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

const counterPart = guardedPart({
  schema: z.object({ count: z.number() }),
  create: () => ({ count: 0 })
});

// The page scripts live on the global object for the whole run, so each test names its own parts
describe("a bridge as a page script", () => {
  beforeEach(() => {
    freshWindow();
  });

  test("a newer version undoes the earlier one and adopts its parts", () => {
    const undone: string[] = [];
    const counters: { count: number }[] = [];
    function runVersion(label: string) {
      installBridge({
        name: PageScriptName.GLIC,
        start({ installation, part }) {
          const counter = part("adopted", counterPart);
          counter.count += 1;
          counters.push(counter);
          installation.onDispose(() => undone.push(label));
        }
      });
    }

    runVersion("first");
    runVersion("second");
    assert.deepEqual(undone, ["first"]);
    assert.equal(counters[0], counters[1]);
    assert.equal(counters[1]?.count, 2);
  });

  test("a version that throws is undone, and the earlier one runs on with its parts", () => {
    const undone: string[] = [];
    const counters: { count: number }[] = [];
    installBridge({
      name: PageScriptName.GLIC,
      start({ installation, part }) {
        const counter = part("kept", counterPart);
        counter.count += 1;
        counters.push(counter);
        installation.onDispose(() => undone.push("first"));
      }
    });
    installBridge({
      name: PageScriptName.GLIC,
      start({ installation, part }) {
        installation.onDispose(() => undone.push("broken"));
        part("kept", counterPart);
        throw new Error("broken save");
      }
    });

    assert.deepEqual(undone, ["first", "broken"]);
    assert.equal(counters.length, 2);
    assert.equal(counters[0], counters[1]);
    assert.equal(counters[1]?.count, 2);
  });

  test("a part that fails its guard is made again", () => {
    installBridge({
      name: PageScriptName.HOME,
      start({ part }) {
        part("reshaped", counterPart);
      }
    });
    const labels: string[] = [];
    installBridge({
      name: PageScriptName.HOME,
      start({ part }) {
        const reshaped = part(
          "reshaped",
          guardedPart({
            schema: z.object({ label: z.string() }),
            create: () => ({ label: "made again" })
          })
        );
        labels.push(reshaped.label);
      }
    });

    assert.deepEqual(labels, ["made again"]);
  });

  test("never runs in a frame", () => {
    const frame = freshWindow();
    frame.top = {};
    let isStarted = false;
    installBridge({
      name: PageScriptName.HOME,
      start() {
        isStarted = true;
      }
    });

    assert.equal(isStarted, false);
  });

  test("undoes a bridge from before page scripts, so the two never run side by side", () => {
    const page = freshWindow();
    let isDisposed = false;
    page.geminiLiveBridge = {
      dispose() {
        isDisposed = true;
      }
    };
    installBridge({
      name: PageScriptName.HOME,
      start: () => undefined
    });

    assert.equal(isDisposed, true);
    assert.equal(page.geminiLiveBridge, undefined);
  });
});
