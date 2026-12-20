import { Direction } from "@/google/protocols/glic.ts";

const HEBREW_LETTER = /\p{Script=Hebrew}/u;
const LATIN_LETTER = /\p{Script=Latin}/u;

const CaptionScript = {
  HEBREW: "hebrew",
  LATIN: "latin",
  OTHER: "other"
} as const;

interface Caption {
  direction: string;
  index: number;
  text: string;
}

function speakerOf({ direction }: Caption) {
  return direction === Direction.USER ? "you" : "gemini";
}

function scriptOf(text: string) {
  if (HEBREW_LETTER.test(text)) {
    return CaptionScript.HEBREW;
  }

  return LATIN_LETTER.test(text) ? CaptionScript.LATIN : CaptionScript.OTHER;
}

// One caption as a log line: who spoke, its place, its length and script, never its words, so a log
// shows what language each side used and when the turns changed hands
export function captionLogLine(caption: Caption) {
  const { index, text } = caption;
  return `glic caption: ${speakerOf(caption)} #${index}, ${text.length} chars, ${scriptOf(text)}`;
}

// Logs each caption twice, when it starts and once it is whole, instead of with every word it grows by:
// those lines buried everything else. The start still shows who was speaking if Live then hangs
export function createCaptionLogger({ write, now }: { write: (line: string) => void; now: () => number }) {
  let current: { line: Caption; startedAt: number; updatedAt: number } | undefined;

  function flush() {
    if (!current) {
      return;
    }

    const { line, startedAt, updatedAt } = current;
    current = undefined;
    write(`${captionLogLine(line)}, over ${Math.round(updatedAt - startedAt)} ms`);
  }

  return {
    flush,
    onCaption(line: Caption) {
      const at = now();
      const isSameLine = current?.line.index === line.index;
      if (current && isSameLine) {
        current.line = line;
        current.updatedAt = at;
        return;
      }

      // A late word of a line already logged
      const isEarlierLine = current !== undefined && line.index < current.line.index;
      if (isEarlierLine) {
        return;
      }

      flush();
      write(`glic caption: ${speakerOf(line)} #${line.index} started`);
      current = {
        line,
        startedAt: at,
        updatedAt: at
      };
    }
  };
}
