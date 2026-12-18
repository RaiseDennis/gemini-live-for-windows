// Runs the model's tool calls in the app. A Home switch can take longer than a request may wait
// (the Home page loads on demand), so the call goes out as one message and its result comes back as
// another, matched by id.
import type { Messenger } from "@gemini-live/messaging";

import { GlicMessage, type GlicProtocolMap, toolReplySchema } from "@/glic/glic_protocol";
import type { Installation } from "@/shared/installation";

import { type ToolCall, toolError, type ToolResult } from "./home_tools";

/** Longer than any Home switch; past it the model hears that the tool did not answer. */
const TOOL_TIMEOUT_MS = 30_000;

export function appToolCalls({ app, installation }: { app: Messenger<GlicProtocolMap>; installation: Installation }) {
  const pending = new Map<number, (result: ToolResult) => void>();
  let nextId = 0;

  app.onMessage(GlicMessage.TOOL_RESULT, ({ data }) => {
    const parsed = toolReplySchema.safeParse(data);
    if (!parsed.success) {
      return;
    }

    pending.get(parsed.data.id)?.(parsed.data.result);
  });
  installation.onDispose(() => {
    for (const settle of pending.values()) {
      settle(toolError("the page reloaded"));
    }
  });

  return function callTool(call: ToolCall) {
    nextId += 1;
    const id = nextId;
    return new Promise<ToolResult>(resolve => {
      const timer = setTimeout(() => settle(toolError("the app did not answer")), TOOL_TIMEOUT_MS);
      function settle(result: ToolResult) {
        clearTimeout(timer);
        pending.delete(id);
        resolve(result);
      }

      pending.set(id, settle);
      app
        .sendMessage(GlicMessage.CALL_TOOL, {
          id,
          ...call
        })
        .catch(() => settle(toolError("the app is not reachable")));
    });
  };
}
