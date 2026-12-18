import { readFile } from "node:fs/promises";
import path from "node:path";

import { PageScriptName } from "@gemini-live/protocol/page-scripts";

// The page bridges, built from bridge/*.ts by bridge/build.mjs into classic scripts, each the page
// script of its page; winui.config.ts declares the same files for a dev run to watch
export const BRIDGE_FILES = {
  [PageScriptName.GLIC]: "glic_bridge.js",
  [PageScriptName.HOME]: "home_bridge.js"
} as const satisfies Record<PageScriptName, string>;

// Where bridge/build.mjs writes them
function defaultBridgesDir() {
  return path.resolve(import.meta.dirname, "../../../../bridge/dist");
}

export function readBridgeScript({
  name,
  directory = defaultBridgesDir()
}: {
  name: PageScriptName;
  directory?: string;
}) {
  return readFile(path.join(directory, BRIDGE_FILES[name]), "utf8");
}
