import path from "node:path";

import { installedExtensionDir } from "@gemini-live/protocol/app-data";
import { PageScriptName } from "@gemini-live/protocol/page-scripts";
import { z } from "@gemini-live/protocol/zod";
import { defineConfig, ThreadFormat } from "winui-svelte/config";

import { BRIDGE_BUILDS, BRIDGES_OUT_DIR } from "../bridge/vite-builds.ts";
import { EXTENSION_DEV_BUILD } from "../extension/scripts/dev-build.ts";
import { DEV_HANDOFF_DIR } from "../extension/wxt.config.ts";
import { copyBuildAssets } from "../scripts/copy-build-assets.ts";
import { aliasPlugin } from "./alias.ts";
import { nodeResolvePlugin } from "./node-resolve-plugin.ts";
import { BRIDGE_FILES } from "./src/google/web-host/bridge-script.ts";
import { WorkerEntry } from "./src/wiring/dev/worker-entries.ts";

const PROJECT_ROOT = import.meta.dirname;
const SRC = path.join(PROJECT_ROOT, "src");

// How the threads ship, set by scripts/install.ps1: a dev install ships them in the runner format too, so a
// `bun run dev` started while the app already runs takes its threads over in place; a release (and any
// build that does not say) ships the plain bundle
const THREAD_FORMAT_VARIABLE = "GEMINI_LIVE_THREAD_FORMAT";
const threadFormat = z
  .enum(Object.values(ThreadFormat))
  .catch(ThreadFormat.BUNDLE)
  .parse(process.env[THREAD_FORMAT_VARIABLE]);

// main.js (the background entrypoint) starts the app, window.js is the UI thread (it carries the pill, the overlays and the
// Google pages), host.js is the browsers' native messaging host, audio-worker.js is the audio
// thread each conversation starts, uia-worker.js is the thread that reads another window's text,
// screen-capture-worker.js is the thread that grabs and encodes the screen frames, and camera-worker.js
// is winui-svelte's camera thread (Windows opens a camera only off the UI thread's apartment)
export default defineConfig({
  manifest: {
    name: "GeminiLive",
    description: "Gemini Live for Windows"
  },
  build: {
    threadFormat,
    entries: {
      window: path.join(SRC, "window.ts"),
      host: path.join(SRC, "host.ts"),
      [WorkerEntry.AUDIO]: path.join(SRC, "media", "audio", "audio-worker.ts"),
      [WorkerEntry.UIA]: path.join(SRC, "media", "screen-text", "uia-worker.ts"),
      [WorkerEntry.SCREEN_CAPTURE]: path.join(SRC, "media", "screen", "screen-capture-worker.ts"),
      [WorkerEntry.CAMERA]: path.join(SRC, "media", "camera", "camera-worker.ts")
    },
    outDirectory: "dist"
  },
  // What `bun run dev` (winui-svelte's attached dev run) serves the installed app the OS starts. The
  // threads: each one's whole code, the pill's included, is loaded from these sources through the dev
  // module server (loadThreadModule in entrypoints/background.ts and src/window.ts), and a saved file
  // swaps in place. The page bridges: built in watch mode (dev.builds), each rebuild swapped into its
  // live page by attachPageScript, keeping the page's state. The extension (wxt's dev build, which
  // pill/dev runs beside the dev run): each settled rebuild is copied to the folder the browsers load it
  // from and swapped into its runner page (attachExtension)
  dev: {
    configFile: "vite.config.ts",
    threads: {
      main: path.join("src", "wiring", "main-thread", "start-app.ts"),
      ui: path.join("src", "wiring", "ui-thread", "run-ui.ts")
    },
    builds: [...BRIDGE_BUILDS, EXTENSION_DEV_BUILD],
    pageScripts: Object.values(PageScriptName).map(name => ({
      name,
      file: path.join(BRIDGES_OUT_DIR, BRIDGE_FILES[name])
    })),
    extension: {
      buildDir: DEV_HANDOFF_DIR,
      installDir: installedExtensionDir()
    }
  },
  hooks: {
    async "build:done"({ root, outDirectory }) {
      await copyBuildAssets({
        root,
        outDirectory,
        hasLitert: true
      });
    }
  },
  vite: {
    plugins: [nodeResolvePlugin(PROJECT_ROOT), aliasPlugin()]
  }
});
