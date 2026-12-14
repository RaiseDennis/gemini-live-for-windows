import path from "node:path";

import { defineConfig } from "winui-svelte/config";

import { copyBuildAssets } from "../scripts/copy-build-assets.ts";
import { SRC_ALIAS } from "./alias.ts";

const PROJECT_ROOT = import.meta.dirname;
const SRC = path.join(PROJECT_ROOT, "src");

export default defineConfig({
  manifest: {
    name: "GeminiLivePill",
    description: "The Gemini Live pill, a sidecar of the app"
  },
  build: {
    entries: {
      window: path.join(SRC, "window.ts")
    },
    outDirectory: "dist"
  },
  hooks: {
    async "build:done"({ root, outDirectory }) {
      await copyBuildAssets({
        root,
        outDirectory,
        hasLitert: false
      });
    }
  },
  vite: {
    resolve: {
      alias: SRC_ALIAS
    }
  }
});
