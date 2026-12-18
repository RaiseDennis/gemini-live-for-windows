import type { PageText } from "@gemini-live/protocol/glic-payload";
import type { ActiveTabText } from "@gemini-live/protocol/link";

import { withinMs } from "@/google/web-host/timeout.ts";

// The text goes with the picture it was read with: a read slower than this is dropped, and the
// picture goes without text rather than wait for it, or carry an older one. A UI Automation and OCR
// read once lagged the picture by seconds, and Gemini answered from that older text.
const PAGE_TEXT_TIMEOUT_MS = 400;

/** The text of the browser tab in the window titled `windowTitle`; undefined when it is none. */
export interface PageTextSource {
  read(windowTitle: string): Promise<PageText | undefined>;
}

// A browser names its window after its active tab ("<tab> - Google Chrome", "<tab> and 3 more pages
// - Work - Microsoft Edge"), and tells which of its windows has the focus: both must hold, so the
// text is of the very tab on screen, never of a browser behind the window in front
function isTabInWindow({ tab, windowTitle }: { tab: ActiveTabText; windowTitle: string }) {
  return tab.isFocused && tab.title !== "" && windowTitle.startsWith(tab.title);
}

/** Reads the text of the tab in front from the browser extension, over the session link. */
export function createPageTextReader({
  readActiveTabs,
  timeoutMs = PAGE_TEXT_TIMEOUT_MS
}: {
  readActiveTabs: () => Promise<ActiveTabText[]>;
  timeoutMs?: number;
}) {
  return {
    async read(windowTitle) {
      try {
        const tabs = await withinMs({
          work: readActiveTabs(),
          durationMs: timeoutMs,
          label: "page text"
        });
        const tab = tabs.find(candidate =>
          isTabInWindow({
            tab: candidate,
            windowTitle
          })
        );
        return (
          tab && {
            url: tab.url,
            title: tab.title,
            text: tab.text
          }
        );
      } catch {
        return undefined;
      }
    }
  } satisfies PageTextSource;
}
