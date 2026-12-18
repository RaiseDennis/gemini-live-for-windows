// What the service worker's shell (src/entrypoints/background.ts) and the runner page agree on. The
// extension's logic runs in the runner, an offscreen document, so a dev run can import it again with no
// reload; an offscreen document has only chrome.runtime, so the shell forwards the events the logic
// listens to and makes the calls it needs. Bundled into the service worker too, so a change here reloads
// the extension.

/** The offscreen document that runs the logic (src/entrypoints/runner). */
export const RUNNER_PAGE = "runner.html";

/** The names the runner's modules declare to definePageScript. */
export enum RunnerModule {
  /** The link to the app and all it serves (src/entrypoints/session.ts). */
  SESSION = "session"
}

/** Each runner module's bundled file; the runner imports it again when a dev build changed it. */
export const RUNNER_MODULES = [
  {
    name: RunnerModule.SESSION,
    file: "session.js"
  }
];

/** The chrome.* events the shell forwards to the runner. */
export const ForwardedEvent = {
  /** Also what wakes the service worker when the browser starts, so the runner starts with it. */
  STARTUP: "runtime.onStartup",
  ALARM: "alarms.onAlarm",
  COOKIE_CHANGED: "cookies.onChanged",
  /** How the runner hears of an install the shell kept (StorageKey.PENDING_INSTALL). */
  STORAGE_CHANGED: "storage.onChanged"
} as const;

/** The chrome.* functions the shell calls for the runner (src/lib/shell/chrome-calls.ts types them). */
export const ExposedCall = {
  GET_ALL_COOKIES: "cookies.getAll",
  GET_COOKIE: "cookies.get",
  CREATE_ALARM: "alarms.create",
  GET_ALARM: "alarms.get",
  READ_STORAGE: "storage.local.get",
  WRITE_STORAGE: "storage.local.set",
  REMOVE_STORAGE: "storage.local.remove",
  GET_MANIFEST: "runtime.getManifest",
  RELOAD: "runtime.reload",
  // The one-shot form of native messaging: connectNative needs a context that holds a port, and an
  // offscreen document has no connectNative at all
  SEND_NATIVE_MESSAGE: "runtime.sendNativeMessage",
  SET_ENABLED: "management.setEnabled",
  GET_LAST_FOCUSED_WINDOW: "windows.getLastFocused",
  QUERY_TABS: "tabs.query",
  EXECUTE_SCRIPT: "scripting.executeScript"
} as const;
