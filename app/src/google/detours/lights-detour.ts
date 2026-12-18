import { LiveStatus } from "@/contracts/live-engine.ts";
import type { LiveEventSink } from "@/google/engine/live-event-sink.ts";
import type { HomeHost } from "@/google/home/home-host.ts";
import { onOff } from "@/google/home/lights.ts";
import type { Logger } from "@/google/ports.ts";
import { errorMessage } from "@/lib/error-message.ts";

import type { createDetourRunner } from "./detour-runner.ts";

const COULD_NOT_REACH_LIGHTS = "I had trouble reaching the lights.";

export interface LightsRequest {
  request: string;
  isOn: boolean;
}

// The PC lights live in Google Home, which Gemini's text path can't reach. Two routes reach them:
// the app's own detour, when the user's words settle, and Live's set_home_device tool, when the
// model calls it. Whichever comes first switches the lights; the other gets the same outcome, so
// one request never switches them twice. Runs off the Live page, so Live keeps listening.
export function createLightsSwitch({
  runner,
  home,
  sink,
  log
}: {
  runner: ReturnType<typeof createDetourRunner>;
  home: Pick<HomeHost, "setLights">;
  sink: LiveEventSink;
  log: Logger;
}) {
  let last:
    | {
        request: string;
        outcome: Promise<string>;
      }
    | undefined;

  // The line saying what happened to the lights for this request, switching them only once
  function switchFor({ request, isOn }: LightsRequest) {
    const isSameRequest = request.length > 0 && last?.request === request;
    if (isSameRequest && last) {
      return last.outcome;
    }

    const outcome = home.setLights(isOn).catch((error: unknown) => {
      log.write(`lights action failed: ${errorMessage(error)}`);
      return COULD_NOT_REACH_LIGHTS;
    });
    last = {
      request,
      outcome
    };
    return outcome;
  }

  function run({ request, isOn, isAnnounced }: LightsRequest & { isAnnounced: boolean }) {
    return runner.run({
      request,
      statusText: `Turning the lights ${onOff(isOn)}…`,
      async detour() {
        try {
          const outcome = await switchFor({
            request,
            isOn
          });
          if (isAnnounced) {
            sink.transcript({
              text: outcome,
              isUser: false
            });
          }
        } finally {
          sink.status(LiveStatus.LISTENING);
        }
      }
    });
  }

  return {
    // The app's detour: it writes the outcome itself, since Gemini cannot know it
    runDetour: (lights: LightsRequest) =>
      run({
        ...lights,
        isAnnounced: true
      }),
    // Live's tool call: the outcome goes back to the model, and Gemini says it
    async runTool(lights: LightsRequest) {
      const isHandled = runner.handledUtterance === lights.request;
      if (!isHandled) {
        await run({
          ...lights,
          isAnnounced: false
        });
      }

      return switchFor(lights);
    }
  };
}
