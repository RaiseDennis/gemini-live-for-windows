// What a bridge hands the next one is checked, never trusted: an older bridge may hand over another
// shape, and a part that does not fit is started afresh rather than misread, and named in the swap's
// report so it is never dropped silently.
import type { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";

/**
 * A part of the handover: the previous bridge's own value when it fits `schema`, else undefined. Only
 * checked, never parsed: a parsed copy would lose the live objects' identity, methods and state. A
 * value that was handed over but does not fit is reported through `rebuilt` under `name`.
 */
export function handoverPart<TSchema extends z.ZodType>({
  name,
  schema,
  value,
  rebuilt
}: {
  name: string;
  schema: TSchema;
  value: unknown;
  rebuilt: (part: string) => void;
}) {
  if (createGuard(schema)(value)) {
    return value;
  }

  if (value !== undefined) {
    rebuilt(name);
  }

  return undefined;
}
