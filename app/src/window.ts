import { loadRunUi } from "@/wiring/dev/source-loader.ts";

// The UI-thread worker: everything WinUI lives here, and the main thread owns the state it shows
const runUi = await loadRunUi();
await runUi();
