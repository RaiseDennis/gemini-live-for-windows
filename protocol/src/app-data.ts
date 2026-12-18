import operatingSystem from "node:os";
import path from "node:path";

const APP_DATA_FOLDER = "GeminiLive";
const BROWSER_FOLDER = ".gemini-live";
const EXTENSION_FOLDER = "extension";

/** The folder the browsers' parts live in; not under AppData, so an MSIX install doesn't virtualize it away from the browser. */
export function browserDir() {
  return path.join(operatingSystem.homedir(), BROWSER_FOLDER);
}

/**
 * The folder the user drags onto the extensions page, which the browser keeps loading the extension
 * from: the app installs each build there, and the extension's dev build reads which build it is.
 */
export function installedExtensionDir() {
  return path.join(browserDir(), EXTENSION_FOLDER);
}

/** The app's data folder (%LOCALAPPDATA%\GeminiLive), which the dev tools find it by as well. */
export function appDataDir({ env = process.env }: { env?: NodeJS.ProcessEnv } = {}) {
  const base = env["LOCALAPPDATA"] ?? path.join(operatingSystem.homedir(), "AppData", "Local");
  return path.join(base, APP_DATA_FOLDER);
}
