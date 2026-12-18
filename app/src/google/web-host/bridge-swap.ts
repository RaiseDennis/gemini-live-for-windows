import {
  BRIDGE_SWAP_REPORT_KEY,
  type BridgeSwapReport,
  bridgeSwapReportSchema
} from "@gemini-live/protocol/bridge-swap";

import type { Logger } from "@/google/ports.ts";

import type { WebViewCore } from "./web-view-port.ts";

// Read and cleared around a swap, so a report is never the one an earlier bridge left
const CLEAR_REPORT_SCRIPT = `delete window.${BRIDGE_SWAP_REPORT_KEY};`;
export const READ_REPORT_SCRIPT = `window.${BRIDGE_SWAP_REPORT_KEY} ?? null`;

/** Where the bridge every new document gets is kept; a swap replaces it. */
export interface BridgeSlot {
  bridgeScript: string;
}

/** Runs `code` in the document loaded now, and what the bridge it installed reported. */
async function runBridge({ core, code }: { core: WebViewCore; code: string }) {
  await core.injectScript(code);
  await core.runScript(CLEAR_REPORT_SCRIPT);
  await core.runScript(code);
  const parsed = bridgeSwapReportSchema.nullable().safeParse(JSON.parse(await core.runScript(READ_REPORT_SCRIPT)));
  return parsed.success ? parsed.data : null;
}

function describeRebuilt(rebuilt: readonly string[]) {
  return rebuilt.length > 0 ? `; started afresh, as what was handed over did not fit: ${rebuilt.join(", ")}` : "";
}

/**
 * Dev: a rebuilt bridge goes into the page loaded now, which undoes the old one and carries on from
 * its state, so nothing reloads; later documents get it at their start. A bridge that fails to install
 * is logged and the code the page had runs again, taking the state back, until the next save. Every
 * part the new bridge could not carry over is logged by name.
 */
export async function swapBridge({
  slot,
  core,
  code,
  name,
  log
}: {
  slot: BridgeSlot;
  core: WebViewCore | undefined;
  code: string;
  name: string;
  log: Logger;
}) {
  const previous = slot.bridgeScript;
  slot.bridgeScript = code;

  if (!core) {
    return;
  }

  const report = await runBridge({
    core,
    code
  });
  if (!report) {
    log.write(`${name}: bridge swapped in, but it left no report of how it went`);
    return;
  }

  const handoverNote = report.error === undefined ? "" : `; ${report.error}`;
  if (report.isInstalled) {
    log.write(`${name}: bridge swapped in${describeRebuilt(report.rebuilt)}${handoverNote}`);
    return;
  }

  log.write(
    `${name}: the new bridge failed to install (${report.error ?? "no reason given"}); running the one it had again`
  );
  slot.bridgeScript = previous;
  const restored = await runBridge({
    core,
    code: previous
  });
  log.write(`${name}: back on the bridge it had${describeRestored(restored)}`);
}

function describeRestored(report: BridgeSwapReport | null) {
  if (!report) {
    return ", which left no report";
  }

  return report.isInstalled
    ? describeRebuilt(report.rebuilt)
    : `, which failed too: ${report.error ?? "no reason given"}`;
}
