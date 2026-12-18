import { z } from "@gemini-live/protocol/zod";

import type { ToolRunner } from "@/google/glic/glic-tools.ts";
import type { ToolResult } from "@/google/protocols/glic.ts";

// The tools declared to Live in bridge/glic/host/home_tools.ts
export const HomeTool = {
  LIST: "list_home_devices",
  SET: "set_home_device"
} as const;

const setArgsSchema = z.object({
  device: z.string(),
  on: z.boolean()
});

// The Home host reaches one device, the PC lights, which any name with "light" in it means
const LIGHTS_DEVICE = /\blights?\b/i;

const DEVICES_NOTE = "The user's PC lights, which set_home_device can switch on or off.";

function ok(note: string) {
  return {
    ok: true,
    note
  } satisfies ToolResult;
}

function failed(message: string) {
  return { error: message } satisfies ToolResult;
}

function parseArgs(args: string) {
  try {
    const parsed = setArgsSchema.safeParse(JSON.parse(args));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

// Runs the Home tools the model calls, on the same lights switch the app's own detour uses
export function createHomeToolRunner({
  switchLights,
  lastUserUtterance
}: {
  switchLights: (lights: { request: string; isOn: boolean }) => Promise<string>;
  lastUserUtterance: () => string;
}) {
  return async function runTool({ name, args }: Parameters<ToolRunner>[0]) {
    if (name === HomeTool.LIST) {
      return ok(DEVICES_NOTE);
    }

    if (name !== HomeTool.SET) {
      return failed(`unknown tool ${name}`);
    }

    const parsed = parseArgs(args);
    if (!parsed) {
      return failed("expected a device name and on: true or false");
    }

    if (!LIGHTS_DEVICE.test(parsed.device)) {
      return failed(`only the PC lights can be switched from here, not ${parsed.device}`);
    }

    const outcome = await switchLights({
      request: lastUserUtterance(),
      isOn: parsed.on
    });
    return ok(outcome);
  } satisfies ToolRunner;
}
