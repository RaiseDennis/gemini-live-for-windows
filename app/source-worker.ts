import fileSystem from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { workerData } from "node:worker_threads";

import { sourceWorkerDataSchema } from "./src/wiring/dev/dev-workers.ts";
import "./test-alias.ts";

// While `bun run dev` runs, a worker thread starts here instead of from its bundle (spawnWorker in
// src/wiring/dev/dev-workers.ts): Node strips the types, and test-alias.ts resolves the "@/" imports.
// A thread's code is read once, so saving one of its modules ends the thread; its link starts it
// again on the new code at the next request, the way it does after a crash.

const NODE_MODULES = `${path.sep}node_modules${path.sep}`;

const { entry } = sourceWorkerDataSchema.parse(workerData);
const loaded = new Set<string>();
const watchedDirectories = new Set<string>();

function watchModule(file: string) {
  loaded.add(file);
  const directory = path.dirname(file);
  if (watchedDirectories.has(directory)) {
    return;
  }

  watchedDirectories.add(directory);
  const watcher = fileSystem.watch(directory, (_, fileName) => {
    const isLoadedModule = fileName !== null && loaded.has(path.join(directory, fileName));
    if (isLoadedModule) {
      process.exit();
    }
  });
  // The thread ends when its work does, never kept up by a watcher
  watcher.unref();
}

registerHooks({
  load(url, context, nextLoad) {
    const file = url.startsWith("file:") ? fileURLToPath(url) : undefined;
    const isSource = file !== undefined && !file.includes(NODE_MODULES);
    if (isSource) {
      watchModule(file);
    }

    return nextLoad(url, context);
  }
});

await import(pathToFileURL(path.join(import.meta.dirname, entry)).href);
