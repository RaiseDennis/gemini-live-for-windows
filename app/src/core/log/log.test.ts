import assert from "node:assert/strict";
import fileSystem from "node:fs/promises";
import operatingSystem from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { createLog, formatTimestamp, isDebugging, isDebugPortEnabled } from "./log.ts";

describe("log", () => {
  let dir = "";
  beforeEach(async () => {
    dir = await fileSystem.mkdtemp(path.join(operatingSystem.tmpdir(), "gl-log-"));
  });
  afterEach(async () => {
    await fileSystem.rm(dir, {
      recursive: true,
      force: true
    });
  });

  it("formats HH:mm:ss.fff", () => {
    assert.equal(formatTimestamp(new Date("2026-01-02T03:04:05.006")), "03:04:05.006");
  });

  it("appends timestamped CRLF lines, creating the folder", async () => {
    const nested = path.join(dir, "GeminiLive");
    const log = createLog({
      dir: nested,
      now: () => new Date("2026-01-02T13:04:05.678")
    });
    log.write("first");
    log.write("second");
    assert.equal(
      await fileSystem.readFile(path.join(nested, "log.txt"), "utf8"),
      "13:04:05.678 first\r\n13:04:05.678 second\r\n"
    );
  });

  it("keeps the startup with the first session, then gives each session its own file", async () => {
    const log = createLog({
      dir,
      now: () => new Date("2026-01-02T13:04:05.678")
    });
    log.write("startup");
    log.startSession();
    log.write("first");
    assert.equal(
      await fileSystem.readFile(path.join(dir, "log.txt"), "utf8"),
      "13:04:05.678 startup\r\n13:04:05.678 ===== session started 2026-01-02 13:04:05 =====\r\n13:04:05.678 first\r\n"
    );

    log.startSession();
    assert.equal(
      await fileSystem.readFile(path.join(dir, "log.txt"), "utf8"),
      "13:04:05.678 ===== session started 2026-01-02 13:04:05 =====\r\n"
    );
    const [earlier = ""] = await fileSystem.readdir(path.join(dir, "logs"));
    assert.match(await fileSystem.readFile(path.join(dir, "logs", earlier), "utf8"), /first/);
  });

  it("keeps the newest ten earlier logs", async () => {
    const history = path.join(dir, "logs");
    await fileSystem.mkdir(history);
    for (let day = 10; day < 22; day++) {
      await fileSystem.writeFile(path.join(history, `2020-01-${day}T00-00-00.txt`), "");
    }
    const log = createLog({
      dir,
      now: () => new Date()
    });
    log.write("last run");
    log.startFresh();
    const names = await fileSystem.readdir(history);
    assert.equal(names.length, 10);
    assert.equal(names.includes("2020-01-12T00-00-00.txt"), false);
    assert.equal(names.includes("2020-01-21T00-00-00.txt"), true);
  });

  it("never throws when the file can't be written", async () => {
    const blocker = path.join(dir, "file");
    await fileSystem.writeFile(blocker, "");
    const log = createLog({
      dir: blocker,
      now: () => new Date()
    });
    assert.doesNotThrow(() => log.write("lost"));
  });

  it("opens the debug port only on its own variable or debug-port.flag, never on debugging alone", async () => {
    await fileSystem.writeFile(path.join(dir, "debug.flag"), "");
    assert.equal(
      isDebugPortEnabled({
        dir,
        env: {
          GEMINI_LIVE_DEBUG: ""
        }
      }),
      false
    );
    assert.equal(
      isDebugPortEnabled({
        dir,
        env: {
          GEMINI_LIVE_DEBUG_PORT: ""
        }
      }),
      true
    );
    await fileSystem.writeFile(path.join(dir, "debug-port.flag"), "");
    assert.equal(
      isDebugPortEnabled({
        dir,
        env: {}
      }),
      true
    );
  });

  it("debugs on the env variable or a debug.flag file", async () => {
    assert.equal(
      isDebugging({
        dir,
        env: {}
      }),
      false
    );
    assert.equal(
      isDebugging({
        dir,
        env: {
          GEMINI_LIVE_DEBUG: ""
        }
      }),
      true
    );
    await fileSystem.writeFile(path.join(dir, "debug.flag"), "");
    assert.equal(
      isDebugging({
        dir,
        env: {}
      }),
      true
    );
  });
});
