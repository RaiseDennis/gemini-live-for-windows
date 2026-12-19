import type { BrowserCookie } from "@gemini-live/protocol/link";
import { ConnectionMethod, type GoogleWay } from "@gemini-live/protocol/view";

import { createEmitter } from "@/lib/emitter.ts";

import type { SessionSource } from "./link/session-link.ts";

// Combines the companion browser extension's session link with in-app WebView2 sign-in behind one
// SessionSource, so glic and Home receive cookies identically from either source. The extension counts
// only while it is the way the person chose: a sideloaded one is otherwise ignored, or its browser's
// account would replace the one signed in here
export function createSessionHub(link: SessionSource) {
  const cookiesEmitter = createEmitter<readonly BrowserCookie[]>();
  const connectedEmitter = createEmitter<undefined>();
  let isExtensionChosen = false;

  link.onCookies(cookies => {
    if (isExtensionChosen) {
      cookiesEmitter.emit(cookies);
    }
  });
  link.onConnected(() => {
    if (isExtensionChosen) {
      connectedEmitter.emit(undefined);
    }
  });

  const source: SessionSource = {
    get isExtensionConnected() {
      return isExtensionChosen && link.isExtensionConnected;
    },
    get isInSeveralBrowsers() {
      return isExtensionChosen && link.isInSeveralBrowsers;
    },
    onSeveralBrowsers: listener => link.onSeveralBrowsers(isSeveral => listener(isExtensionChosen && isSeveral)),
    onCookies: listener => cookiesEmitter.subscribe(listener),
    onConnected: listener => connectedEmitter.subscribe(() => listener()),
    requestCookies() {
      if (isExtensionChosen) {
        link.requestCookies();
      }
    },
    requestRefresh() {
      if (isExtensionChosen) {
        link.requestRefresh();
      }
    }
  };

  function setGoogleWay(way: GoogleWay) {
    const isChosenNow = way === ConnectionMethod.EXTENSION;
    const isNewlyChosen = isChosenNow && !isExtensionChosen;
    isExtensionChosen = isChosenNow;

    // What it sent while it was ignored is asked for again
    if (isNewlyChosen && link.isExtensionConnected) {
      connectedEmitter.emit(undefined);
      link.requestCookies();
    }
  }

  return {
    source,
    setGoogleWay,
    adoptLocalSession(cookies: readonly BrowserCookie[]) {
      // Signing in here chooses against the extension before the pill says so
      isExtensionChosen = false;
      connectedEmitter.emit(undefined);
      cookiesEmitter.emit(cookies);
    }
  };
}
