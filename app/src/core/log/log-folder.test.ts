import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { logFolder } from "./log-folder.ts";

test("the log folder is the package's redirected one when Windows made it", () => {
  const local = mkdtempSync(path.join(tmpdir(), "log-folder-"));
  const env = { LOCALAPPDATA: local };
  assert.equal(logFolder({ env }), path.join(local, "GeminiLive"));

  const redirected = path.join(local, "Packages", "Avi.GeminiLiveForWindows_x", "LocalCache", "Local", "GeminiLive");
  mkdirSync(redirected, { recursive: true });
  assert.equal(logFolder({ env }), redirected);
  rmSync(local, {
    recursive: true,
    force: true
  });
});
