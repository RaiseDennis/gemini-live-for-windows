import { fileURLToPath } from "node:url";
import type { WorkerOptions } from "node:worker_threads";

import { spawnWorker } from "winui-svelte/dev/runtime";

import type { WorkerEntry } from "./worker-entries.ts";

// The `@/` alias hooks, which a worker run from source needs before its entry loads. Only a dev run
// reads it; the bundle has no aliases left, so there the path is never used.
const ALIAS_HOOKS = fileURLToPath(new URL("../../../test-alias.ts", import.meta.url));

/**
 * Starts a worker thread through winui-svelte's dev runtime: from the bundle, or in a dev run from
 * the repo's source, ending when a file it loaded is saved so its owner starts a new one at the next
 * use.
 */
export function spawnAppWorker({
  entry,
  url,
  ...options
}: WorkerOptions & {
  entry: WorkerEntry;
  url: URL;
}) {
  return spawnWorker({
    ...options,
    entry,
    url,
    preload: [ALIAS_HOOKS]
  });
}
