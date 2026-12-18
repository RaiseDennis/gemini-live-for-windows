import { forwardTrigger } from "@/core/instance/instance.ts";
import { describeActivation, userArguments } from "@/entry/activation/activation.ts";
import { triggerOf } from "@/wiring/main-thread/triggers/first-trigger.ts";

/**
 * Hands this launch's press to the app already running, before this copy loads the app's code. Each
 * key press starts a copy of the app; one that loaded the whole main thread first (from the dev run,
 * seconds) only to learn the app was running made every press seconds late. With no app answering,
 * the copy goes on to start, and startApp's claim settles a race between two first launches.
 *
 * @param options - The process arguments, for tests.
 * @returns Whether a running app took the press.
 */
export function forwardToRunningApp({ argv = process.argv }: { argv?: readonly string[] } = {}) {
  return forwardTrigger({ trigger: triggerOf(describeActivation({ args: userArguments(argv) })) });
}
