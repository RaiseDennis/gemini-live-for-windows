import { defineBackground } from "winui-svelte/entrypoints";

import { loadStartApp } from "@/wiring/dev/source-loader.ts";
import { shippedDirectory, shippedFiles } from "@/wiring/main-thread/shipped-files.ts";

// While `bun run dev` runs, the app's code comes from the repo's source rather than the bundle
export default defineBackground({
  async main() {
    const startApp = await loadStartApp();
    await startApp({ files: shippedFiles({ directory: shippedDirectory({ entryDirectory: import.meta.dirname }) }) });
  }
});
