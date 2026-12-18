// The extension's logic, run in the runner page (src/entrypoints/session.ts declares it): the link to
// the app, the session rotation schedule, self-update and the install claim. A dev build imports it
// again; the link and the rotation cooldown are parts, so the socket to the app stays open across it.
import { isGoogleCookie } from "@gemini-live/protocol/google-session";
import { onExtensionEvent } from "winui-svelte/dev/extension";
import type { PageScriptContext } from "winui-svelte/dev/page";

import { createSessionLink } from "@/lib/link/link";
import { linkSlotPart } from "@/lib/link/link-state";
import { alarmSchema, cookieChangeSchema, createAlarm, getAlarm } from "@/lib/shell/chrome-calls";
import { ForwardedEvent } from "@/lib/shell/contract";

import { type Install, installSchema, recordInstall } from "./instance";
import { nextRotationAt, rotateGoogleSession, rotationPart } from "./refresh";
import { reloadIfUpdated } from "./self-update";

// Wakes the suspendable MV3 worker, which keeps the runner page open and reconnects a link dropped
// meanwhile, within 30 seconds: Chrome's floor for a periodic alarm (since Chrome 120).
const LINK_KEEPALIVE_MINUTES = 0.5;

/** Every alarm this extension creates; onAlarm dispatches on the name. */
enum AlarmName {
  /** Periodic keepalive that reconnects a dropped link. */
  LINK = "link",
  /** The next rotation of the Google session, so it stays fresh with no Google page open. */
  ROTATE = "rotate"
}

/** The names of this module's parts. */
enum SessionPart {
  LINK = "link",
  ROTATION = "rotation"
}

function report(error: unknown) {
  console.warn("Gemini Live session:", error);
}

async function scheduleRotation() {
  await createAlarm({
    name: AlarmName.ROTATE,
    info: {
      when: await nextRotationAt()
    }
  });
}

// The keepalive runs far more often than a rotation is due, so it only schedules one when none is
// waiting: scheduling again would keep pushing it back
async function scheduleMissingRotation() {
  const scheduled = await getAlarm(AlarmName.ROTATE);
  if (!scheduled) {
    await scheduleRotation();
  }
}

/** Starts this version of the logic; the returned `stop` takes its listeners off for the next one. */
export function startSession({ part }: PageScriptContext) {
  const slot = part(SessionPart.LINK, linkSlotPart);
  const rotation = part(SessionPart.ROTATION, rotationPart);
  const link = createSessionLink({
    slot,
    rotation
  });
  // Installs are recorded one at a time, in the order the shell forwarded them
  let installs = Promise.resolve();

  function takeInstall(install: Install) {
    installs = installs
      .then(async () => {
        const isClaim = await recordInstall(install);
        if (isClaim) {
          await link.announceClaim();
        }
      })
      .catch(report);
  }

  async function onAlarm(name: string) {
    if (name === AlarmName.ROTATE) {
      await rotateGoogleSession(rotation);
      await scheduleRotation();
      return;
    }

    if (name !== AlarmName.LINK) {
      return;
    }

    link.ensure();
    // The keepalive also starts the rotation schedule, and restores it if it was ever lost
    await scheduleMissingRotation();
    // A failed read is a copy still being written; the next alarm reads it again
    await reloadIfUpdated().catch(() => undefined);
  }

  const listeners = [
    onExtensionEvent({
      event: ForwardedEvent.STARTUP,
      listener: () => link.ensure()
    }),
    onExtensionEvent({
      event: ForwardedEvent.ALARM,
      listener(alarm) {
        const parsed = alarmSchema.safeParse(alarm);
        if (parsed.success) {
          onAlarm(parsed.data.name).catch(report);
        }
      }
    }),
    onExtensionEvent({
      event: ForwardedEvent.COOKIE_CHANGED,
      listener(change) {
        const parsed = cookieChangeSchema.safeParse(change);
        if (parsed.success && isGoogleCookie(parsed.data.cookie)) {
          link.pushSoon();
        }
      }
    }),
    onExtensionEvent({
      event: ForwardedEvent.INSTALLED,
      listener(details) {
        const parsed = installSchema.safeParse(details);
        if (parsed.success) {
          takeInstall(parsed.data);
        }
      }
    })
  ];

  // Every start (install, browser launch, a reload, a dev swap) reconnects, and the link pushes the
  // session the moment it opens
  link.start();
  createAlarm({
    name: AlarmName.LINK,
    info: {
      periodInMinutes: LINK_KEEPALIVE_MINUTES
    }
  }).catch(report);

  return {
    stop() {
      for (const removeListener of listeners) {
        removeListener();
      }

      link.stop();
    }
  };
}
