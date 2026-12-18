import { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";

import { getManifest, reloadExtension } from "@/lib/shell/chrome-calls";

import { markSelfReload } from "./instance";

const isManifest = createGuard(
  z.looseObject({
    version: z.string(),
    version_name: z.string().optional()
  })
);

/** Which build a manifest describes: its build-stamped version_name (wxt.config.ts), else its version. */
function buildOf(manifest: { version: string; version_name?: string | undefined }) {
  return manifest.version_name ?? manifest.version;
}

/** Whether the manifest on disk names another build than the one running. */
function isOtherBuild({ onDisk, running }: { onDisk: unknown; running: string }) {
  return isManifest(onDisk) && buildOf(onDisk) !== running;
}

/**
 * Reloads the whole extension as its own reload, not the user adding it again
 * (src/lib/session/instance.ts). The reload waits a turn, so a reply to the app goes out first.
 */
export async function reloadSoon() {
  await markSelfReload();
  setTimeout(() => {
    // The shell goes with the reload, so its answer never comes
    reloadExtension().catch(() => undefined);
  }, 0);
}

/**
 * Reloads when the app has put another build in the folder this extension was loaded from. An
 * unpacked extension's files are read from disk, so its manifest there says what is waiting; whether
 * a reload is coming.
 */
export async function reloadIfUpdated() {
  const response = await fetch(browser.runtime.getURL("/manifest.json"));
  const onDisk: unknown = await response.json();
  const isOutdated = isOtherBuild({
    onDisk,
    running: buildOf(await getManifest())
  });
  if (isOutdated) {
    await reloadSoon();
  }

  return isOutdated;
}
