// Bundles the TypeScript page bridges to the plain JS the app embeds and injects at document-start.
// How each one is built lives in vite-builds.ts, which `bun run dev` builds in watch mode too (the
// app's winui.config.ts hands it to winui-svelte's dev run), so the release and a dev run bundle the
// bridges the same way. Run via `bun run build` (type-checks first) or directly with `node build.mjs`.
import { build } from "vite";

import { BRIDGE_BUILDS } from "./vite-builds.ts";

for (const { name, vite } of BRIDGE_BUILDS) {
  // A failed build rejects, which ends this script with an error
  await build(vite);
  console.log(`bundled ${name}.js`);
}
