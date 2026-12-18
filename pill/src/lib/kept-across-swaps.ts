import type { z } from "@gemini-live/protocol/zod";
import { createGuard } from "@gemini-live/protocol/zod-guard";

const KEY_PREFIX = "gemini-live.kept.";

/**
 * A module's state that must outlive the module: what it is handed once at start (the host's link, the
 * window, the clipper) or what it has running (timers, captures). A dev hot swap evaluates a changed
 * file again, and its `let`s and `$state`s start over: a pill that lost its link reads the empty view and
 * hides until the app restarts. This keeps one object per `name` on the thread, which every evaluation of
 * the module reaches; in the bundle the module evaluates once, so it is just the created object.
 *
 * Put every piece of a module's mutable state in it; module-level `let`s that hold such state are the bug
 * this exists to prevent.
 *
 * The kept state is checked against `schema` with a guard and used as it is, never parsed: a parsed
 * copy would lose its identity, its `$state` accessors and the timers and captures behind it. A
 * module's earlier evaluation may have kept another shape; that one is replaced by a fresh state.
 *
 * @param name - Unique per module (its path from src is a good choice).
 * @param schema - The state's shape: its inferred type is the state's type.
 * @param create - Makes the state the first time.
 */
export function keptAcrossSwaps<Schema extends z.ZodType<object>>({
  name,
  schema,
  create
}: {
  name: string;
  schema: Schema;
  create: () => z.infer<Schema>;
}) {
  const key = Symbol.for(`${KEY_PREFIX}${name}`);
  const isKept = createGuard(schema);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
  const existing: unknown = descriptor?.value;
  if (isKept(existing)) {
    return existing;
  }

  const created = create();
  // A state kept by an older evaluation that pinned it for good cannot be replaced: this one runs alone
  const isPinned = descriptor?.configurable === false;
  if (!isPinned) {
    Object.defineProperty(globalThis, key, {
      value: created,
      configurable: true
    });
  }

  return created;
}
