import { defineConfig } from "vite";
import { winuiSvelte } from "winui-svelte/vite";

// The dev module server's config (`dev.configFile` in winui.config.ts). winui-svelte puts winui.config.ts's
// own `vite` (the `@/` alias and the node-resolve plugin) on top of this, for the dev run and a runner-format
// build alike, so only what is not there belongs here
export default defineConfig({
  plugins: [winuiSvelte()]
});
