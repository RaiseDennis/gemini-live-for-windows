// Transcript from the Live wire. Glic's caption overlay labels some of Gemini's own speech "You:"
// (the "Let me check on that" filler before a tool call, sometimes whole answers), but the Live
// channel itself never confuses the two: the user's words arrive as the server's input
// transcription and Gemini's as its output transcription. So read them off the wire. Frame layout:
// docs/live-transcript-wire.md.
import { z } from "@gemini-live/protocol/zod";

import { GlicPart } from "@/glic/glic_parts";
import { Direction } from "@/glic/glic_protocol";
import type { Installation } from "@/shared/installation";
import { guardedPart, type TakePart } from "@/shared/page_script";

import { tapLiveDownlinks } from "./downlink_tap";
import { type Utterance, utteranceSchema } from "./transcript";

/** No utterance: what an index of the wire holds while none is open. */
const NONE = -1;

/** The wire's part, kept across a hot swap: the session's utterances so far and where it is in them. */
const wirePart = guardedPart({
  schema: z.object({
    // In the order the wire opened them; the array index is the transcript index
    utterances: z.array(utteranceSchema),
    // The user utterance still being transcribed
    openUser: z.number().int(),
    // A user utterance Gemini's reply closed before its final transcript arrived
    unfinishedUser: z.number().int(),
    // The Gemini utterance still being spoken
    openAssistant: z.number().int(),
    hasWireSeen: z.boolean(),
    // When a reply to the user's words is overdue; null once Gemini responds
    replyDueAt: z.number().nullable(),
    // When the answer after a tool call is overdue; null once it starts
    toolAnswerDueAt: z.number().nullable()
  }),
  create: () => ({
    utterances: [],
    openUser: NONE,
    unfinishedUser: NONE,
    openAssistant: NONE,
    hasWireSeen: false,
    replyDueAt: null,
    toolAnswerDueAt: null
  })
});

// Live can hang without showing anything: the user's words are transcribed, the mic keeps
// streaming, yet Gemini never answers - at once, or after starting a tool such as its search.
const NO_REPLY_MS = 12_000;
const NO_TOOL_ANSWER_MS = 45_000;
/** A tool event names what it runs, such as "google_search:search". */
const TOOL_NAME = /^[a-z_]+:[a-z_]+$/i;

/** Field indexes in a server message, MSG. */
enum MsgField {
  SEQ = 0,
  SERVER_CONTENT = 1,
  STATUS = 3,
  INPUT_TRANSCRIPTION = 7
}

/** Field indexes in MSG[ServerContent]. */
enum ContentField {
  AUDIO_CONFIG = 0,
  GENERATION_COMPLETE = 2,
  INTERRUPTED = 3,
  OUTPUT_TRANSCRIPTION = 5
}

/** Every string anywhere in a nested array, depth first. */
function nestedStrings(value: unknown) {
  return [value].flat(Infinity).filter(item => typeof item === "string");
}

function firstString(value: unknown) {
  return nestedStrings(value)[0] ?? null;
}

/** Whether any string in a nested array names a tool. */
function namesTool(value: unknown) {
  return nestedStrings(value).some(text => TOOL_NAME.test(text));
}

/**
 * Follows every Live downlink Glic opens and hands `relay` each utterance as it grows, keyed by
 * its index in the session.
 */
