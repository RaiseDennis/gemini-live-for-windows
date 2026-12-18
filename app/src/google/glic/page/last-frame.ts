import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { Picture } from "@gemini-live/protocol/glic-payload";

// The frames handed to Gemini, kept beside the log so anyone can see exactly what Gemini was shown
// and when: last-frame.jpg is always the newest, and frames/ holds the recent ones named by the time
// they were sent (YYYY-MM-DDTHH-MM-SS-mmm, the time part matching the log's clock). The date leads so
// names sort in time order across midnight: by time alone, each frame after midnight sorted oldest
// and was trimmed the moment it was written
const LAST_FRAME_FILE = "last-frame.jpg";
const HISTORY_DIR = "frames";
// About three minutes at a frame every 600 ms, long enough to look back at a misread question
const HISTORY_SIZE = 300;
const TIME_END = 23;

function frameName(now: Date) {
  // An ISO time in local time: the log's own clock
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return `${local.toISOString().slice(0, TIME_END).replaceAll(/[:.]/gv, "-")}.jpg`;
}

async function trimHistory(dir: string) {
  const names = (await readdir(dir)).toSorted();
  const stale = names.slice(0, Math.max(names.length - HISTORY_SIZE, 0));
  await Promise.all(stale.map(name => rm(path.join(dir, name), { force: true })));
}

/** What the glic host keeps each frame with: keepLastFrame in the app, nothing in a test. */
export type FrameKeeper = (picture: Picture | null) => Promise<void>;

/**
 * Saves the frame Gemini is about to get in `dataDir` (the app's data folder; the caller's, so a test
 * never writes into the real one); a failed write only costs the copy, never the frame.
 */
export async function keepLastFrame({ picture, dataDir }: { picture: Picture | null; dataDir: string }) {
  const isMissing = picture === null;
  if (isMissing) {
    return;
  }

  const bytes = Buffer.from(picture.data, "base64");
  const dir = path.join(dataDir, HISTORY_DIR);
  await Promise.all([
    writeFile(path.join(dataDir, LAST_FRAME_FILE), bytes),
    mkdir(dir, { recursive: true })
      .then(() => writeFile(path.join(dir, frameName(new Date())), bytes))
      .then(() => trimHistory(dir))
  ]).catch(() => undefined);
}
