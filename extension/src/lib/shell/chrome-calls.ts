// The chrome.* functions the runner's modules use. An offscreen document has only chrome.runtime, so
// each call goes through the service worker's shell (ExposedCall), and what comes back is checked here.
import { z } from "@gemini-live/protocol/zod";
import { callExtensionApi } from "winui-svelte/dev/extension";

import { ExposedCall } from "./contract";
import type { StorageKey } from "./storage-keys";

const cookieSchema = z.looseObject({
  name: z.string(),
  value: z.string(),
  domain: z.string(),
  path: z.string(),
  secure: z.boolean(),
  httpOnly: z.boolean(),
  sameSite: z.string(),
  expirationDate: z.number().optional()
});
export type ChromeCookie = z.infer<typeof cookieSchema>;

/** A cookie change as cookies.onChanged reports it. */
export const cookieChangeSchema = z.looseObject({ cookie: cookieSchema });

/** An alarm as alarms.onAlarm and alarms.get report it. */
export const alarmSchema = z.looseObject({ name: z.string() });

const manifestSchema = z.looseObject({
  version: z.string(),
  version_name: z.string().optional()
});

const windowSchema = z.looseObject({
  id: z.number().optional(),
  focused: z.boolean()
});

const tabSchema = z.looseObject({
  id: z.number().optional(),
  url: z.string().optional(),
  title: z.string().optional()
});

// An injected file's result is the value its last statement left (src/entrypoints/page-text.ts)
const injectionSchema = z.looseObject({ result: z.string().optional() });

export async function getAllCookies(filter: { domain: string } | { url: string }) {
  const cookies = await callExtensionApi({
    path: ExposedCall.GET_ALL_COOKIES,
    args: [filter]
  });
  return z.array(cookieSchema).parse(cookies);
}

/** One cookie, or null when the browser has none by that name there. */
export async function getCookie(details: { url: string; name: string }) {
  const cookie = await callExtensionApi({
    path: ExposedCall.GET_COOKIE,
    args: [details]
  });
  return cookieSchema.nullish().parse(cookie);
}

/** When an alarm fires: once at `when`, or every `periodInMinutes`. */
interface AlarmInfo {
  when?: number;
  periodInMinutes?: number;
}

export async function createAlarm({ name, info }: { name: string; info: AlarmInfo }) {
  await callExtensionApi({
    path: ExposedCall.CREATE_ALARM,
    args: [name, info]
  });
}

/** The alarm by that name, or undefined when none is waiting. */
export async function getAlarm(name: string) {
  const alarm = await callExtensionApi({
    path: ExposedCall.GET_ALARM,
    args: [name]
  });
  return alarmSchema.optional().parse(alarm);
}

/** The stored values of these keys, unchecked: each reader parses its own. */
export function readStorage(keys: readonly StorageKey[]) {
  return callExtensionApi({
    path: ExposedCall.READ_STORAGE,
    args: [keys]
  });
}

export async function writeStorage(items: Partial<Record<StorageKey, string | number | boolean>>) {
  await callExtensionApi({
    path: ExposedCall.WRITE_STORAGE,
    args: [items]
  });
}

export async function removeStorage(keys: readonly StorageKey[]) {
  await callExtensionApi({
    path: ExposedCall.REMOVE_STORAGE,
    args: [keys]
  });
}

/** The manifest the running extension loaded with. */
export async function getManifest() {
  return manifestSchema.parse(await callExtensionApi({ path: ExposedCall.GET_MANIFEST }));
}

/** Reloads the whole extension; the answer never comes, since the shell goes with it. */
export async function reloadExtension() {
  await callExtensionApi({ path: ExposedCall.RELOAD });
}

/** One message to a native messaging host and its one reply; the browser starts the host for it. */
export function sendNativeMessage({ application, message }: { application: string; message: object }) {
  return callExtensionApi({
    path: ExposedCall.SEND_NATIVE_MESSAGE,
    args: [application, message]
  });
}

/** Turns this extension off in this browser. */
export async function disableExtension() {
  await callExtensionApi({
    path: ExposedCall.SET_ENABLED,
    args: [browser.runtime.id, false]
  });
}

export async function getLastFocusedWindow() {
  return windowSchema.parse(await callExtensionApi({ path: ExposedCall.GET_LAST_FOCUSED_WINDOW }));
}

export async function queryTabs(query: { active: boolean; windowId?: number | undefined }) {
  const tabs = await callExtensionApi({
    path: ExposedCall.QUERY_TABS,
    args: [query]
  });
  return z.array(tabSchema).parse(tabs);
}

/** Runs an extension file in a tab's top frame; what its last statement left, per frame. */
export async function executeScriptFile({ tabId, file }: { tabId: number; file: string }) {
  const injections = await callExtensionApi({
    path: ExposedCall.EXECUTE_SCRIPT,
    args: [
      {
        target: {
          tabId
        },
        files: [file]
      }
    ]
  });
  return z.array(injectionSchema).parse(injections);
}
