import { spawn } from "node:child_process";
import fileSystem from "node:fs";
import path from "node:path";

import type { DevBuildContext, TaskDevBuildConfig } from "winui-svelte/config";

// The extension's dev build, as a task build of winui-svelte's attached dev run (`dev.builds` in
// app/winui.config.ts): WXT builds with its own pipeline (entrypoints, manifest), which is no single Vite
// config, so the run starts this and aborts it on stop. It builds now and again whenever a source file
// is saved; each finished build is mirrored into the handoff folder (DEV_HANDOFF_DIR in wxt.config.ts),
// which the dev run's attachExtension swaps into the browsers.

const EXTENSION_ROOT = path.resolve(import.meta.dirname, "..");
const SOURCES = path.join(EXTENSION_ROOT, "src");
// Saving several files at once makes one build
const SETTLE_MILLISECONDS = 300;

// One build at a time: a save during a build makes one more after it
function createBuilder({ signal, log }: DevBuildContext) {
  const state = {
    isRunning: false,
    isPending: false
  };

  function build() {
    if (signal.aborted) {
      return;
    }

    if (state.isRunning) {
      state.isPending = true;
      return;
    }

    state.isRunning = true;
    const child = spawn("bun", ["run", "build:dev"], {
      cwd: EXTENSION_ROOT,
      stdio: "ignore",
      signal
    });
    child.on("error", error => {
      if (!signal.aborted) {
        log(`failed to start: ${error.message}`);
      }
    });
    child.on("exit", code => {
      state.isRunning = false;

      if (signal.aborted) {
        return;
      }

      log(code === 0 ? "rebuilt" : `failed (exit ${String(code)})`);

      if (state.isPending) {
        state.isPending = false;
        build();
      }
    });
  }

  return build;
}

async function runExtensionBuilds(context: DevBuildContext) {
  const { signal } = context;
  const build = createBuilder(context);
  build();
  const pending: { timer: NodeJS.Timeout | undefined } = { timer: undefined };
  const watcher = fileSystem.watch(
    SOURCES,
    {
      recursive: true,
      signal
    },
    () => {
      clearTimeout(pending.timer);
      pending.timer = setTimeout(build, SETTLE_MILLISECONDS);
    }
  );
  // A watcher closed by its signal emits an AbortError, which is the run ending, not a failure
  watcher.on("error", () => undefined);

  await new Promise<void>(resolve => signal.addEventListener("abort", () => resolve(), { once: true }));
  clearTimeout(pending.timer);
}

/** The extension's dev build, for `dev.builds`. */
export const EXTENSION_DEV_BUILD: TaskDevBuildConfig = {
  name: "extension",
  run: runExtensionBuilds
};
