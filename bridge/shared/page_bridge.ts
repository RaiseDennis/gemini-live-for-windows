// Each page bridge runs in the top frame only, and owns its page alone: a bridge injected again (a
// hot swap in dev) first undoes the one before it, then carries on from the state it handed over.
// How the swap went is left on the page for the app to read back (BridgeSwapReport), so a part that
// could not be carried over, or new code that throws, is never silent.
import { BRIDGE_SWAP_REPORT_KEY, type BridgeSwapReport } from "@gemini-live/protocol/bridge-swap";

import { createInstallation, type Installation } from "./installation.ts";

/** Which page a bridge runs in. */
export const BridgeKind = {
  GLIC: "glic",
  HOME: "home"
} as const;
type BridgeKind = (typeof BridgeKind)[keyof typeof BridgeKind];

/** What a bridge leaves on its page so the next one can take over. */
interface PageBridge {
  readonly kind: BridgeKind;
  /** Undoes everything the bridge installed; the state the next bridge carries on with. */
  dispose(): unknown;
}

declare global {
  interface Window {
    geminiLiveBridge?: PageBridge;
    [BRIDGE_SWAP_REPORT_KEY]?: BridgeSwapReport;
    /** Set by bridges from before hot swapping, which cannot be undone. */
    glicBridgeInstalled?: boolean;
    /** Set by bridges from before hot swapping, which cannot be undone. */
    homeBridgeInstalled?: boolean;
  }
}

function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** Undoes the bridge already on the page, if any; what it handed over, or why it could not. */
function disposePrevious() {
  const previous = window.geminiLiveBridge;
  window.geminiLiveBridge = undefined;
  try {
    return { handover: previous?.dispose() };
  } catch (error) {
    // A bridge that failed to hand over: start afresh, and say so
    return {
      handover: undefined,
      error: `the previous bridge could not hand over: ${describeError(error)}`
    };
  }
}

/**
 * Claims the page for a bridge: undefined outside the top frame (or beside a bridge that cannot be
 * undone), else a fresh installation, what the previous bridge handed over, and `publish`, which
 * leaves this bridge on the page with the state it will hand over in turn.
 */
export function takeOverPage(kind: BridgeKind) {
  const hasLegacyBridge = Boolean(window.glicBridgeInstalled ?? window.homeBridgeInstalled);
  const isClaimable = window.top === window && (window.geminiLiveBridge !== undefined || !hasLegacyBridge);
  if (!isClaimable) {
    return undefined;
  }

  const { handover, error } = disposePrevious();
  const installation = createInstallation();
  return {
    installation,
    handover,
    error,
    publish(handOver: () => unknown) {
      window.geminiLiveBridge = {
        kind,
        dispose() {
          try {
            return handOver();
          } finally {
            installation.dispose();
          }
        }
      };
    }
  };
}

/** What a bridge's install is given: its installation, the previous bridge's state, and where to name a part it rebuilt. */
export interface BridgeInstall {
  installation: Installation;
  handover: unknown;
  /** Records a handed-over part that did not fit and was started afresh. */
  rebuilt: (part: string) => void;
}

/**
 * Takes the page over and installs a bridge on it, reporting how it went (BRIDGE_SWAP_REPORT_KEY).
 * An install that throws is undone, and what the previous bridge handed over is kept on the page,
 * so the code the app runs next (the code it had, or the next save) carries the session on.
 */
export function installPageBridge({
  kind,
  install
}: {
  kind: BridgeKind;
  install: (page: BridgeInstall) => () => unknown;
}) {
  const page = takeOverPage(kind);
  if (!page) {
    return;
  }

  const report: BridgeSwapReport = {
    isInstalled: false,
    rebuilt: [],
    ...(page.error === undefined ? {} : { error: page.error })
  };
  window[BRIDGE_SWAP_REPORT_KEY] = report;
  try {
    page.publish(
      install({
        installation: page.installation,
        handover: page.handover,
        rebuilt: part => report.rebuilt.push(part)
      })
    );
    report.isInstalled = true;
  } catch (error) {
    page.installation.dispose();
    page.publish(() => page.handover);
    report.error = describeError(error);
  }
}
