import type { ToolRequest, ToolResult } from "@/google/protocols/glic.ts";

// Runs a tool call the model made; who runs it (the engine, which owns Home) is set after the host
// is built, since the host outlives each engine
export type ToolRunner = (call: Omit<ToolRequest, "id">) => Promise<ToolResult>;

async function noRunner() {
  return { error: "Live is not running" } satisfies ToolResult;
}

export function createToolSlot() {
  let runner: ToolRunner = noRunner;

  return {
    run: (call: Omit<ToolRequest, "id">) => runner(call),
    // Sets the runner; the returned function clears it again, if it is still this one
    handle(next: ToolRunner) {
      runner = next;
      return () => {
        if (runner === next) {
          runner = noRunner;
        }
      };
    }
  };
}

export type ToolSlot = ReturnType<typeof createToolSlot>;
