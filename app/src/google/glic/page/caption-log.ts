import { Direction } from "@/google/protocols/glic.ts";

const HEBREW_LETTER = /\p{Script=Hebrew}/u;
const LATIN_LETTER = /\p{Script=Latin}/u;

const CaptionScript = {
  HEBREW: "hebrew",
  LATIN: "latin",
  OTHER: "other"
} as const;

function scriptOf(text: string) {
  if (HEBREW_LETTER.test(text)) {
    return CaptionScript.HEBREW;
  }

  return LATIN_LETTER.test(text) ? CaptionScript.LATIN : CaptionScript.OTHER;
}

// One caption as a log line: who spoke, its place, its length and script, never its words, so a log
// shows what language each side used and when the turns changed hands
export function captionLogLine({ direction, index, text }: { direction: string; index: number; text: string }) {
  const speaker = direction === Direction.USER ? "you" : "gemini";
  return `glic caption: ${speaker} #${index}, ${text.length} chars, ${scriptOf(text)}`;
}
