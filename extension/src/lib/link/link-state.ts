// The link's state that outlives a swap of the code that drives it: a dev build imports the session
// module again, and its new version adopts this part, so the socket to the app stays open. It holds
// only data and the socket; the listeners on the socket belong to the version that runs, which
// attaches its own (src/lib/link/link.ts).
import { linkInfoSchema } from "@gemini-live/protocol/link";
import { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";

/**
 * One attempt at the link: asking the native host for it, then the socket. `trusted` once the app's
 * Hello carried the host's token; nothing is sent or answered before that.
 */
const linkSchema = z.object({
  socket: z.instanceof(WebSocket).optional(),
  info: linkInfoSchema.optional(),
  trusted: z.boolean(),
  closed: z.boolean()
});
export type Link = z.infer<typeof linkSchema>;

/** The current attempt, and whether a push of the session was waiting when the last version stopped. */
const linkSlotSchema = z.object({
  current: linkSchema.optional(),
  isPushPending: z.boolean()
});
export type LinkSlot = z.infer<typeof linkSlotSchema>;

export const linkSlotPart = {
  // Checked in place, never copied: the socket must stay the one that is open
  isValid: createGuard(linkSlotSchema),
  create: () => ({ isPushPending: false }) satisfies LinkSlot
};
