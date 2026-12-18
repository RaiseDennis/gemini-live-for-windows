// The text of the page the user looks at, read for the app from the runner: the browser injects the
// page-text file into the tab, so the reader runs there and only its text comes back. A file, not a
// function: the call crosses to the service worker as a message, which carries no code. Each injection
// reads the file from disk, so a dev build's change applies to the next read.
import type { ActiveTabText } from "@gemini-live/protocol/link";

import { executeScriptFile, getLastFocusedWindow, queryTabs } from "@/lib/shell/chrome-calls";

// src/entrypoints/page-text.ts, as the build names it
const PAGE_TEXT_SCRIPT = "page-text.js";

/**
 * The active tab of the window the user was last in, with the text it shows now; null when the
 * browser keeps the page from extensions (its own pages, the web store) or it has no page yet.
 */
export async function readActiveTabText() {
  try {
    const lastWindow = await getLastFocusedWindow();
    const [tab] = await queryTabs({
      active: true,
      windowId: lastWindow.id
    });
    if (tab === undefined) {
      return null;
    }

    const { id: tabId, url, title = "" } = tab;
    const isReadable = tabId !== undefined && url !== undefined;
    if (!isReadable) {
      return null;
    }

    const [injection] = await executeScriptFile({
      tabId,
      file: PAGE_TEXT_SCRIPT
    });
    if (injection?.result === undefined) {
      return null;
    }

    return {
      url,
      title,
      text: injection.result,
      isFocused: lastWindow.focused
    } satisfies ActiveTabText;
  } catch {
    return null;
  }
}
