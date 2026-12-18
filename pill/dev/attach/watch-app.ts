import path from "node:path";

import { startDev } from "winui-svelte/dev";

import { report } from "#dev/report.ts";
import { PILL_ROOT } from "#dev/window/module-server.ts";

const APP_ROOT = path.join(PILL_ROOT, "..", "app");
const VITE_CONFIG_FILE = "vite.config.ts";

// `bun run dev` against the installed app, which Windows starts (Win+C), so nothing here launches it:
// winui-svelte's attached dev run serves the app's threads (`dev.threads` in app/winui.config.ts) over
// a named pipe, runs the page bridges' and the extension's builds (`dev.builds`), and publishes it all to
// the app's dev run file; an app started afterwards loads its threads from there, and one already
// running switches its workers, page scripts and extension over. Ctrl+C ends the run and removes the file.
export function runWatchApp() {
  report(`the app loads its threads, the pill's included, from ${APP_ROOT} when it next starts; press Win+C`);
  report("saved files swap in place, bridges swap into their live pages, the extension into the browsers");
  return startDev({
    root: APP_ROOT,
    attach: true,
    configFile: path.join(APP_ROOT, VITE_CONFIG_FILE)
  });
}
