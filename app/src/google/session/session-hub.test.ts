import assert from "node:assert/strict";
import { test } from "node:test";

import type { BrowserCookie } from "@gemini-live/protocol/link";
import { ConnectionMethod } from "@gemini-live/protocol/view";

import type { SessionSource } from "./link/session-link.ts";
import { createSessionHub } from "./session-hub.ts";

test("the extension's cookies count only while the extension is the chosen way", () => {
  const listeners: ((cookies: readonly BrowserCookie[]) => void)[] = [];
  const link: SessionSource = {
    isExtensionConnected: true,
    isInSeveralBrowsers: false,
    onSeveralBrowsers: () => () => undefined,
    onCookies(listener) {
      listeners.push(listener);
      return () => undefined;
    },
    onConnected: () => () => undefined,
    requestCookies: () => undefined,
    requestRefresh: () => undefined
  };
  const hub = createSessionHub(link);
  const received: number[] = [];
  hub.source.onCookies(cookies => received.push(cookies.length));
  function sendFromExtension() {
    for (const listener of listeners) {
      listener([]);
    }
  }

  hub.setGoogleWay(ConnectionMethod.EXTENSION);
  sendFromExtension();
  assert.equal(received.length, 1);

  hub.adoptLocalSession([]);
  sendFromExtension();
  assert.equal(received.length, 2);
  assert.equal(hub.source.isExtensionConnected, false);
});
