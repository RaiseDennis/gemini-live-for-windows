import type { Logger } from "@/google/ports.ts";
import { fingerprint, hasSession, type SessionStore } from "@/google/session/cookies.ts";
import type { SessionSource } from "@/google/session/link/session-link.ts";
import { createDeferred, type createEmitter } from "@/lib/emitter.ts";
import { errorMessage, toError } from "@/lib/error-message.ts";

import type { GlicCommands } from "./glic-commands.ts";
import { type GlicHostEvent, GlicHostEventKind } from "./glic-events.ts";
import type { GlicState } from "./glic-state.ts";
import { GLIC_URL, type GlicWebHost } from "./glic-web-host.ts";
import type { GlicSession } from "./session/glic-session.ts";

const SEVERAL_BROWSERS_NOTICE = "Keep the Gemini Live extension on in only one browser";
// Longer than the page's own two deadlines together (15 s to boot, 30 s to start)
export const START_DEADLINE_MS = 50_000;
const DID_NOT_START_MESSAGE = "Gemini didn't start. Try again.";

// Warming the page up, starting and stopping Live on it
export function createGlicLifecycle({
  state,
  webHost,
  session,
  commands,
  store,
  link,
  events,
  log
}: {
  state: GlicState;
  webHost: GlicWebHost;
  session: GlicSession;
  commands: GlicCommands;
  store: SessionStore;
  link: SessionSource;
  events: ReturnType<typeof createEmitter<GlicHostEvent>>;
  log: Logger;
}) {
  // Boots the engine at app start with the saved session, so the first use doesn't wait for Chromium
  async function warmUp() {
    state.session = await store.load();
    state.sessionPrint = fingerprint(state.session);
    await webHost.ensureCore();
  }

  function announceSeveralBrowsers() {
    if (state.isActive) {
      events.emit({
        kind: GlicHostEventKind.NOTICE,
        notice: SEVERAL_BROWSERS_NOTICE
      });
    }
  }

  // No Live while the extension is on in several browsers. With one left, the page loads afresh,
  // since that browser's account may differ, and a wanted session starts once it has booted
  async function onSeveralBrowsers(isSeveral: boolean) {
    if (isSeveral) {
      // Stopping reports a state, so the notice goes after it
      await commands.sendStop();
      announceSeveralBrowsers();
      return;
    }

    state.isBooted = false;
    state.isUnavailable = false;
    webHost.core?.navigate(GLIC_URL);
  }

  link.onSeveralBrowsers(isSeveral => {
    onSeveralBrowsers(isSeveral).catch(error => log.write(`glic: ${errorMessage(error)}`));
  });

  // Starts Live; completes once Gemini is actually listening. The page reports its own failures, but only
  // while it runs, and one reported before Live was wanted is dropped. So a start also has a deadline,
  // which logs where the page ended up and loads it afresh for the next try. Waiting for a Google
  // session can take a while, so that isn't counted.
  function start() {
    state.isActive = true;
    state.ready = createDeferred<void>();
    const pending = state.ready.promise;
    const { ready } = state;
    log.write(`glic: start requested, booted=${state.isBooted}, signed in=${hasSession(state.session)}`);
    const deadline = setInterval(() => {
      const isWaitingForSession = state.isUnavailable || !hasSession(state.session) || link.isInSeveralBrowsers;
      if (isWaitingForSession) {
        return;
      }

      const page = URL.parse(webHost.core?.source ?? "");
      log.write(`glic: start timed out, booted=${state.isBooted}, page=${page?.host}${page?.pathname}`);
      ready.reject(new Error(DID_NOT_START_MESSAGE));
      events.emit({
        kind: GlicHostEventKind.FAILED,
        message: DID_NOT_START_MESSAGE
      });
      state.isBooted = false;
      webHost.core?.navigate(GLIC_URL);
    }, START_DEADLINE_MS);
    function clear() {
      clearInterval(deadline);
    }

    pending.then(clear, clear);

    if (link.isInSeveralBrowsers) {
      announceSeveralBrowsers();
    } else if (!webHost.core) {
      // a crash recovery gave up earlier; this is the retry. Navigation, then Booted, starts Live
      webHost.ensureCore().catch(error => {
        log.write(`glic: rebuild failed: ${errorMessage(error)}`);
        state.ready.reject(toError(error));
      });
    } else if (state.isUnavailable || !hasSession(state.session)) {
      session.waitForSession();
    } else if (state.isBooted) {
      void commands.sendStart();
    }

    return pending;
  }

  function stop() {
    state.isActive = false;
    state.ready.reject(new Error("stopped"));
    return commands.sendStop();
  }

  // The page's own microphone id (null = Windows' default); re-applied on every page load
  function setMicrophone(id: string | null) {
    state.microphoneId = id;
    return commands.sendMic(id);
  }

  // Remembered, so Live listening again (a resumed call) is muted again too
  function setMuted(isMuted: boolean) {
    state.isMuted = isMuted;
    return commands.sendMuted(isMuted);
  }

  // Forgets the Google session, saved and in the page, and loads the page signed out
  async function signOut() {
    state.session = [];
    state.sessionPrint = fingerprint([]);
    state.isBooted = false;
    state.isUnavailable = false;
    await store.save([]);
    // The profile keeps its cookies across runs, so it is cleared even if the page is not up yet
    await webHost.ensureCore();
    webHost.core?.clearCookies();
    webHost.core?.navigate(GLIC_URL);
  }

  return {
    warmUp,
    signOut,
    start,
    stop,
    setMicrophone,
    setMuted
  };
}
