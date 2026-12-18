// The runner page imports this file (session.js), and imports it again when a dev build changed it:
// definePageScript stops the earlier version and hands its parts (the link to the app) to this one.
import { definePageScript } from "winui-svelte/dev/page";

import { startSession } from "@/lib/session/session";
import { RunnerModule } from "@/lib/shell/contract";

// WXT discovers entrypoints by their default export; one bundled file, as the runner needs
export default defineUnlistedScript(() => {
  definePageScript({
    name: RunnerModule.SESSION,
    start: startSession
  });
});
