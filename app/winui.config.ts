import path from "node:path";

import { defineConfig } from "winui-svelte/config";

import { copyBuildAssets } from "../scripts/copy-build-assets.ts";
import { aliasPlugin } from "./alias.ts";
import { nodeResolvePlugin } from "./node-resolve-plugin.ts";
import { WorkerSource } from "./src/wiring/dev/dev-workers.ts";

const PROJECT_ROOT = import.meta.dirname;
const SRC = path.join(PROJECT_ROOT, "src");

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
      "audio-worker": path.join(PROJECT_ROOT, WorkerSource.AUDIO),
      "uia-worker": path.join(PROJECT_ROOT, WorkerSource.UIA),
      "screen-capture-worker": path.join(PROJECT_ROOT, WorkerSource.SCREEN_CAPTURE),
      "camera-worker": path.join(PROJECT_ROOT, WorkerSource.CAMERA)
    },
    outDirectory: "dist"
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
