import operatingSystem from "node:os";

import { EngineKind, type LiveEvent, LiveEventKind, LiveStatus } from "@/contracts/live-engine.ts";
import type { PillContext } from "@/pill/context.ts";

const MS_PER_SECOND = 1000;
const INTERRUPTIONS: readonly string[] = [LiveStatus.RESUMING, LiveStatus.RECONNECTING];

// One conversation as its log file sums it up
export interface SessionRecord {
  readonly startedAt: number;
  liveAt: number | undefined;
  userTurns: number;
  geminiTurns: number;
  interruptions: number;
  isUserSpeaking: boolean | undefined;
  isInterrupted: boolean;
}

function seconds(milliseconds: number) {
  return `${(milliseconds / MS_PER_SECOND).toFixed(1)} s`;
}

// What the session runs on, the first thing to know about one that failed. Never the account's name
function describeSetup({ state, deps }: PillContext) {
  const { settings } = deps;
  const microphone = state.microphones.find(({ id }) => id === settings.microphoneId);
  const isGoogle = settings.engine === EngineKind.GOOGLE;
  return [
    `app ${deps.updates.installed ?? "unpackaged"}`,
    `Windows ${operatingSystem.release()}`,
    `engine ${settings.engine}`,
    isGoogle ? `connected by ${settings.googleWay}` : `API key ${settings.hasApiKey ? "set" : "missing"}`,
    `microphone ${microphone?.name ?? (settings.microphoneId === null ? "Windows' default" : "not listed yet")}`,
    `muted ${state.isMuted}`,
    `displays ${state.displays.length}`
  ].join(", ");
}

// Gives the conversation a log file of its own, opened by what it runs on
export function beginSessionLog(context: PillContext) {
  context.deps.startSessionLog();
  context.deps.log(`setup: ${describeSetup(context)}`);
  context.state.sessionRecord = {
    startedAt: performance.now(),
    liveAt: undefined,
    userTurns: 0,
    geminiTurns: 0,
    interruptions: 0,
    isUserSpeaking: undefined,
    isInterrupted: false
  };
}

export function recordLive({ state }: PillContext) {
  const record = state.sessionRecord;
  if (record) {
    record.liveAt ??= performance.now();
  }
}

// Counts turns and interruptions. A caption is told again with every word, so a turn is a change of speaker
export function recordEvent({ context, event }: { context: PillContext; event: LiveEvent }) {
  const record = context.state.sessionRecord;
  if (!record) {
    return;
  }

  const isNewTurn = event.kind === LiveEventKind.TRANSCRIPT && event.isUser !== record.isUserSpeaking;
  if (isNewTurn) {
    record.isUserSpeaking = event.isUser;
    record[event.isUser ? "userTurns" : "geminiTurns"] += 1;
    return;
  }

  const isLiveStatus = event.kind === LiveEventKind.STATUS && record.liveAt !== undefined;
  if (isLiveStatus) {
    const isInterrupted = INTERRUPTIONS.includes(event.status);
    record.interruptions += isInterrupted && !record.isInterrupted ? 1 : 0;
    record.isInterrupted = isInterrupted;
  }
}

// Closes the conversation's part of the log, once, with why it ended and how it went
export function endSessionLog({ context, reason }: { context: PillContext; reason: string }) {
  const { state, deps } = context;
  const record = state.sessionRecord;
  if (!record) {
    return;
  }

  state.sessionRecord = undefined;
  const live = record.liveAt === undefined ? "never went live" : `live after ${seconds(record.liveAt - record.startedAt)}`;
  deps.log(
    [
      `session ended: ${reason}`,
      `lasted ${seconds(performance.now() - record.startedAt)}`,
      live,
      `turns: you ${record.userTurns}, Gemini ${record.geminiTurns}`,
      `interrupted ${record.interruptions} times`
    ].join("; ")
  );
}
