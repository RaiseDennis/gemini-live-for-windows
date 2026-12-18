import path from "node:path";

import { appDataDir } from "@gemini-live/protocol/app-data";

// Google's Lens text models (hebr.tflite and its label map), which the user copies from their own
// phone; nothing here ships or fetches them
export function lensModelsDir({ env = process.env }: { env?: NodeJS.ProcessEnv } = {}) {
  return path.join(appDataDir({ env }), "lens-models");
}
