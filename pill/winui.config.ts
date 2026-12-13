import path from "node:path";

import { defineConfig } from "winui-svelte/config";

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
      main: path.join(SRC, "main.ts"),
      window: path.join(SRC, "window.ts")
    },
    outDirectory: "dist"
  },
  vite: {
    resolve: {
      alias: SRC_ALIAS
    }
  }
});
