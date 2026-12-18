import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { PageText } from "@gemini-live/protocol/glic-payload";

import { TEST_MONITOR } from "@/live/fakes.ts";

import type { MediaPort } from "./ports.ts";
import { createSharedView } from "./shared-view.ts";

const TAB_TITLE = "Software Engineer | LinkedIn";
const WINDOW_TITLE = `${TAB_TITLE} - Google Chrome`;
const PAGE: PageText = {
  url: "https://www.linkedin.com/jobs/view/1",
  title: TAB_TITLE,
  text: "About the job"
};
const REGION = {
  x: 0,
  y: 0,
  width: 10,
  height: 10
};

// The screen, as `titles` are the window in front at each read, and `grabs` whether each grab works
function viewOf({ titles, grabs = [true] }: { titles: string[]; grabs?: boolean[] }) {
  const reads: string[] = [];
  let titleRead = 0;
  let grabbed = 0;
  const media: MediaPort = {
    async grab() {
      const isGrabbed = grabs[Math.min(grabbed, grabs.length - 1)];
      grabbed += 1;
      return isGrabbed
        ? {
            jpeg: new Uint8Array([1, 2]),
            width: 10,
            height: 5
          }
        : undefined;
    },
    readScreenText: async () => undefined,
    foregroundTitle() {
      const title = titles[Math.min(titleRead, titles.length - 1)];
      titleRead += 1;
      return title;
    },
    async openWebcam() {
      throw new Error("no camera");
    }
  };
  const view = createSharedView({
    media,
    pageText: {
      async read(windowTitle) {
        reads.push(windowTitle);
        return PAGE;
      }
    },
    monitor: TEST_MONITOR,
    log: {
      write: () => undefined
    }
  });
  return {
    view,
    reads
  };
}

describe("shared view page text", () => {
  it("goes with a picture of the browser tab it was read from", async () => {
    const { view, reads } = viewOf({ titles: [WINDOW_TITLE] });
    const picture = await view.capture();
    assert.deepEqual(reads, [WINDOW_TITLE]);
    assert.deepEqual(picture?.page, PAGE);
    assert.equal(picture?.title, WINDOW_TITLE);
  });

  it("is dropped when another window came in front during the grab", async () => {
    const { view } = viewOf({ titles: [WINDOW_TITLE, "notes.txt - Notepad"] });
    const picture = await view.capture();
    assert.equal(picture?.page, undefined);
    assert.equal(picture?.title, "notes.txt - Notepad");
  });

  it("never goes with an older picture kept from a failed grab", async () => {
    const { view } = viewOf({
      titles: [WINDOW_TITLE],
      grabs: [true, false]
    });
    await view.capture();
    const kept = await view.capture();
    assert.ok(kept);
    assert.equal(kept.page, undefined);
  });

  it("is not read while Gemini sees only a circled region", async () => {
    const { view, reads } = viewOf({ titles: [WINDOW_TITLE] });
    view.region = REGION;
    const picture = await view.capture();
    assert.deepEqual(reads, []);
    assert.equal(picture?.page, undefined);
  });
});
