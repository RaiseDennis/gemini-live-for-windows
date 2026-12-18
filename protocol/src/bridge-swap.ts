// How a page bridge swapped into its live page (a dev hot swap) tells the app how it went: the
// bridge leaves the report on the page, and the app reads it back right after running the new code.
import { z } from "./zod.ts";

/** The page global the newest bridge leaves its report in. */
export const BRIDGE_SWAP_REPORT_KEY = "geminiLiveSwapReport";

export const bridgeSwapReportSchema = z.object({
  // The new code installed; false when it threw, and the app then runs the code it had again
  isInstalled: z.boolean(),
  // The parts the previous bridge handed over that did not fit, started afresh instead
  rebuilt: z.array(z.string()),
  // Why the install, or the previous bridge's hand-over, failed
  error: z.string().optional()
});
export type BridgeSwapReport = z.infer<typeof bridgeSwapReportSchema>;
