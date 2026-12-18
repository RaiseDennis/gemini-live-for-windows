// Hands a message the app sent over the link to the service worker's shell: the link lives in the
// runner, but a swap is the shell's to run (it relays it back to the runner, and registers content
// scripts again). Both sides read this file.
import { type DevSwapRequest, devSwapRequestSchema } from "@gemini-live/protocol/link";
import { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";

/** The runner asks the shell to handle a message the app sent over the link (a dev swap). */
const HOST_MESSAGE = "gemini-live.host-message";

/** What the runner sends the shell for HOST_MESSAGE. */
export const isHostRelay = createGuard(
  z.object({
    type: z.literal(HOST_MESSAGE),
    message: devSwapRequestSchema
  })
);

/** The shell's answer when the relayed message failed. */
const isRelayFailure = createGuard(z.object({ error: z.string() }));

/** What the shell made of the message: a swap's report, unchecked; the app checks it. */
export async function relayToShell(message: DevSwapRequest) {
  const answer: unknown = await browser.runtime.sendMessage({
    type: HOST_MESSAGE,
    message
  });
  if (isRelayFailure(answer)) {
    throw new Error(answer.error);
  }

  return answer;
}
