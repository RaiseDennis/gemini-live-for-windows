import { EngineKind, type GoogleWay } from "@gemini-live/protocol/view";

import { LiveStatus } from "@/contracts/live-engine.ts";
import type { PillContext } from "@/pill/context.ts";
import { runInBackground } from "@/pill/context.ts";
import { closeSteps, rememberGoogleWay } from "@/pill/menus/connect/connect-ways.ts";
import { switchEngine } from "@/pill/session/conversation.ts";
import { detach } from "@/pill/session/session-state.ts";

// Both Google ways (sign in, extension) are the Google engine's: continuing with one while on the key
// engine moves to it, so the session that arrives is the one used and the card closes
export function useGoogleEngine(context: PillContext) {
  runInBackground({
    context,
    task: switchEngine({
      context,
      kind: EngineKind.GOOGLE
    }),
    name: "switching to the Google engine"
  });
}

// "Disconnect" on the sign-in step: the Live call ends, the app forgets who signed in and their session,
// and the step offers signing in again
export async function disconnectGoogle(context: PillContext) {
  const { state, deps } = context;
  const engine = state.conversation;
  detach(context);
  state.isSignInDone = false;
  state.status = LiveStatus.NEEDS_SETUP;
  state.statusDetail = "";
  await engine?.dispose();
  await deps.google.signOut();
  await deps.settings.setGoogleAccount(null);
  context.changed();
}

// "Continue to Gemini Live" on a Google way's step: that way is the one in use, the step closes and the
// Google engine takes over
export function continueWithGoogle({ context, way }: { context: PillContext; way: GoogleWay }) {
  rememberGoogleWay({
    context,
    way
  });
  context.state.isConnectionOpenedByUser = false;
  closeSteps({
    context,
    way
  });
  useGoogleEngine(context);
}
