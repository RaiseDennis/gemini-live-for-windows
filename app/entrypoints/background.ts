import { DevThread, loadThreadModule, onDevLog } from "winui-svelte/dev/runtime";
import { defineBackground } from "winui-svelte/entrypoints";

import { log } from "@/core/log/log.ts";
import { shippedDirectory, shippedFiles } from "@/wiring/main-thread/shipped-files.ts";
import { forwardToRunningApp } from "@/wiring/main-thread/triggers/forward-early.ts";

// While `bun run dev` runs, the main thread's code comes from the repo's source through the dev run
// (dev.threads in winui.config.ts), so a saved file swaps in place; otherwise it is the bundled one.
// A key press with the app already running is handed over first, before any of that code loads
export default defineBackground({
  async main() {
    if (await forwardToRunningApp()) {
      process.exit(0);
    }

    // Why a dev run was not taken goes to the app's log: a packaged app's stderr is read by no one
    onDevLog(entry => log.write(entry.message));
    const { startApp } = await loadThreadModule({
      thread: DevThread.MAIN,
      bundled: () => import("@/wiring/main-thread/start-app.ts")
    });
    await startApp({ files: shippedFiles({ directory: shippedDirectory({ entryDirectory: import.meta.dirname }) }) });
  }
});
