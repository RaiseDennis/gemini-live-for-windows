import { appendFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";

import { appDataDir } from "@gemini-live/protocol/app-data";

const LOG_FILE = "log.txt";
const HISTORY_DIR = "logs";
const HISTORY_SIZE = 10;
const MS_PER_MINUTE = 60_000;
const SECONDS_END = 19;
const DEBUG_FLAG_FILE = "debug.flag";
const DEBUG_VARIABLE = "GEMINI_LIVE_DEBUG";
const DEBUG_PORT_FLAG_FILE = "debug-port.flag";
const DEBUG_PORT_VARIABLE = "GEMINI_LIVE_DEBUG_PORT";
const LINE_BREAK = "\r\n";

const MILLISECOND_DIGITS = 3;

function pad({ value, width }: { value: number; width: number }) {
  return String(value).padStart(width, "0");
}

export function formatTimestamp(date: Date) {
  const clock = [date.getHours(), date.getMinutes(), date.getSeconds()].map(value =>
    pad({
      value,
      width: 2
    })
  );
  return `${clock.join(":")}.${pad({
    value: date.getMilliseconds(),
    width: MILLISECOND_DIGITS
  })}`;
}

// An ISO date and time in local time, the log's own clock: 2026-12-20T01:02:03
function localIso(date: Date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * MS_PER_MINUTE).toISOString().slice(0, SECONDS_END);
}

// GEMINI_LIVE_DEBUG set to anything, or a debug.flag file in the data folder (for launches that
// can't carry env vars)
export function isDebugging({ dir, env }: { dir: string; env: NodeJS.ProcessEnv }) {
  return env[DEBUG_VARIABLE] !== undefined || existsSync(path.join(dir, DEBUG_FLAG_FILE));
}

// A remote debugging port on the hidden browsers is its own opt-in, apart from debugging: Google
// refuses to sign in to a browser that exposes one
export function isDebugPortEnabled({ dir, env }: { dir: string; env: NodeJS.ProcessEnv }) {
  return env[DEBUG_PORT_VARIABLE] !== undefined || existsSync(path.join(dir, DEBUG_PORT_FLAG_FILE));
}

// Drops all but the newest earlier logs; their names sort in time order
function trimHistory(history: string) {
  const names = readdirSync(history).toSorted();
  for (const name of names.slice(0, Math.max(names.length - HISTORY_SIZE, 0))) {
    rmSync(path.join(history, name), { force: true });
  }
}

// Logging must never take the app down
export function createLog({ dir, now }: { dir: string; now: () => Date }) {
  const file = path.join(dir, LOG_FILE);
  let hasHadSession = false;

  function write(message: string) {
    try {
      mkdirSync(dir, { recursive: true });
      appendFileSync(file, `${formatTimestamp(now())} ${message}${LINE_BREAK}`);
    } catch {
      return;
    }
  }

  // Moves the log so far to logs/, named by its last line's time, so log.txt starts empty. Every thread opens
  // the file anew for each line, so they all follow. If Windows refuses the move, the log just carries on
  function startFresh() {
    try {
      if (!existsSync(file)) {
        return;
      }

      const history = path.join(dir, HISTORY_DIR);
      mkdirSync(history, { recursive: true });
      const name = localIso(statSync(file).mtime).replaceAll(":", "-");
      renameSync(file, path.join(history, `${name}.txt`));
      trimHistory(history);
    } catch (error) {
      write(`log: starting a new file failed: ${String(error)}`);
    }
  }

  // A log.txt of its own for each session. The first one after the app starts shares it with the startup,
  // which is often where its trouble began
  function startSession() {
    if (hasHadSession) {
      startFresh();
    }

    hasHadSession = true;
    write(`===== session started ${localIso(now()).replace("T", " ")} =====`);
  }

  return {
    write,
    startFresh,
    startSession
  };
}

let shared: ReturnType<typeof createLog> | undefined;

function sharedLog() {
  shared ??= createLog({
    dir: appDataDir(),
    now: () => new Date()
  });
  return shared;
}

export const log = {
  write(message: string) {
    sharedLog().write(message);
  },
  startFresh() {
    sharedLog().startFresh();
  },
  startSession() {
    sharedLog().startSession();
  },
  get isDebugPortEnabled() {
    return isDebugPortEnabled({
      dir: appDataDir(),
      env: process.env
    });
  },
  get isDebugging() {
    return isDebugging({
      dir: appDataDir(),
      env: process.env
    });
  }
};
