import { workerData } from "node:worker_threads";

import { runOnUiThread } from "winui-svelte/thread";

import { errorMessage } from "@/lib/error-message.ts";
import { startUi } from "@/wiring/ui-thread/start-ui.ts";
import { uiWorkerDataSchema } from "@/wiring/ui-thread/ui-worker-data.ts";
import { writeLog } from "@/wiring/write-log.ts";

// The UI-thread worker's whole body. It lives in one module that window.ts loads (from the bundle, or
// from the repo's module server while `bun run dev` runs), so runOnUiThread, which installs the DOM the
// window draws with, comes from the same copy of winui-svelte as every component
export async function runUi() {
  await runOnUiThread(async () => {
    const parsedData = uiWorkerDataSchema.safeParse(workerData);
    if (!parsedData.success) {
      throw new Error(`the main thread passed the UI worker bad data: ${parsedData.error.message}`);
    }

    // runOnUiThread prints a failure to stderr, which a packaged app never shows: the log gets it first
    try {
      await startUi(parsedData.data);
    } catch (error) {
      writeLog(`ui thread failed: ${error instanceof Error ? (error.stack ?? error.message) : errorMessage(error)}`);
      throw error;
    }
  });
}
