import { DevThread, loadThreadModule } from "winui-svelte/dev/runtime";
import { defineBackground } from "winui-svelte/entrypoints";

import { shippedDirectory, shippedFiles } from "@/wiring/main-thread/shipped-files.ts";

// While `bun run dev` runs, the main thread's code comes from the repo's source through the dev run
// (dev.threads in winui.config.ts), so a saved file swaps in place; otherwise it is the bundled one
export default defineBackground({
  async main() {
    const { startApp } = await loadThreadModule({
      thread: DevThread.MAIN,
      bundled: () => import("@/wiring/main-thread/start-app.ts")
    });
    await startApp({ files: shippedFiles({ directory: shippedDirectory({ entryDirectory: import.meta.dirname }) }) });
  }
});
