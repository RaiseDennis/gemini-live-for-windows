// The client-declared tools we hand Glic's Live session. Glic's GlicToolsService calls the host's
// getChromeTools(), puts these in the Live setup, and calls back executeTool(name, argsJson) when the
// model picks one; the host runs it and returns the result. This is how Live on Android gets its Home
// tools, so it is the no-attestation route to the same calls here: declare the tool, run it on the
// user's own cookie. The first one is read-only on purpose, to see whether the model calls it at all
// before anything can change a device.
import { z } from "@gemini-live/protocol/zod";

/** A tool as Glic's getChromeTools wants it: a name, a prose description and a JSON-Schema of args. */
export interface ClientTool {
  name: string;
  description: string;
  jsonSchemaParameters: Record<string, unknown>;
}

const NO_ARGS: Record<string, unknown> = {
  type: "object",
  properties: {},
  required: []
};

export const HOME_TOOLS: readonly ClientTool[] = [
  {
    name: "list_home_devices",
    description:
      "List the user's Google Home devices and whether each is currently on or off. You CAN access the user's Home devices through this tool, so use it instead of saying you cannot, whenever the user asks what smart-home devices they have or about a device's state.",
    jsonSchemaParameters: NO_ARGS
  },
  {
    name: "set_home_device",
    description:
      "Turn one of the user's Google Home devices on or off. You CAN control the user's Home devices through this tool, so when the user asks to turn a device or room on or off, call this instead of declining.",
    jsonSchemaParameters: {
      type: "object",
      properties: {
        device: {
          type: "string",
          description: "The device or room name, for example 'living room lights' or 'AC'."
        },
        on: {
          type: "boolean",
          description: "true to turn the device on, false to turn it off."
        }
      },
      required: ["device", "on"]
    }
  }
];

const HOME_TOOL_NAMES = new Set(HOME_TOOLS.map(tool => tool.name));

/** A call Glic makes into executeTool: a known tool name and its arguments as a JSON string. */
const toolCallSchema = z.object({
  name: z.string().refine(name => HOME_TOOL_NAMES.has(name)),
  args: z.string()
});
export type ToolCall = z.infer<typeof toolCallSchema>;

/** What a tool hands back to the model: a result it can read, or an error string. */
export const toolResultSchema = z.union([
  z.object({
    ok: z.literal(true),
    note: z.string()
  }),
  z.object({
    error: z.string()
  })
]);
export type ToolResult = z.infer<typeof toolResultSchema>;

/** A tool ran: the note is the text the model reads back. */
export function toolOk(note: string) {
  return {
    ok: true,
    note
  } satisfies ToolResult;
}

/** A tool could not run: the message is the error the model reads back. */
export function toolError(message: string) {
  return { error: message } satisfies ToolResult;
}

/** Parses a raw call from Glic; undefined when the name is unknown or the arguments are not a string. */
export function parseToolCall({ name, args }: { name: string; args: string }) {
  const parsed = toolCallSchema.safeParse({
    name,
    args
  });
  return parsed.success ? parsed.data : undefined;
}
