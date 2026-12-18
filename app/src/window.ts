import { DevThread, loadThreadModule } from "winui-svelte/dev/runtime";

// The UI-thread worker: everything WinUI lives here, and the main thread owns the state it shows. While
// `bun run dev` runs, its code comes from the repo's source through the dev run (dev.threads in
// winui.config.ts), so a saved file swaps in place; otherwise it is the bundled one
const { runUi } = await loadThreadModule({
  thread: DevThread.UI,
  bundled: () => import("@/wiring/ui-thread/run-ui.ts")
});
await runUi();
