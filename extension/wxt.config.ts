import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { installedExtensionDir } from "@gemini-live/protocol/app-data";
import { z } from "@gemini-live/protocol/zod";
import { defineConfig } from "wxt";

import { mirrorBuild } from "./scripts/mirror-build.ts";

const ICON_SIZE_SMALL = 16;
const ICON_SIZE_MEDIUM = 48;
const ICON_SIZE_LARGE = 128;
const BUILD_ID_RADIX = 36;

// `bun run build:dev`, which the app's dev run starts on every save (scripts/dev-build.ts)
const DEV_MODE = "development";
// WXT's output folder, each build in a subfolder named for its browser and mode
const OUT_DIR = ".output";

/**
 * Where a dev build hands over each finished build, and the app's dev run copies the extension to the
 * browsers from (`dev.extension` in app/winui.config.ts). A folder of its own beside WXT's, so a
 * release build (which empties its folder) never reaches the browsers in a dev run.
 */
export const DEV_HANDOFF_DIR = path.join(import.meta.dirname, OUT_DIR, "dev-handoff");

const { version } = z
  .looseObject({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8")));

const MANIFEST_FILE = "manifest.json";

// The name of the build the browsers load now, from the folder the app installs it to
function installedVersionName() {
  const manifestFile = path.join(installedExtensionDir(), MANIFEST_FILE);
  if (!existsSync(manifestFile)) {
    return undefined;
  }

  const manifest = z
    .looseObject({ version_name: z.string() })
    .safeParse(JSON.parse(readFileSync(manifestFile, "utf8")));
  return manifest.data?.version_name;
}

/**
 * The version, plus an id unique to this build: the running extension compares it with the one in
 * its folder (src/lib/session/self-update.ts), so every new build the app ships is noticed. A dev
 * build takes the name of the build the browsers already run: a changed manifest makes the dev run
 * reload the extension (Chrome reads it only on load), so a dev run taking over an installed app, or
 * a save that changed only the logic, swaps the code in live with no reload.
 */
function versionName(mode: string) {
  if (mode === DEV_MODE) {
    return installedVersionName() ?? `${version} dev`;
  }

  return `${version} build ${Date.now().toString(BUILD_ID_RADIX)}`;
}

// WXT loads its config from the default export.
export default defineConfig({
  srcDir: "src",
  outDir: OUT_DIR,
  webExt: {
    disabled: true
  },
  hooks: {
    // A dev build writes to WXT's folder for the mode, which it empties first; only the finished build
    // is mirrored into the handoff folder the app's dev run watches (scripts/mirror-build.ts)
    async "build:done"(wxt) {
      if (wxt.config.mode !== DEV_MODE) {
        return;
      }

      await mirrorBuild({
        from: wxt.config.outDir,
        to: DEV_HANDOFF_DIR
      });
    }
  },
  manifest: ({ mode }) => ({
    version,
    version_name: versionName(mode),
    name: "Gemini Live for Windows - Google session",
    description:
      "Keeps the Gemini Live desktop app signed in with this browser's Google session, and fresh as Google rotates it.",
    // Pins the extension ID to bejbkccodipbnbjeagmihnhnfadnjgeh - the only origin the app's
    // session link accepts (EXTENSION_ORIGIN in protocol/src/link.ts). The matching private key,
    // keys/chrome.pem, signs the release .crx and never enters git.
    key: "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAoYHf3ztGQprPgVj6UIc1aLr+xPvyEqlhvdtvGrDWGbBMu6xqSN0pq0DBAKZstX5nPc/xu0dmYbugMlTE6wqq0LkbtzPkJl9tMaZvu2nKEPAryQKKutQIhNeA7BJfHzN6IgZgDXEM3uAKLzE5QAsAKBDaJ26gI6HsIjBimOG59dsNed8+Ef0/SIfnuOZp/PRtcCrnJ8Sbj7ONWlITX0ywn7WXMl/uizmFxp2CEC1RKyv+2p+PqgwdDxo8q866h5lGOzNC3o2lq0El3N/+XIcSX77Rn3bRhTZ6Uc5E5xf3iYjg0TPGiQAk/QZoFQ84KTTAT19XsgSmUjwiapUAGm8bVQIDAQAB",
    // nativeMessaging: the app's native host (com.avi12.gemini_live) hands out the link's port and
    // token, wherever the browser installed this extension from.
    // storage and management: an install keeps its id and claim, and turns itself off once the user
    // has added the extension to another browser (src/lib/session/instance.ts).
    // scripting: reads the text the active tab shows, which the app hands Gemini with its picture
    // of the screen (src/lib/page/page-text.ts).
    // offscreen: the logic runs in an offscreen document the service worker keeps open (runner.html),
    // so a dev build swaps it with no reload (src/entrypoints/background.ts).
    permissions: ["cookies", "alarms", "nativeMessaging", "storage", "management", "scripting", "offscreen"],
    // Every site, for the active tab's text and its address and title. Both schemes, for the cookies
    // too: Chrome derives a cookie's access URL from its Secure flag, so cookies.getAll only returns
    // Google's non-Secure session cookies (SID, HSID, APISID) with an http:// grant. An https-only
    // grant silently drops them and the jar signs the app in as signed-out.
    host_permissions: ["*://*/*"],
    icons: {
      [ICON_SIZE_SMALL]: "icon/16.png",
      [ICON_SIZE_MEDIUM]: "icon/48.png",
      [ICON_SIZE_LARGE]: "icon/128.png"
    }
  })
});
