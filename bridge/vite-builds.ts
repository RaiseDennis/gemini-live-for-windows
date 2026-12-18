import path from "node:path";

import type { InlineConfig } from "vite";
import type { ViteDevBuildConfig } from "winui-svelte/config";

// How the page bridges are built, for the release build (build.mjs) and for `bun run dev` alike (the
// app's winui.config.ts hands these to winui-svelte's attached dev run as `dev.builds`, which rebuilds a
// bridge whenever one of its files is saved, and the app swaps the new bundle into its live page).
// Each bridge is one self-contained IIFE the app injects at document-start: its modules, the messaging
// package and Zod are bundled in.

const BRIDGE_ROOT = import.meta.dirname;
const IIFE_FORMAT = "iife";

/** The folder the bundles are written to, one `<name>.js` per bridge. */
export const BRIDGES_OUT_DIR = path.join(BRIDGE_ROOT, "dist");

// Each bridge's entry file lives in the folder named for the page it runs in
const BRIDGES = [
  {
    folder: "glic",
    name: "glic_bridge"
  },
  {
    folder: "home",
    name: "home_bridge"
  }
] as const;

// One bridge's build: the name its log lines carry, and the Vite config that bundles it
function bridgeBuild({ folder, name }: (typeof BRIDGES)[number]) {
  const vite = {
    root: BRIDGE_ROOT,
    configFile: false,
    publicDir: false,
    logLevel: "warn",
    // The bridges' own `@/` imports (tsconfig.json's paths); `@gemini-live/...` is a package, not this
    resolve: {
      alias: {
        "@": BRIDGE_ROOT
      }
    },
    // A page has no `process`; a library build leaves it in, so the bundled packages' checks are settled here
    define: {
      "process.env.NODE_ENV": JSON.stringify("production")
    },
    build: {
      outDir: BRIDGES_OUT_DIR,
      // Both bridges write to the one folder, so neither build may empty it
      emptyOutDir: false,
      target: "es2022",
      // Zod, which every bridge carries, is several times its minified size otherwise
      minify: true,
      lib: {
        entry: path.join(BRIDGE_ROOT, folder, `${name}.ts`),
        formats: [IIFE_FORMAT],
        name,
        fileName: () => `${name}.js`
      },
      rolldownOptions: {
        output: {
          // After minifying, which drops comments
          postBanner: `// GENERATED from bridge/${folder}/${name}.ts - edit the TypeScript, then \`bun run --cwd bridge build\`.`
        }
      }
    }
  } satisfies InlineConfig;
  const build: ViteDevBuildConfig = {
    name,
    vite
  };
  return build;
}

/** Every bridge's build. */
export const BRIDGE_BUILDS = BRIDGES.map(bridge => bridgeBuild(bridge));
