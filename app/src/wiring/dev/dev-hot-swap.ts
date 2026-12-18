import type { SWAPPED_EVENT, SwappedEvent } from "winui-svelte/runner";

// Only the event's type is imported: the runner's module pulls in Vite, which the bundle must not carry
const swappedEvent: typeof SWAPPED_EVENT = "winui:swapped";

// The part of Vite's `import.meta.hot` used here; it exists only while the module server runs the code
interface HotContext {
  on(event: typeof SWAPPED_EVENT, listener: (event: SwappedEvent) => void): void;
}

declare global {
  interface ImportMeta {
    readonly hot?: HotContext;
  }
}

/**
 * How code joins the dev hot swap (winui-svelte's module server, `winui-svelte/vite` hot-swap):
 *
 * - A top-level function or class is a stable forwarder: every call, from anywhere, runs the newest
 *   code, and an object made by an older class gets the newest methods. Behaviour there swaps by itself.
 * - A function made inside another one (an arrow in the object a `createX()` factory returns, a
 *   callback it registers) keeps the body it was made with. For an object made once at start that
 *   lives on (a page host, the session link, the media workers), keep such functions thin: let them
 *   call a top-level function or a method, which swaps, or rebuild the object from `onDevSwap` over
 *   the state it keeps, as the Google services and the pill controller do.
 * - Module state that must outlive a swap is a top-level `let`, or a `const` made by a call; both keep
 *   their value while their initialiser is unchanged.
 *
 * Pending upstream (winui-svelte): functions made inside factories swapping in place, worker threads
 * and the native messaging host running from source and restarting on their next use, and kept state.
 */
type SwapListener = (event: SwappedEvent) => void;

// Kept through swaps of this file (a `const` made by `new`), so a rebuild registered earlier still runs
const listeners = new Set<SwapListener>();

// Registered again each time this file evaluates; Vite drops the previous evaluation's listener
import.meta.hot?.on(swappedEvent, event => {
  for (const listener of listeners) {
    listener(event);
  }
});

// While `bun run dev` runs, calls `listener` after each saved file was swapped in; the returned
// function stops. In the bundle nothing is ever swapped, so it is never called.
export function onDevSwap(listener: SwapListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
