import type { LiveEventSink } from "@/google/engine/live-event-sink.ts";

import type { Detours, SpeechRecord } from "./detours.ts";
import { type ReplyHush, ReplyVerdict } from "./reply-hush.ts";
import { unescapeMarkdown } from "./screen-prompt.ts";
import { classifyRefusal, classifyUtterance, IntentKind, type SpokenIntent } from "./spoken-intent.ts";

// Long enough that the user's utterance has settled before the app acts on it, short enough to
// beat Gemini's spoken refusal most of the time
const INTENT_SETTLE_MS = 1100;

// The two requests Gemini's text path answers
function runTextIntent({
  detours,
  request,
  kind
}: {
  detours: Detours;
  request: string;
  kind: typeof IntentKind.APP | typeof IntentKind.WEB;
}) {
  return kind === IntentKind.APP ? detours.runAppAction(request) : detours.runWebSearch(request);
}

function runIntent({ detours, request, intent }: { detours: Detours; request: string; intent: SpokenIntent }) {
  const isLights = intent.kind === IntentKind.LIGHTS;
  if (isLights) {
    return detours.runLights({
      request,
      isOn: intent.isOn
    });
  }

  return runTextIntent({
    detours,
    request,
    kind: intent.kind
  });
}

// The user's request has stopped changing: if it plainly targets a Google app, the lights or the
// web, handle it now
function createSettledHandler({
  detours,
  speech,
  onLights
}: {
  detours: Detours;
  speech: SpeechRecord;
  onLights: () => void;
}) {
  return function onIntentSettled() {
    const isHandled = detours.isRunning || speech.lastUserUtterance === detours.handledUtterance;
    if (isHandled) {
      return;
    }

    const intent = classifyUtterance(speech.lastUserUtterance);
    if (!intent) {
      return;
    }

    // The app carries the lights out itself, so whatever Gemini says to them can only contradict it
    if (intent.kind === IntentKind.LIGHTS) {
      onLights();
    }

    void runIntent({
      detours,
      request: speech.lastUserUtterance,
      intent
    });
  };
}

// Fallback: Gemini got there first and refused something the text path can do. Fix it there.
function createRefusalHandler({ detours, speech }: { detours: Detours; speech: SpeechRecord }) {
  let handledRefusalIndex = -1;

  return function onGeminiLine({ line, index }: { line: string; index: number }) {
    const isOpen =
      index !== handledRefusalIndex &&
      speech.lastUserUtterance.length > 0 &&
      speech.lastUserUtterance !== detours.handledUtterance;
    if (!isOpen) {
      return;
    }

    const refusal = classifyRefusal(line);
    if (!refusal) {
      return;
    }

    handledRefusalIndex = index;
    void runTextIntent({
      detours,
      request: speech.lastUserUtterance,
      kind: refusal
    });
  };
}

// Decides when a caption means a request Live cannot serve, and hands it to the detours
export function createIntentTriggers({
  detours,
  speech,
  sink,
  hush,
  now
}: {
  detours: Detours;
  speech: SpeechRecord;
  sink: LiveEventSink;
  hush: ReplyHush;
  now: () => number;
}) {
  let lastUserIndex = -1;
  const onIntentSettled = createSettledHandler({
    detours,
    speech,
    onLights: () => hush.begin(lastUserIndex)
  });
  const onGeminiLine = createRefusalHandler({
    detours,
    speech
  });
  let intentTimer: NodeJS.Timeout | undefined;

  function onGeminiCaption({ clean, index }: { clean: string; index: number }) {
    speech.lastGeminiLine = clean;
    speech.lastGeminiCaptionAt = now();

    // A hushed reply is shown only once it is clearly not contradicting what the app did
    const isHeldBack = hush.judge(clean) !== ReplyVerdict.PASS;
    if (isHeldBack) {
      return;
    }

    sink.transcript({
      text: clean,
      isUser: false
    });
    onGeminiLine({
      line: clean,
      index
    });
  }

  function onCaption({ text, isUser, index }: { text: string; isUser: boolean; index: number }) {
    const clean = unescapeMarkdown(text);
    if (!isUser) {
      onGeminiCaption({
        clean,
        index
      });
      return;
    }

    sink.transcript({
      text: clean,
      isUser
    });
    hush.onUserCaption(index);
    lastUserIndex = index;

    // The utterance revises in place, so restart the settle timer on each update
    speech.lastUserUtterance = clean;

    if (detours.isRunning) {
      return;
    }

    clearTimeout(intentTimer);
    intentTimer = setTimeout(onIntentSettled, INTENT_SETTLE_MS);
  }

  return {
    onCaption,
    dispose() {
      clearTimeout(intentTimer);
      hush.dispose();
    }
  };
}
