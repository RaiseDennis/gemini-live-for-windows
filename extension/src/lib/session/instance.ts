// Which install this is, and whether the user chose it: dragging the folder onto a browser's
// extensions page (again) claims the session for that browser, and the app retires the extension in
// every other one. Our own reloads (src/lib/session/self-update.ts) are told apart, so they claim nothing.
import type { ExtensionInstance } from "@gemini-live/protocol/link";
import { z } from "@gemini-live/protocol/zod";

import { disableExtension, getManifest, readStorage, removeStorage, writeStorage } from "@/lib/shell/chrome-calls";
import { StorageKey } from "@/lib/shell/storage-keys";

/** The onInstalled reasons that mean the extension was (re)loaded from its folder. */
enum InstallReason {
  INSTALL = "install",
  UPDATE = "update"
}

const installSchema = z.object({
  reason: z.string(),
  previousVersion: z.string().optional()
});
type Install = z.infer<typeof installSchema>;

const storedSchema = z.object({
  [StorageKey.INSTANCE_ID]: z.string().min(1).optional(),
  [StorageKey.CLAIMED_AT]: z.number().optional(),
  [StorageKey.SELF_RELOAD]: z.boolean().optional(),
  [StorageKey.PENDING_INSTALL]: installSchema.optional()
});

// A storage.onChanged that set the install the shell keeps
const pendingInstallChangeSchema = z.looseObject({
  [StorageKey.PENDING_INSTALL]: z.looseObject({ newValue: installSchema })
});

async function readStored() {
  const parsed = storedSchema.safeParse(await readStorage(Object.values(StorageKey)));
  return parsed.success ? parsed.data : {};
}

/** This install's id, made the first time it is asked for, and when the user last added it. */
export async function readInstance() {
  const stored = await readStored();
  const id = stored[StorageKey.INSTANCE_ID] ?? crypto.randomUUID();
  if (stored[StorageKey.INSTANCE_ID] === undefined) {
    await writeStorage({ [StorageKey.INSTANCE_ID]: id });
  }

  const instance: ExtensionInstance = {
    id,
    claimedAt: stored[StorageKey.CLAIMED_AT] ?? null
  };
  return instance;
}

/** Marks the reload about to happen as this extension's own. */
export async function markSelfReload() {
  await writeStorage({ [StorageKey.SELF_RELOAD]: true });
}

/**
 * Records the user adding this install, from onInstalled: a fresh install, or the same version
 * loaded again (a re-drag) that we did not reload ourselves. A new version is the app's update.
 * Whether it was a claim.
 */
async function recordInstall({ reason, previousVersion }: Install) {
  const stored = await readStored();
  await writeStorage({ [StorageKey.SELF_RELOAD]: false });
  const { version } = await getManifest();
  const isReloadedByUser =
    reason === InstallReason.UPDATE && !stored[StorageKey.SELF_RELOAD] && previousVersion === version;
  const isClaim = reason === InstallReason.INSTALL || isReloadedByUser;
  if (isClaim) {
    await writeStorage({ [StorageKey.CLAIMED_AT]: Date.now() });
  }

  return isClaim;
}

/** Whether a forwarded storage.onChanged is the shell keeping an install for the runner. */
export function isPendingInstallChange(changes: unknown) {
  return pendingInstallChangeSchema.safeParse(changes).success;
}

/**
 * Takes the install the shell kept (src/entrypoints/background.ts), if there is one, and records it;
 * whether it claimed the session. Taken once: it is removed as it is read.
 */
export async function takePendingInstall() {
  const pending = (await readStored())[StorageKey.PENDING_INSTALL];
  if (pending === undefined) {
    return false;
  }

  await removeStorage([StorageKey.PENDING_INSTALL]);
  return recordInstall(pending);
}

/** The user added the extension to another browser since: turn this one off there. */
export async function retire() {
  await disableExtension();
}
