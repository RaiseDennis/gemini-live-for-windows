// A dev build's hand-off. `wxt build` empties its folder first and fills it over a few seconds, and the
// app's dev run takes every quiet moment in a watched folder for a finished build (winui-svelte's
// attachExtension), so a dev build writes to a folder of its own and only the finished build is mirrored
// into the one the app watches: changed files only, the manifest last, and what the build dropped removed.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const MANIFEST = "manifest.json";

async function filesOf(directory: string) {
  const entries = await readdir(directory, {
    recursive: true,
    withFileTypes: true
  }).catch(() => []);
  return entries
    .filter(entry => entry.isFile())
    .map(entry => path.relative(directory, path.join(entry.parentPath, entry.name)));
}

async function isSame({ file, from, to }: { file: string; from: string; to: string }) {
  const next = await readFile(path.join(from, file));
  const previous = await readFile(path.join(to, file)).catch(() => undefined);
  return previous?.equals(next) === true;
}

/** Copies the finished build in `from` over `to`, touching only what differs. */
export async function mirrorBuild({ from, to }: { from: string; to: string }) {
  const built = await filesOf(from);
  const changed: string[] = [];
  for (const file of built) {
    const isUnchanged = await isSame({
      file,
      from,
      to
    });
    if (!isUnchanged) {
      changed.push(file);
    }
  }

  // A reader that sees the new manifest finds every file it names
  const ordered = [...changed.filter(file => file !== MANIFEST), ...changed.filter(file => file === MANIFEST)];
  for (const file of ordered) {
    await mkdir(path.dirname(path.join(to, file)), { recursive: true });
    await writeFile(path.join(to, file), await readFile(path.join(from, file)));
  }

  const kept = new Set(built);
  for (const file of await filesOf(to)) {
    if (!kept.has(file)) {
      await rm(path.join(to, file), { force: true });
    }
  }
}
