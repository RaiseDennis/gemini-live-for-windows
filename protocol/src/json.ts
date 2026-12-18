import { z } from "./zod.ts";

/** A value JSON can hold. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/**
 * Any JSON value, for data whose shape is truly open (a DevTools result, JSON-LD): what it holds is
 * read with a narrower schema where it is used.
 */
export const jsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(jsonValueSchema), jsonObjectSchema])
);

/** A JSON object, its members any JSON value. */
export const jsonObjectSchema: z.ZodType<{ [key: string]: JsonValue }> = z.lazy(() =>
  z.record(z.string(), jsonValueSchema)
);
