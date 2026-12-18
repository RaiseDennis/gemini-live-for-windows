// Live announces itself with a tone each time it starts and each time it pauses: two short files
// from Google's static host. Live also pauses by itself every half minute, and the bridge resumes it,
// which would play both tones again and again. So the tones are held back, except for a moment after
// the user starts or ends Live themselves.
import { z } from "@gemini-live/protocol/zod";

import { GlicPart } from "@/glic/glic_parts";
import type { Installation } from "@/shared/installation";
import { guardedPart, type TakePart } from "@/shared/page_script";

const TONE_SOURCE = /^https:\/\/gemini\.gstatic\.com\/.+\.ogg(?:$|\?)/;

/** The gate's part, kept across a hot swap: until when the tones may still play. */
const tonesPart = guardedPart({
  schema: z.object({ until: z.number() }),
  create: () => ({ until: 0 })
});

/** Holds back Live's tones. The gate is `allowFor`: tones may play for that many milliseconds. */
export function muteTones({ installation, part }: { installation: Installation; part: TakePart }) {
  const audible = part(GlicPart.TONES, tonesPart);
  // The original play, typed as a plain function so it can be kept apart from its prototype
  const original: { play: (this: HTMLMediaElement) => Promise<void> } = HTMLMediaElement.prototype;
  const { play } = original;
  installation.replace({
    target: HTMLMediaElement.prototype,
    key: "play",
    value: function playGated(this: HTMLMediaElement) {
      const isTone = TONE_SOURCE.test(this.currentSrc);
      const isHeldBack = isTone && Date.now() > audible.until;
      if (isHeldBack) {
        return Promise.resolve();
      }

      return play.call(this);
    }
  });

  return {
    allowFor(milliseconds: number) {
      audible.until = Date.now() + milliseconds;
    }
  };
}
