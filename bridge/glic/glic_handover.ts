// What a glic bridge hands the one injected after it (a hot swap in dev), so a running Live session
// carries on: each part is checked on its own, and one that does not fit is started afresh and named
// in the swap's report.
import { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";

import { bootHandoverSchema } from "@/glic/host/bootstrap";
import { hostHandoverFields } from "@/glic/host/glic_host";
import { liveHandoverSchema } from "@/glic/live/live_control";
import { toneHandoverSchema } from "@/glic/live/tone_gate";
import { voiceHandoverSchema } from "@/glic/live/voice_gate";
import { micHandoverSchema } from "@/glic/mic/desktop_mic";
import { wireHandoverSchema } from "@/glic/transcript/live_wire";
import { relayHandoverSchema } from "@/glic/transcript/transcript";
import { handoverPart } from "@/shared/handover";

const isHandoverRecord = createGuard(z.looseObject({}));

function recordOf(value: unknown) {
  const empty: Record<string, unknown> = {};
  return isHandoverRecord(value) ? value : empty;
}

/**
 * The host's fields, each checked on its own: the adopted host must survive a setting whose shape
 * changed, since Glic never adopts another.
 */
function readHostParts({ host, rebuilt }: { host: Record<string, unknown>; rebuilt: (part: string) => void }) {
  function field<TSchema extends z.ZodType>({ name, schema }: { name: string; schema: TSchema }) {
    return handoverPart({
      name: `host.${name}`,
      schema,
      value: host[name],
      rebuilt
    });
  }

  return {
    adopted: field({
      name: "adopted",
      schema: hostHandoverFields.adopted
    }),
    focusedTab: field({
      name: "focusedTab",
      schema: hostHandoverFields.focusedTab
    }),
    captions: field({
      name: "captions",
      schema: hostHandoverFields.captions
    }),
    nudges: field({
      name: "nudges",
      schema: hostHandoverFields.nudges
    }),
    windowTitle: field({
      name: "windowTitle",
      schema: hostHandoverFields.windowTitle
    })
  };
}

/**
 * Each part the previous bridge handed over, checked against its own shape. A part is that bridge's
 * own object, checked in place: a parsed copy would cut it off from the gain nodes, gates and
 * subscriptions Glic still holds.
 */
export function readGlicHandover({ handover, rebuilt }: { handover: unknown; rebuilt: (part: string) => void }) {
  const parts = recordOf(handover);
  function part<TSchema extends z.ZodType>({ name, schema }: { name: string; schema: TSchema }) {
    return handoverPart({
      name,
      schema,
      value: parts[name],
      rebuilt
    });
  }

  return {
    tones: part({
      name: "tones",
      schema: toneHandoverSchema
    }),
    voice: part({
      name: "voice",
      schema: voiceHandoverSchema
    }),
    mic: part({
      name: "mic",
      schema: micHandoverSchema
    }),
    host: readHostParts({
      host: recordOf(parts.host),
      rebuilt
    }),
    boot: part({
      name: "boot",
      schema: bootHandoverSchema
    }),
    wire: part({
      name: "wire",
      schema: wireHandoverSchema
    }),
    transcript: part({
      name: "transcript",
      schema: relayHandoverSchema
    }),
    live: part({
      name: "live",
      schema: liveHandoverSchema
    }),
    isUnavailableReported: part({
      name: "isUnavailableReported",
      schema: z.boolean()
    })
  };
}

export type GlicHandover = ReturnType<typeof readGlicHandover>;
