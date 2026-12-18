import path from "node:path";

import { startDev } from "winui-svelte/dev";

import { report } from "#dev/report.ts";
import { PILL_ROOT } from "#dev/window/module-server.ts";

import { startExtensionBuilds } from "./extension-builds.ts";

const REPO_ROOT = path.resolve(PILL_ROOT, "..");
const APP_ROOT = path.join(REPO_ROOT, "app");
const VITE_CONFIG_FILE = "vite.config.ts";

// `bun run dev` against the installed app, which Windows starts (Win+C), so nothing here launches it:
// winui-svelte's attached dev run serves the app's threads (`dev.threads` in app/winui.config.ts) over
// a named pipe and publishes them, with the page bridges' builds (`dev.builds`), to the app's dev run
// file, and the app loads its threads from there the next time it starts. Ctrl+C ends the run and
// removes the file, and the app goes back to its bundle when it next starts.
export async function runWatchApp() {
  const stopExtensionBuilds = startExtensionBuilds(REPO_ROOT);
  report(`the app loads its threads, the pill's included, from ${APP_ROOT} when it next starts; press Win+C`);
  report("saved files swap in place, bridges swap into their live pages, the extension into the browsers");
  try {
    return await startDev({
      root: APP_ROOT,
      attach: true,
      configFile: path.join(APP_ROOT, VITE_CONFIG_FILE)
    });
  } finally {
    stopExtensionBuilds();
  }
}
