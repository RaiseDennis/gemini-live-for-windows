// The offscreen document the service worker's shell keeps open: it runs the extension's logic, and on a
// dev swap imports the changed modules again, which a service worker cannot do.
import { runExtensionModules } from "winui-svelte/dev/extension";

import { RUNNER_MODULES } from "@/lib/shell/contract";

runExtensionModules({ modules: RUNNER_MODULES }).catch((error: unknown) => {
  console.error("Gemini Live session: the runner could not load its modules", error);
});
