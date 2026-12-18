// The transcript the app shows, from either source: the Live wire (live_wire.ts) or, without it,
// Glic's captions (captions.ts). Each relays an utterance's current full text keyed by its index.
import { z } from "@gemini-live/protocol/zod";

import { GlicPart } from "@/glic/glic_parts";
import { Direction, type TranscriptLine } from "@/glic/glic_protocol";
import { guardedPart, type TakePart } from "@/shared/page_script";
import { collapseWhitespace } from "@/shared/text";

export const utteranceSchema = z.object({
  direction: z.enum(Direction),
  text: z.string()
});
export type Utterance = z.infer<typeof utteranceSchema>;

/** The relay's part, kept across a hot swap: the last text relayed per index, to send only changes. */
const relayedPart = guardedPart({
  schema: z.array(z.string().optional()),
  create: () => []
});

interface TranscriptRelay {
  /** Sends the utterance at `index` unless it is empty or unchanged since it was last sent. */
  relay(index: number, utterance: Utterance): void;
  /** Forgets what was sent; indices restart at 0. */
  reset(): void;
}

export function transcriptRelay({ send, part }: { send: (line: TranscriptLine) => void; part: TakePart }) {
  const relayed = part(GlicPart.TRANSCRIPT, relayedPart);
  return {
    relay(index, { direction, text }) {
      const trimmed = collapseWhitespace(text);
      const isUnchangedLine = !trimmed || relayed[index] === trimmed;
      if (isUnchangedLine) {
        return;
      }

      relayed[index] = trimmed;
      send({
        text: trimmed,
        direction,
        index
      });
    },
    reset() {
      // Emptied in place: the array is the part the next version adopts
      relayed.length = 0;
    }
  } satisfies TranscriptRelay;
}
