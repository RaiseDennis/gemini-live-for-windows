// Gemini's voice plays through the page's Web Audio graph into a context's speakers. The gate puts a
// gain node in front of the speakers of every context Glic wires to them, so the app can silence one
// reply it knows is wrong (Gemini refusing the lights the app has just switched) while the Live
// session, its microphone and its captions carry on untouched.
import { z } from "@gemini-live/protocol/zod";

import type { Installation } from "@/shared/installation";

/** Gain levels of the gate. */
const Level = {
  OPEN: 1,
  SHUT: 0
} as const;

/** A short fade, so cutting the voice mid-word does not click. */
const FADE_SECONDS = 0.015;

/** The longest the voice stays hushed should the app never restore it (gone, or the message lost). */
const MAX_HUSH_MS = 20_000;

/** What the gate hands a newer bridge: the gain in front of each context's speakers, and the hush. */
export const voiceHandoverSchema = z.object({
  gains: z.instanceof(WeakMap<BaseAudioContext, GainNode>),
  made: z.instanceof(Set<WeakRef<GainNode>>),
  isHushed: z.boolean()
});
type VoiceHandover = z.infer<typeof voiceHandoverSchema>;

type ConnectRest = [output?: number, input?: number];

/** AudioNode's connect and disconnect as plain function properties, so they can be kept and called. */
interface PatchableNode {
  connect: (this: AudioNode, target: AudioNode, ...rest: ConnectRest) => AudioNode;
  disconnect: (this: AudioNode, target?: AudioNode, ...rest: ConnectRest) => void;
}

/** Routes every connection to a context's speakers through a gain the app can shut. */
export function gateVoice({
  installation,
  handover
}: {
  installation: Installation;
  handover: VoiceHandover | undefined;
}) {
  const gains = handover?.gains ?? new WeakMap<BaseAudioContext, GainNode>();
  // A WeakMap cannot be walked, so the gains made are also kept here, weakly, to hush them all
  const made = handover?.made ?? new Set<WeakRef<GainNode>>();
  const state = { isHushed: handover?.isHushed ?? false };
  let reopenTimer: ReturnType<typeof setTimeout> | undefined;

  const nodePrototype: PatchableNode = AudioNode.prototype;
  const { connect, disconnect } = nodePrototype;

  function levelOf(isHushed: boolean) {
    return isHushed ? Level.SHUT : Level.OPEN;
  }

  /** The gain in front of a context's speakers, made and wired on first use. */
  function gainFor(speakers: AudioDestinationNode) {
    const { context } = speakers;
    const known = gains.get(context);
    if (known) {
      return known;
    }

    const gain = context.createGain();
    gain.gain.value = levelOf(state.isHushed);
    connect.call(gain, speakers);
    gains.set(context, gain);
    made.add(new WeakRef(gain));
    return gain;
  }

  installation.replace({
    target: nodePrototype,
    key: "connect",
    value(this: AudioNode, target: AudioNode, ...rest: ConnectRest) {
      const isSpeakers = target instanceof AudioDestinationNode;
      if (!isSpeakers) {
        return connect.call(this, target, ...rest);
      }

      connect.call(this, gainFor(target), ...rest);
      return target;
    }
  });
  installation.replace({
    target: nodePrototype,
    key: "disconnect",
    value(this: AudioNode, target?: AudioNode, ...rest: ConnectRest) {
      const isSpeakers = target instanceof AudioDestinationNode;
      if (!isSpeakers) {
        disconnect.call(this, target, ...rest);
        return;
      }

      disconnect.call(this, gainFor(target), ...rest);
    }
  });

  /** Fades every gate made so far to the current level; one whose context is gone is forgotten. */
  function setHushed(isHushed: boolean) {
    clearTimeout(reopenTimer);
    state.isHushed = isHushed;
    for (const ref of made) {
      const gain = ref.deref();
      if (!gain) {
        made.delete(ref);
        continue;
      }

      gain.gain.setTargetAtTime(levelOf(isHushed), gain.context.currentTime, FADE_SECONDS);
    }

    if (isHushed) {
      reopenTimer = setTimeout(() => setHushed(false), MAX_HUSH_MS);
    }
  }

  installation.onDispose(() => clearTimeout(reopenTimer));

  return {
    setHushed,
    handOver: () => ({
      gains,
      made,
      isHushed: state.isHushed
    })
  };
}
