import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ActiveTabText } from "@gemini-live/protocol/link";

import { createPageTextReader } from "./page-text.ts";

const JOB_TAB: ActiveTabText = {
  url: "https://www.linkedin.com/jobs/view/1",
  title: "Software Engineer | LinkedIn",
  text: "Software Engineer\nAbout the job",
  isFocused: true
};
const EDGE_TITLE = "Software Engineer | LinkedIn and 4 more pages - Work - Microsoft​ Edge";
const SLOW_MS = 50;
const TIMEOUT_MS = 10;

function readerOf(tabs: ActiveTabText[]) {
  return createPageTextReader({ readActiveTabs: async () => tabs });
}

describe("page text", () => {
  it("is the text of the active tab whose browser window is the one in front", async () => {
    const page = await readerOf([JOB_TAB]).read(EDGE_TITLE);
    assert.deepEqual(page, {
      url: JOB_TAB.url,
      title: JOB_TAB.title,
      text: JOB_TAB.text
    });
  });

  it("is none for a window that is not that tab", async () => {
    assert.equal(await readerOf([JOB_TAB]).read("notes.txt - Notepad"), undefined);
  });

  it("is none while the browser's window is not focused", async () => {
    const behind = {
      ...JOB_TAB,
      isFocused: false
    };
    assert.equal(await readerOf([behind]).read(EDGE_TITLE), undefined);
  });

  it("is none for a tab without a title, which every window title starts with", async () => {
    const untitled = {
      ...JOB_TAB,
      title: ""
    };
    assert.equal(await readerOf([untitled]).read(EDGE_TITLE), undefined);
  });

  it("picks the browser in front when the extension is on in several", async () => {
    const other = {
      ...JOB_TAB,
      title: "Inbox",
      isFocused: false
    };
    const page = await readerOf([other, JOB_TAB]).read(EDGE_TITLE);
    assert.equal(page?.title, JOB_TAB.title);
  });

  it("is none, never late, when the extension is slow to answer", async () => {
    const reader = createPageTextReader({
      readActiveTabs: () => new Promise(resolve => setTimeout(() => resolve([JOB_TAB]), SLOW_MS)),
      timeoutMs: TIMEOUT_MS
    });
    assert.equal(await reader.read(EDGE_TITLE), undefined);
  });

  it("is none when the link fails", async () => {
    const reader = createPageTextReader({
      async readActiveTabs() {
        throw new Error("gone");
      }
    });
    assert.equal(await reader.read(EDGE_TITLE), undefined);
  });
});
