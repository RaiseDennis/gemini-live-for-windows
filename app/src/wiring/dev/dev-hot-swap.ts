import type { DevSwapReport } from "winui-svelte/dev/runtime";

/**
 * How code joins the dev hot swap: winui-svelte's dev runtime (`winui-svelte/dev/runtime`) swaps each
 * saved module in place, keeps the state put in `kept`, and restarts a dev worker whose source
 * changed at its next use. `onDevSwap` calls its listener after each committed swap with what it did.
 *
 * - A top-level function or class is a stable forwarder: every call, from anywhere, runs the newest
 *   code, and an object made by an older class gets the newest methods.
 * - A function made inside another one (an arrow in the object a `createX()` factory returns) keeps
 *   the body it was made with until winui-svelte swaps closures too; rebuild such objects from
 *   `onDevSwap`, as the Google services and the pill controller do.
 */
export { onDevSwap } from "winui-svelte/dev/runtime";

// One line for the log: the files a swap changed, and what it could not swap
export function describeSwap({ modules, unswappable }: DevSwapReport) {
  const names = modules.map(file => file.split(/[\\/]/u).at(-1)).join(", ");
  const stuck = unswappable.map(({ subject, reason }) => `${subject} (${reason})`).join("; ");
  return stuck === "" ? names : `${names}; not swapped: ${stuck}`;
}
