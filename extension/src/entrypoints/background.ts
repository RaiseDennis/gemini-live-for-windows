// Gemini Live for Windows - Google session link.
//
// The desktop app runs the real Gemini web client in its own WebView2, signed in with THIS
// browser's Google session. The browser stays the only owner of that session: Google rotates
// its auth cookies here (e.g. __Secure-1PSIDTS), on its own pages or when this extension asks it to,
// and every rotation is pushed straight to the app over a loopback WebSocket. The app never rotates
// the cookies itself, so the two can't invalidate each other.
//
// This service worker is only a shell: MV3 cannot replace a service worker's code without reloading
// the extension, so the logic runs in the runner page (src/entrypoints/runner), where a dev run swaps
// it live. The shell keeps that page open, forwards the events it listens to, makes the chrome.* calls
// it cannot (an offscreen document has only chrome.runtime), and keeps the one event that must not be
// missed while the runner starts.

import { defineExtensionShell } from "winui-svelte/dev/extension/shell";

import { ExposedCall, ForwardedEvent, RUNNER_PAGE } from "@/lib/shell/contract";
import { isHostRelay } from "@/lib/shell/relay";
import { StorageKey } from "@/lib/shell/storage-keys";

// WXT discovers entrypoints by their default export, so this one file is exempt from the
// named-exports rule.
export default defineBackground(() => {
  const shell = defineExtensionShell({
    runnerPage: RUNNER_PAGE,
    forward: Object.values(ForwardedEvent),
    expose: Object.values(ExposedCall)
  });
  const runnerUrl = browser.runtime.getURL(`/${RUNNER_PAGE}`);

  // The user dragging the folder onto this browser (again) claims the session for it. A forwarded
  // event can arrive before the runner's modules listen, so this one is stored for the runner to take
  // (src/lib/session/instance.ts)
  browser.runtime.onInstalled.addListener(async ({ reason, previousVersion }) => {
    await browser.storage.local.set({
      [StorageKey.PENDING_INSTALL]: {
        reason,
        previousVersion
      }
    });
  });

  // The runner hands over a message the app sent over the link (a dev swap); only the shell can run it
  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse: (response: unknown) => void) => {
    const isRunnerRelay = sender.url === runnerUrl && isHostRelay(message);
    if (!isRunnerRelay) {
      return undefined;
    }

    shell.handleHostMessage(message.message).then(sendResponse, (error: unknown) => {
      sendResponse({ error: error instanceof Error ? error.message : String(error) });
    });
    return true;
  });
});
