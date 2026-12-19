import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

import { appDataDir } from "@gemini-live/protocol/app-data";

const PACKAGE_PREFIX = "Avi.GeminiLiveForWindows_";

// Where log.txt really is, for a program outside the package such as Explorer: Windows keeps an
// installed app's new AppData folders inside the package's own folder, unless they already existed
export function logFolder({ env = process.env }: { env?: NodeJS.ProcessEnv } = {}) {
  const dataDir = appDataDir({ env });
  const local = path.dirname(dataDir);
  const packages = path.join(local, "Packages");
  const installed = existsSync(packages)
    ? readdirSync(packages).find(name => name.startsWith(PACKAGE_PREFIX))
    : undefined;
  if (installed === undefined) {
    return dataDir;
  }

  const redirected = path.join(packages, installed, "LocalCache", "Local", path.basename(dataDir));
  return existsSync(redirected) ? redirected : dataDir;
}