export function tapLiveTranscript({
  installation,
  relay,
  part
}: {
  installation: Installation;
  relay: (index: number, utterance: Utterance) => void;
  part: TakePart;
}) {
  const wire = part(GlicPart.WIRE, wirePart);

  function utteranceAt(index: number) {
    const utterance = wire.utterances[index];
    if (utterance === undefined) {
      throw new Error(`No utterance at index ${index}`);
    }

    return utterance;
  }

  function relayUtterance(index: number) {
    relay(index, utteranceAt(index));
  }

  /** Opens a new utterance; its index. */
  function openUtterance(direction: Direction) {
    return (
      wire.utterances.push({
        direction,
        text: ""
      }) - 1
    );
  }

  /** The user utterance an input transcript belongs to: the open one, or else a new one. */
  function inputUtterance(isFinal: boolean) {
    if (wire.openUser >= 0) {
      return wire.openUser;
    }

    const isClosingUserUtterance = isFinal && wire.unfinishedUser >= 0;
    // A late final belongs to the utterance Gemini's reply closed, not to a new one.
    if (isClosingUserUtterance) {
      return wire.unfinishedUser;
    }

    return openUtterance(Direction.USER);
  }

  /**
   * Input transcription, MSG[7]: the user's whole utterance so far, `[[text]]` while partial and
   * `[null, [text]]` once final. Cumulative, so it replaces; the final one closes the utterance.
   */
  function onInputTranscript(field: unknown[]) {
    const text = firstString(field);
    if (text === null) {
      return;
    }

    const isFinal = field[0] === null;
    const index = inputUtterance(isFinal);
    utteranceAt(index).text = text;
    wire.openUser = isFinal ? NONE : index;
    wire.unfinishedUser = NONE;
    wire.replyDueAt = Date.now() + NO_REPLY_MS;
    relayUtterance(index);
  }

  /**
   * Output transcription, MSG[1][5] = [fragment, startTime, endTime, first]: one piece of what
   * Gemini is saying, `first` = 1 on a generation's opening fragment. Appended.
   */
  function onOutputTranscript(field: unknown[]) {
    const [fragment, , , first] = field;
    if (typeof fragment !== "string") {
      return;
    }

    const isNewAssistantUtterance = wire.openAssistant < 0 || first === 1;
    if (isNewAssistantUtterance) {
      wire.openAssistant = openUtterance(Direction.ASSISTANT);
      // Gemini answering means the user's turn is over, even if its final transcript never came.
      wire.unfinishedUser = wire.openUser;
      wire.openUser = NONE;
    }

    utteranceAt(wire.openAssistant).text += fragment;
    relayUtterance(wire.openAssistant);
  }

  /**
   * Routes one server message. MSG = [seq, serverContent, ...]; inside serverContent, [5] is the
   * output transcription, [2] generation complete and [3] interrupted (barge-in) - both of which
   * end Gemini's utterance. Audio and acks are otherwise ignored, but any serverContent or tool
   * status means Gemini is responding. A tool's answer comes as a new generation, which opens with
   * its audio config ([0]), so a tool call is awaited until then or until the user barges in.
   */
  function onServerMessage(msg: unknown) {
    const isNotSequencedMessage = !Array.isArray(msg) || typeof msg[MsgField.SEQ] !== "string";
    if (isNotSequencedMessage) {
      return;
    }

    const input: unknown = msg[MsgField.INPUT_TRANSCRIPTION];
    if (Array.isArray(input)) {
      wire.hasWireSeen = true;
      onInputTranscript(input);
    }

    const status: unknown = msg[MsgField.STATUS];
    if (Array.isArray(status)) {
      wire.replyDueAt = null;

      if (namesTool(status)) {
        wire.toolAnswerDueAt = Date.now() + NO_TOOL_ANSWER_MS;
      }
    }

    const content: unknown = msg[MsgField.SERVER_CONTENT];
    if (!Array.isArray(content)) {
      return;
    }

    wire.replyDueAt = null;
    const isToolOver = content[ContentField.AUDIO_CONFIG] != null || content[ContentField.INTERRUPTED] != null;
    if (isToolOver) {
      wire.toolAnswerDueAt = null;
    }

    const output: unknown = content[ContentField.OUTPUT_TRANSCRIPTION];
    if (Array.isArray(output)) {
      wire.hasWireSeen = true;
      onOutputTranscript(output);
    }

    const isTurnEnded = content[ContentField.GENERATION_COMPLETE] != null || content[ContentField.INTERRUPTED] != null;
    if (isTurnEnded) {
      wire.openAssistant = NONE;
    }
  }

  tapLiveDownlinks({
    installation,
    onServerMessage,
    part
  });

  return {
    // Cleared in place: the state is the part the next version adopts
    reset() {
      wire.utterances.length = 0;
      wire.openUser = NONE;
      wire.unfinishedUser = NONE;
      wire.openAssistant = NONE;
      wire.replyDueAt = null;
      wire.toolAnswerDueAt = null;
    },
    seen: () => wire.hasWireSeen,
    overdueAt: () => wire.replyDueAt ?? wire.toolAnswerDueAt
  };
}
