// The bootstrap that hands Glic our host. Chrome normally passes it over a chrome://glic-origin
// handshake a webview cannot forge, so we pre-define internalAutoGlicBoot and replay Glic's own
// message listener with a synthetic chrome://glic event (it needs a non-null source).
import { z } from "@gemini-live/protocol/zod";

import { GlicPart } from "@/glic/glic_parts";
import type { Installation } from "@/shared/installation";
import { guardedPart, type TakePart } from "@/shared/page_script";

import { PANEL_STATE } from "./glic_api";
import { notify } from "./observable";

const BOOT_POLL_MS = 100;
const MAX_BOOT_TRIES = 150;

/** What Glic's web client exposes to us once it registers. */
interface WebClient {
  initialize(host: unknown): unknown;
  notifyPanelWillOpen?(state: unknown): void;
}

declare global {
  interface Window {
    internalAutoGlicBoot?: () => unknown;
  }
}

interface BootEvents {
  /** Glic adopted the host. */
  onBooted(): void;
  /** Glic never adopted it. */
  onFailed(): void;
}

/**
 * The bootstrap's part, kept across a hot swap: whether Glic adopted the host, else its message
 * listeners so far. Checked by its guard and used as it is: parsing would wrap each listener in a
 * new function.
 */
const bootPart = guardedPart({
  schema: z.object({
    isBooted: z.boolean(),
    // Each an EventListener: called with the window's event, returns nothing
    handlers: z.array(
      z.function({
        input: [z.instanceof(Event)],
        output: z.void()
      })
    )
  }),
  create: () => ({
    isBooted: false,
    handlers: []
  })
});

/** Records the message listeners Glic adds to the window, the ones the bootstrap replays. */
function collectMessageHandlers({ installation, handlers }: { installation: Installation; handlers: EventListener[] }) {
  const originalAddEventListener = EventTarget.prototype.addEventListener.bind(window);
  installation.define({
    target: window,
    key: "addEventListener",
    descriptor: {
      configurable: true,
      writable: true,
      value(type: string, listener: EventListenerOrEventListenerObject, options?: AddEventListenerOptions | boolean) {
        if (type === "message" && typeof listener === "function") {
          handlers.push(listener);
        }

        originalAddEventListener(type, listener, options);
      }
    }
  });
}

/**
 * Offers `host` to Glic until it adopts it, polling for a while from now; the returned `tryBootstrap`
 * offers it once more (a no-op once booted). A host Glic already adopted is never offered again.
 */
export function installBootstrap({
  installation,
  host,
  events,
  part
}: {
  installation: Installation;
  host: object;
  events: BootEvents;
  part: TakePart;
}) {
  const boot = part(GlicPart.BOOT, bootPart);

  const registry = {
    registerWebClient(webClient: WebClient) {
      return Promise.resolve()
        .then(() => webClient.initialize(host))
        .then(() => {
          boot.isBooted = true;
          events.onBooted();
          setTimeout(() => {
            if (webClient.notifyPanelWillOpen) {
              notify({
                subscriber: state => webClient.notifyPanelWillOpen?.(state),
                value: PANEL_STATE
              });
            }
          }, 0);
        });
    }
  };
  installation.replace({
    target: window,
    key: "internalAutoGlicBoot",
    value: () => registry
  });
  collectMessageHandlers({
    installation,
    handlers: boot.handlers
  });

  const bootstrapEvent = new MessageEvent("message", {
    origin: "chrome://glic",
    source: window,
    data: {
      type: "glic-bootstrap",
      glicApiSource: "data:text/javascript,//desktop"
    }
  });

  function tryBootstrap() {
    if (boot.isBooted) {
      return;
    }

    for (const handler of boot.handlers) {
      notify({
        subscriber: handler,
        value: bootstrapEvent
      });
    }
  }

  if (!boot.isBooted) {
    let bootTries = 0;
    const polling = installation.repeat({
      milliseconds: BOOT_POLL_MS,
      callback() {
        tryBootstrap();
        const shouldRetryBoot = !boot.isBooted && ++bootTries <= MAX_BOOT_TRIES;
        if (shouldRetryBoot) {
          return;
        }

        polling.stop();

        if (!boot.isBooted) {
          events.onFailed();
        }
      }
    });
  }

  return { tryBootstrap };
}
