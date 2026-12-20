import type { Picture } from "@gemini-live/protocol/glic-payload";
import { z } from "@gemini-live/protocol/zod";

import type { GlicCommands } from "@/google/glic/glic-commands.ts";
import { type GlicHostEvent, GlicHostEventKind } from "@/google/glic/glic-events.ts";
import type { GlicState } from "@/google/glic/glic-state.ts";
import type { ToolSlot } from "@/google/glic/glic-tools.ts";
import type { GlicWebHost } from "@/google/glic/glic-web-host.ts";
import type { GlicSession } from "@/google/glic/session/glic-session.ts";
import type { Logger } from "@/google/ports.ts";
import {
  Direction,
  GlicMessage,
  glicStateSchema,
  GlicState as PageState,
  toolRequestSchema,
  transcriptLineSchema
} from "@/google/protocols/glic.ts";
import type { SessionSource } from "@/google/session/link/session-link.ts";
import type { SharedView } from "@/google/shared-view.ts";
import type { createEmitter } from "@/lib/emitter.ts";
import { errorMessage } from "@/lib/error-message.ts";

import { createCaptionLogger } from "./caption-log.ts";
import { createGlicRecovery } from "./glic-recovery.ts";
import type { FrameKeeper } from "./last-frame.ts";

function onBooted({
  state,
  commands,
  link,
  log
}: {
  state: GlicState;
  commands: GlicCommands;
  link: SessionSource;
  log: Logger;
}) {
  state.isBooted = true;
  log.write("glic: host adopted");

  const hasMicrophone = state.microphoneId !== null;
  if (hasMicrophone) {
    void commands.sendMic(state.microphoneId);
  }

  const isStartable = state.isActive && !state.isUnavailable && !link.isInSeveralBrowsers;
  if (isStartable) {
    void commands.sendStart();
  }
}

// Glic gives up on a picture after 2 s and answers from the one before
const PICTURE_LATE_MS = 2000;
const BASE64_RATIO = 0.75;
const BYTES_PER_KB = 1024;

// Logs what Gemini is shown when that changes - the first picture, none, or a late one - not each of the
// two a second
function createPictureLogger({ log, now }: { log: Logger; now: () => number }) {
  let hasPicture: boolean | undefined;

  return {
    reset() {
      hasPicture = undefined;
    },
    async watch(capture: () => Promise<Picture | null>) {
      const askedAt = now();
      const picture = await capture();
      const took = Math.round(now() - askedAt);
      const isChanged = hasPicture !== (picture !== null);
      hasPicture = picture !== null;
      if (isChanged) {
        const size = picture && `${Math.round((picture.data.length * BASE64_RATIO) / BYTES_PER_KB)} KB`;
        log.write(
          picture
            ? `glic: Gemini sees a picture, ${picture.width}x${picture.height}, ${size}, taken in ${took} ms`
            : "glic: no picture to show Gemini"
        );
      }

      if (took > PICTURE_LATE_MS) {
        log.write(`glic: a picture took ${took} ms, too late for Gemini to use`);
      }

      return picture;
    }
  };
}

// What the page tells the host. Registered once, not per control: a rebuilt control keeps the same
// messenger, which allows one listener per message.
export function registerGlicPageMessages({
  state,
  webHost,
  commands,
  session,
  events,
  view,
  keepFrame,
  tools,
  link,
  log,
  now
}: {
  state: GlicState;
  webHost: GlicWebHost;
  commands: GlicCommands;
  tools: ToolSlot;
  session: GlicSession;
  link: SessionSource;
  events: ReturnType<typeof createEmitter<GlicHostEvent>>;
  view: SharedView;
  // Keeps a copy of each frame Gemini gets (keepLastFrame in the app's data folder)
  keepFrame: FrameKeeper;
  log: Logger;
  now: () => number;
}) {
  const { messenger } = webHost;
  const captions = createCaptionLogger({
    write: line => log.write(line),
    now
  });
  const pictures = createPictureLogger({
    log,
    now
  });
  const recovery = createGlicRecovery({
    state,
    webHost,
    session,
    events,
    log,
    now
  });

  messenger.onMessage(GlicMessage.BOOTED, () => {
    captions.flush();
    onBooted({
      state,
      commands,
      link,
      log
    });
  });
  messenger.onMessage(GlicMessage.READY, () => {
    log.write("glic: live");
    pictures.reset();
    state.ready.resolve();
  });
  messenger.onMessage(GlicMessage.STATE, async message => {
    const parsed = glicStateSchema.safeParse(message.data);
    if (!parsed.success) {
      return;
    }

    // Each change of Live's state is told once: a pause the bridge resumes shows as resuming, then listening
    const isListening = parsed.data === PageState.LISTENING;
    if (!isListening) {
      captions.flush();
    }

    log.write(`glic: state ${parsed.data}`);
    // Live opens the microphone again each time it starts listening, unmuted; the user's mute holds
    if (isListening && state.isMuted) {
      await commands.sendMuted(true);
    }

    events.emit({
      kind: GlicHostEventKind.STATE,
      isListening
    });
  });
  messenger.onMessage(GlicMessage.TRANSCRIPT, message => {
    const parsed = transcriptLineSchema.safeParse(message.data);
    if (!parsed.success) {
      return;
    }

    captions.onCaption(parsed.data);
    events.emit({
      kind: GlicHostEventKind.CAPTION,
      text: parsed.data.text,
      isUser: parsed.data.direction === Direction.USER,
      index: parsed.data.index
    });
  });
  messenger.onMessage(GlicMessage.DIAGNOSTIC, message => {
    log.write(`glic page: ${String(message.data)}`);
  });
  messenger.onMessage(GlicMessage.ERROR, message => {
    const parsed = z.string().nullable().safeParse(message.data);
    recovery.onPageError(parsed.success ? parsed.data : null);
  });
  // Answered with its own message, not this request's reply: a Home switch outlasts the timeout
  messenger.onMessage(GlicMessage.CALL_TOOL, async message => {
    const parsed = toolRequestSchema.safeParse(message.data);
    if (!parsed.success) {
      return;
    }

    const { id, ...call } = parsed.data;
    log.write(`glic: tool call ${call.name} ${call.args}`);
    const result = await tools.run(call).catch((error: unknown) => ({ error: errorMessage(error) }));
    await commands.sendToolResult({
      id,
      result
    });
  });
  messenger.onMessage(GlicMessage.CAPTURE, async () => {
    const picture = await pictures.watch(() => view.capture());
    // Not awaited: the copy on disk must never hold the frame back from Glic's 2 s wait
    void keepFrame(picture);
    return picture;
  });
}
