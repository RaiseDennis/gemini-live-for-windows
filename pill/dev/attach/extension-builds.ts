import { type ChildProcess, spawn } from "node:child_process";
import fileSystem from "node:fs";
import path from "node:path";

import { report } from "#dev/report.ts";

// The browser extension's dev build, which `bun run dev` keeps current beside winui-svelte's attached
// dev run: WXT builds the extension with its own pipeline (entrypoints, manifest), which is no single
// Vite config the dev run's `dev.builds` could watch, so it is rebuilt here whenever one of its source
// files is saved. The installed app swaps each finished build in live (attachExtension in
// app/src/wiring/dev/dev-extension.ts; the build hands over only finished builds:
// extension/scripts/mirror-build.ts).
const EXTENSION_FOLDER = "extension";
const EXTENSION_SOURCES = path.join(EXTENSION_FOLDER, "src");
// Saving several files at once makes one build
const SETTLE_MILLISECONDS = 300;

// Rebuilds the extension, one build at a time: a save during a build makes one more after it
function createExtensionBuilder(repoRoot: string) {
  const state: {
    running: ChildProcess | undefined;
    isPending: boolean;
  } = {
    running: undefined,
    isPending: false
  };

  function build() {
    if (state.running) {
      state.isPending = true;
      return;
    }

    const child = spawn("bun", ["run", "build:dev"], {
      cwd: path.join(repoRoot, EXTENSION_FOLDER),
      stdio: "ignore"
    });
    state.running = child;
    child.on("error", error => report(`extension build failed to start: ${error.message}`));
    child.on("exit", code => {
      state.running = undefined;
      report(code === 0 ? "extension rebuilt" : `extension build failed (exit ${String(code)})`);

      if (state.isPending) {
        state.isPending = false;
        build();
      }
    });
  }

  return {
    build,
    stop: () => state.running?.kill()
  };
}

// Builds the extension now and on every save; the returned function stops it (only the build started here)
export function startExtensionBuilds(repoRoot: string) {
  const extension = createExtensionBuilder(repoRoot);
  extension.build();
  const pending: { timer: NodeJS.Timeout | undefined } = { timer: undefined };
  const watcher = fileSystem.watch(path.join(repoRoot, EXTENSION_SOURCES), { recursive: true }, () => {
    clearTimeout(pending.timer);
    pending.timer = setTimeout(extension.build, SETTLE_MILLISECONDS);
  });

  return () => {
    clearTimeout(pending.timer);
    watcher.close();
    extension.stop();
  };
}
