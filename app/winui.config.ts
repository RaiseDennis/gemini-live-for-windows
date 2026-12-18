import path from "node:path";

import { PageScriptName } from "@gemini-live/protocol/page-scripts";
import { defineConfig } from "winui-svelte/config";

import { copyBuildAssets } from "../scripts/copy-build-assets.ts";
import { aliasPlugin } from "./alias.ts";
import { nodeResolvePlugin } from "./node-resolve-plugin.ts";
import { BRIDGE_FILES } from "./src/google/web-host/bridge-script.ts";
import { installedExtensionDir } from "./src/lib/paths.ts";
import { BRIDGES_BUILD, EXTENSION_BUILD } from "./src/wiring/dev/dev-builds.ts";
import { WorkerEntry } from "./src/wiring/dev/worker-entries.ts";

const PROJECT_ROOT = import.meta.dirname;
const SRC = path.join(PROJECT_ROOT, "src");
// The repo's root, which the bridges' build folder is relative to
const REPO_ROOT = "..";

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
  // What a dev run watches. The page bridges (bridge/build.mjs --watch rebuilds them): each rebuild is
  // swapped into its live page by attachPageScript, keeping the page's state. The extension (wxt's
  // dev build): each settled rebuild is copied to the folder the browsers load it from and swapped
  // into its runner page (attachExtension)
  dev: {
    pageScripts: Object.values(PageScriptName).map(name => ({
      name,
      file: path.join(REPO_ROOT, BRIDGES_BUILD, BRIDGE_FILES[name])
    })),
    extension: {
      buildDir: path.join(REPO_ROOT, EXTENSION_BUILD),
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
