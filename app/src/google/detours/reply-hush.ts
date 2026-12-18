import type { GlicHost } from "@/google/glic/glic-host.ts";

import { refuses } from "./spoken-intent.ts";

// Long enough for Gemini's whole reply to the handled request; the page has its own, longer cap
const HUSH_MS = 15_000;

// A reply this long that has not refused yet is not going to: Gemini refuses in its first words
const DECIDING_WORDS = 5;

export const ReplyVerdict = {
  // Show the caption as it is
  PASS: "pass",
  // Hold it back: too short to tell yet
  HOLD: "hold",
  // Drop it: Gemini contradicts what the app did
  DROP: "drop"
} as const;

// Gemini's reply to a request the app already carried out (the lights) can only contradict it,
// since Live has no way to do it: "I can't control your lights". So while the app acts, Gemini's
// voice is silenced and its reply held back; a refusal is dropped, anything else is let through and
// the voice restored. The hush ends with the user's next utterance, or after a while.
export function createReplyHush({ host }: { host: Pick<GlicHost, "hushVoice"> }) {
  let hushedUserIndex: number | undefined;
  let timer: NodeJS.Timeout | undefined;
  let hasRefused = false;

  function end() {
    clearTimeout(timer);

    if (hushedUserIndex === undefined) {
      return;
    }

    hushedUserIndex = undefined;
    void host.hushVoice(false);
  }

  return {
    // Hushes Gemini's reply to the user's utterance at this index
    begin(userIndex: number) {
      clearTimeout(timer);
      hushedUserIndex = userIndex;
      hasRefused = false;
      timer = setTimeout(end, HUSH_MS);
      void host.hushVoice(true);
    },
    end,
    // A new utterance from the user is a new turn, which Gemini may answer
    onUserCaption(index: number) {
      const isNewTurn = hushedUserIndex !== undefined && index !== hushedUserIndex;
      if (isNewTurn) {
        end();
      }
    },
    // What to do with a line of Gemini's while hushed
    judge(line: string) {
      if (hushedUserIndex === undefined) {
        return ReplyVerdict.PASS;
      }

      // Once Gemini has refused, the rest of its reply (offering a workaround, say) goes with it
      const isRefusal = hasRefused || refuses(line);
      if (isRefusal) {
        hasRefused = true;
        return ReplyVerdict.DROP;
      }

      const isDecided = line.trim().split(/\s+/).length >= DECIDING_WORDS;
      if (!isDecided) {
        return ReplyVerdict.HOLD;
      }

      end();
      return ReplyVerdict.PASS;
    },
    dispose: end
  };
}

export type ReplyHush = ReturnType<typeof createReplyHush>;
