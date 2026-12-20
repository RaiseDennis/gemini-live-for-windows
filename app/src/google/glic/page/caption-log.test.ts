import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { createCaptionLogger } from "./caption-log.ts";

describe("caption log", () => {
  it("logs a caption when it starts and once it is whole, never its words", () => {
    const lines: string[] = [];
    let clock = 0;
    const captions = createCaptionLogger({
      write: line => lines.push(line),
      now: () => clock
    });
    function hear({ index, text, direction }: { index: number; text: string; direction: string }) {
      captions.onCaption({
        direction,
        index,
        text
      });
      clock += 100;
    }

    hear({
      index: 0,
      text: "what",
      direction: "user"
    });
    hear({
      index: 0,
      text: "what is this",
      direction: "user"
    });
    hear({
      index: 1,
      text: "A window",
      direction: "assistant"
    });
    // A late word of the question, after the answer began
    hear({
      index: 0,
      text: "what is this?",
      direction: "user"
    });
    captions.flush();
    captions.flush();

    assert.deepEqual(lines, [
      "glic caption: you #0 started",
      "glic caption: you #0, 12 chars, latin, over 100 ms",
      "glic caption: gemini #1 started",
      "glic caption: gemini #1, 8 chars, latin, over 0 ms"
    ]);
  });
});
