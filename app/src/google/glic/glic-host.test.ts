import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import { PageScriptName } from "@gemini-live/protocol/page-scripts";

import { GlicMessage, PageError } from "@/google/protocols/glic.ts";

import { GlicHostEventKind } from "./glic-events.ts";
import { cookie, flush, pageSends, RECONNECT_GRACE_MS, REFRESH_GRACE_MS, setup } from "./glic-host-harness.ts";
import { START_DEADLINE_MS } from "./glic-lifecycle.ts";

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
});

afterEach(() => {
  mock.timers.reset();
});

describe("warm-up", () => {
  test("injects the saved session and loads glic", async () => {
    const { host, factory } = setup({ saved: [cookie("SID")] });
    await host.warmUp();
    const view = factory.latest;
    assert.deepEqual(
      view?.cookies[0]?.map(item => item.name),
      ["SID"]
    );
    assert.deepEqual(view?.navigations, ["https://gemini.google.com/glic"]);
    assert.deepEqual(view?.pageScripts, [
      {
        name: PageScriptName.GLIC,
        code: "bridge();"
      }
    ]);
  });
});

describe("starting Live", () => {
  test("waits for the page to boot, starts, and resolves once it is live", async () => {
    const { host, factory } = setup({ saved: [cookie("SID")] });
    await host.warmUp();
    const started = host.start();
    assert.equal(factory.latest?.requestsOf(GlicMessage.START).length, 0);

    pageSends({
      view: factory.latest,
      type: GlicMessage.BOOTED
    });
    await flush();
    assert.equal(factory.latest?.requestsOf(GlicMessage.START).length, 1);

    pageSends({
      view: factory.latest,
      type: GlicMessage.READY
    });
    await started;
  });

  test("gives up on a page that never boots, and loads it afresh", async () => {
    const { host, factory, events } = setup({ saved: [cookie("SID")] });
    await host.warmUp();
    const started = host.start();
    const loads = factory.latest?.navigations.length ?? 0;

    mock.timers.tick(START_DEADLINE_MS);
    await assert.rejects(started, /didn't start/);
    assert.equal(events.at(-1)?.kind, GlicHostEventKind.FAILED);
    assert.equal(factory.latest?.navigations.length, loads + 1);
  });

  test("with no session it asks the extension and says the setup is needed", async () => {
    const { host, events, requests } = setup();
    await host.warmUp();
    void host.start();
    assert.equal(requests.cookies, 1);
    assert.deepEqual(
      events.map(event => event.kind),
      [GlicHostEventKind.NOTICE, GlicHostEventKind.EXTENSION_NEEDED]
    );
    assert.deepEqual(events[0], {
      kind: GlicHostEventKind.NOTICE,
      notice: "One-time setup"
    });
  });

  test("a session the page rejects is refreshed, then the user is told to sign in", async () => {
    const { host, factory, events, requests } = setup({ saved: [cookie("SID")] });
    await host.warmUp();
    void host.start();
    pageSends({
      view: factory.latest,
      type: GlicMessage.ERROR,
      data: PageError.UNAVAILABLE
    });
    assert.equal(requests.refreshes, 1);
    mock.timers.tick(REFRESH_GRACE_MS);
    assert.deepEqual(events.at(-1), {
      kind: GlicHostEventKind.NOTICE,
      notice: "Sign in to Google"
    });
  });

  test("an extension that stays silent, removed or disabled, brings the setup steps back", async () => {
    const { host, factory, events } = setup({ saved: [cookie("SID")] });
    await host.warmUp();
    void host.start();
    pageSends({
      view: factory.latest,
      type: GlicMessage.ERROR,
      data: PageError.UNAVAILABLE
    });
    mock.timers.tick(RECONNECT_GRACE_MS);
    assert.deepEqual(events.at(-1), {
      kind: GlicHostEventKind.EXTENSION_NEEDED,
      isNeeded: true
    });
  });

  test("waits while the extension is on in several browsers, then loads the page afresh", async () => {
    const { host, factory, events, setSeveralBrowsers } = setup({ saved: [cookie("SID")] });
    await host.warmUp();
    setSeveralBrowsers(true);
    void host.start();
    assert.deepEqual(events.at(-1), {
      kind: GlicHostEventKind.NOTICE,
      notice: "Keep the Gemini Live extension on in only one browser"
    });
    const loads = factory.latest?.navigations.length ?? 0;
    setSeveralBrowsers(false);
    assert.equal(factory.latest?.navigations.length, loads + 1);
  });

  test("a new session from the browser is saved, injected and reloads a page that never booted", async () => {
    const { host, factory, saves, adopt } = setup();
    await host.warmUp();
    adopt([cookie("SID")]);
    adopt([cookie("SID")]);
    await flush();
    assert.equal(saves.length, 1);
    assert.deepEqual(
      factory.latest?.cookies.map(list => list.length),
      [0, 1]
    );
    assert.equal(factory.latest?.navigations.length, 2);
  });

  test("the first sign-in reloads a page that booted signed out, and Live starts on it", async () => {
    const { host, factory, adopt } = setup();
    await host.warmUp();
    pageSends({
      view: factory.latest,
      type: GlicMessage.BOOTED
    });
    void host.start();
    const loadsSignedOut = factory.latest?.navigations.length ?? 0;

    adopt([cookie("SID")]);
    await flush();
    assert.equal(factory.latest?.navigations.length, loadsSignedOut + 1);
  });

  test("signing out clears the page's cookies and the saved session", async () => {
    const { host, factory, saves } = setup({ saved: [cookie("SID")] });
    await host.warmUp();

    await host.signOut();
    assert.deepEqual(factory.latest?.cookies, []);
    assert.deepEqual(saves.at(-1), []);
  });

  test("reloads a booted page when the signed-in Google account changes, not on routine rotation", async () => {
    const { host, factory, adopt } = setup({ saved: [cookie("SID")] });
    await host.warmUp();
    pageSends({
      view: factory.latest,
      type: GlicMessage.BOOTED
    });
    await flush();
    const loadsAfterBoot = factory.latest?.navigations.length ?? 0;

    // Routine rotation: SID unchanged, short-lived token added
    adopt([cookie("SID"), cookie("__Secure-1PSIDTS")]);
    await flush();
    assert.equal(factory.latest?.navigations.length, loadsAfterBoot);

    // Account switch: SID value changed
    adopt([
      {
        ...cookie("SID"),
        value: "different-account"
      }
    ]);
    await flush();
    assert.equal(factory.latest?.navigations.length, loadsAfterBoot + 1);
  });
});
