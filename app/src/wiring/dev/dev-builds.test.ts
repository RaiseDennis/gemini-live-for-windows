import assert from "node:assert/strict";
import path from "node:path";
import { describe, test } from "node:test";

import { withDevBuilds } from "./dev-builds.ts";

describe("dev builds", () => {
  const files = {
    uiWorker: "C:\\app\\window.js",
    audioWorkerUrl: new URL("file:///C:/app/audio-worker.js"),
    uiaWorkerUrl: new URL("file:///C:/app/uia-worker.js"),
    screenCaptureWorkerUrl: new URL("file:///C:/app/screen-capture-worker.js"),
    cameraWorkerUrl: new URL("file:///C:/app/camera-worker.js"),
    bridgesDirectory: "C:\\app\\bridges",
    extensionDirectory: "C:\\app\\extension"
  };

  test("without `bun run dev` the shipped files are used as they are", () => {
    assert.equal(
      withDevBuilds({
        files,
        marker: undefined
      }),
      files
    );
  });

  test("with it, the bridges and the extension come from the repo's builds", () => {
    const repoRoot = "C:\\repo";
    assert.deepEqual(
      withDevBuilds({
        files,
        marker: {
          repoRoot
        }
      }),
      {
        ...files,
        bridgesDirectory: path.join(repoRoot, "bridge", "dist"),
        extensionDirectory: path.join(repoRoot, "extension", ".output", "chrome-mv3")
      }
    );
  });
});
