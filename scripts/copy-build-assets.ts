import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const FONT_FILES = ["GoogleSans-Variable.ttf", "MaterialSymbolsRounded.ttf"] as const;
const FONT_DIRECTORY = path.join(import.meta.dirname, "..", "pill", "fonts");

// The runtime Hebrew text reading runs on: only the plain WebAssembly build, which the app loads from
// `litert` beside the bundles
const LITERT_FILES = ["litert_wasm_internal.js", "litert_wasm_internal.wasm"] as const;
const LITERT_FOLDER = "litert";
const LITERT_FLAG = "--litert";

// Runs after `winui build` in the app's folder: puts what the bundles load at run time beside them
const root = process.cwd();
const outDirectory = path.join(root, "dist");
await Promise.all(FONT_FILES.map(font => copyFile(path.join(FONT_DIRECTORY, font), path.join(outDirectory, font))));

const HAS_LITERT = process.argv.includes(LITERT_FLAG);
if (HAS_LITERT) {
  const litertSource = path.join(
    path.dirname(createRequire(path.join(root, "package.json")).resolve("@litertjs/core/package.json")),
    "wasm"
  );
  const litertTarget = path.join(outDirectory, LITERT_FOLDER);
  await mkdir(litertTarget, { recursive: true });
  await Promise.all(LITERT_FILES.map(file => copyFile(path.join(litertSource, file), path.join(litertTarget, file))));
}
