import { createRequire } from "node:module";
import path from "node:path";

// winui-svelte resolves every entry with the window's "browser" condition (Svelte's browser build
// is the one that mounts), which also picks a browser-only export for packages that ship both
// (`ws` exports a stub without WebSocketServer). The app runs on Node, so these resolve as Node
// does for the app's own `import`.
const NODE_PACKAGES = new Set(["ws"]);

export function nodeResolvePlugin(root: string) {
  const requireFromApp = createRequire(path.join(root, "package.json"));
  return {
    name: "gemini-live-node-resolve",
    enforce: "pre" as const,
    resolveId(source: string) {
      return NODE_PACKAGES.has(source) ? requireFromApp.resolve(source) : null;
    }
  };
}
