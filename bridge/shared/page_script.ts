// Each bridge is a winui-svelte page script (definePageScript): a dev run swaps a rebuilt bridge into
// its live page, where the earlier version stops and hands its parts over and the new one adopts
// them, so a Live call carries on without a reload. A version that throws is undone and the earlier
// one runs on. Everything a bridge installs (listeners, timers, patched properties) goes through its
// installation, so stopping a version undoes all of it and leaves only its parts behind.
import type { PageScriptName } from "@gemini-live/protocol/page-scripts";
import type { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";
import { definePageScript, type PageScriptContext } from "winui-svelte/dev/page";

import { createInstallation, type Installation } from "./installation.ts";

/** Gets one of the bridge's parts: the earlier version's when it passes its guard, else a new one. */
export type TakePart = PageScriptContext["part"];

/** What a bridge's start is given. */
export interface BridgeStart {
  /** Records what this version installs, undone when it stops. */
  installation: Installation;
  part: TakePart;
}

/** A bridge from before page scripts: it left itself on the page to be undone by the next one. */
interface EarlierBridge {
  dispose(): unknown;
}

declare global {
  interface Window {
    geminiLiveBridge?: EarlierBridge;
  }
}

/**
 * A part guarded by its schema. The guard only checks the earlier version's object in place, never
 * parses it: a parsed copy would cut a live object (a gain node, an observable Glic subscribed to)
 * off from whoever holds it, and would stop sharing the state the next version mutates.
 */
export function guardedPart<TSchema extends z.ZodType>({
  schema,
  create
}: {
  schema: TSchema;
  create: () => z.infer<TSchema>;
}) {
  return {
    isValid: createGuard(schema),
    create
  };
}

/**
 * Undoes a bridge from before page scripts. A page a dev run kept open across the change still runs
 * one, which no page script knows to stop, and two bridges must never answer the app side by side.
 */
function retireEarlierBridge() {
  const earlier = window.geminiLiveBridge;
  if (!earlier) {
    return;
  }

  window.geminiLiveBridge = undefined;
  try {
    earlier.dispose();
  } catch {
    // Whatever it could not undo stays; its own listeners are gone either way
  }
}

/**
 * Runs a bridge as the page script `name`, in the top frame only (the app injects it into every
 * frame). `start` gets its parts with `part` and installs its listeners through `installation`; a
 * start that throws has what it installed undone before the earlier version runs on.
 */
export function installBridge({ name, start }: { name: PageScriptName; start: (bridge: BridgeStart) => void }) {
  if (window.top !== window) {
    return;
  }

  retireEarlierBridge();
  definePageScript({
    name,
    start({ part }) {
      const installation = createInstallation();
      try {
        start({
          installation,
          part
        });
      } catch (error) {
        installation.dispose();
        throw error;
      }

      return { stop: () => installation.dispose() };
    }
  });
}
