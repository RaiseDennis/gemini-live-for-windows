import path from "node:path";
import { Worker } from "node:worker_threads";

import { readPillDevMarker } from "@gemini-live/protocol/pill-dev";
import { z } from "@gemini-live/protocol/zod";

// No "@/" imports here: app/source-worker.ts loads this file before the alias hooks are in place

/** Each worker thread's entry module, from the app package's root: winui.config.ts bundles each one. */
export const WorkerSource = {
  AUDIO: "src/media/audio/audio-worker.ts",
  UIA: "src/media/screen-text/uia-worker.ts",
  SCREEN_CAPTURE: "src/media/screen/screen-capture-worker.ts",
  CAMERA: "src/media/camera/camera-worker.ts"
} as const;
export type WorkerSource = (typeof WorkerSource)[keyof typeof WorkerSource];

// What app/source-worker.ts is started with: the entry it runs from source
export const sourceWorkerDataSchema = z.object({ entry: z.enum(WorkerSource) });
export type SourceWorkerData = z.infer<typeof sourceWorkerDataSchema>;

// The bootstrap that runs a worker's entry from the repo's source, from the repo's root
const SOURCE_WORKER_FILE = path.join("app", "source-worker.ts");

/**
 * Starts a worker thread from its bundled file, or, while `bun run dev` runs (its marker), from the
 * repo's source, as the app's two threads do (source-loader.ts). The bundle beside the installed app
 * is only as new as the last install, so a worker started from it ran code the repo had moved on from.
 */
export function spawnWorker({ url, source }: { url: URL; source: WorkerSource }) {
  const marker = readPillDevMarker();
  if (!marker) {
    return new Worker(url);
  }

  const workerData: SourceWorkerData = { entry: source };
  return new Worker(path.join(marker.repoRoot, SOURCE_WORKER_FILE), { workerData });
}
