import type { DevSwapRequest } from "@gemini-live/protocol/link";
import { z } from "@gemini-live/protocol/zod";
import { attachExtension } from "winui-svelte/dev/runtime";

// While `bun run dev` runs, the browser extension follows its dev build with winui-svelte's
// attachExtension: the folders come from `dev.extension` in winui.config.ts, each finished build's
// changed files are copied to the folder the browser loads the extension from, and the extension takes
// them live over the session link (its logic runs in an offscreen runner page that imports a changed
// module again); only what Chrome reads when the extension loads (the manifest, the service worker)
// makes it reload. Nothing happens outside a dev run.

// What the swaps act on: the session link to the connected extensions (google-services.ts)
interface DevExtensionTarget {
  requestExtensionSwap(request: DevSwapRequest): Promise<readonly unknown[]>;
  requestExtensionReload(): Promise<void>;
}

// One browser's answer to a swap, as winui-svelte's shell reports it; the dev runtime checks the
// merged report again
const swapAnswerSchema = z.object({
  modules: z.array(
    z.looseObject({
      name: z.string(),
      outcome: z.string(),
      rebuilt: z.array(z.string()),
      error: z.string().optional()
    })
  ),
  contentScripts: z.array(
    z.object({
      file: z.string(),
      tabs: z.number()
    })
  ),
  problems: z.array(z.string())
});
type SwapAnswer = z.infer<typeof swapAnswerSchema>;

// The extension loads the new files when it next starts, and nothing runs the old ones meanwhile
const NO_EXTENSION_LINKED = "no browser extension is linked; it loads the new build when it next starts";

// Every linked browser runs the same folder, so the answers merge into one report
function mergeAnswers(answers: readonly unknown[]) {
  const parsed = answers.map(answer => swapAnswerSchema.parse(answer));
  const merged: SwapAnswer = {
    modules: parsed.flatMap(answer => answer.modules),
    contentScripts: parsed.flatMap(answer => answer.contentScripts),
    problems: parsed.length === 0 ? [NO_EXTENSION_LINKED] : parsed.flatMap(answer => answer.problems)
  };
  return merged;
}

/** Keeps the extension in step with its dev build; the returned handle stops it. */
export async function attachDevExtension({
  target,
  log
}: {
  target: DevExtensionTarget;
  log: (message: string) => void;
}) {
  return attachExtension({
    requestReload: () => target.requestExtensionReload(),
    requestSwap: async ({ type, files }) =>
      mergeAnswers(
        await target.requestExtensionSwap({
          type,
          files: [...files]
        })
      ),
    log
  });
}
