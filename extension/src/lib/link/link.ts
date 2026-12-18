import { defineMessaging, type Messenger } from "@gemini-live/messaging";
import { InstanceVerdict, LinkMessage, type LinkProtocolMap } from "@gemini-live/protocol/link";
import { z } from "@gemini-live/protocol/zod";

import { readActiveTabText } from "@/lib/page/page-text";
import { collectCookies } from "@/lib/session/google-cookies";
import { readInstance, retire } from "@/lib/session/instance";
import { rotateGoogleSession, type Rotation } from "@/lib/session/refresh";
import { reloadIfUpdated, reloadSoon } from "@/lib/session/self-update";
import { relayToShell } from "@/lib/shell/relay";

import type { Link, LinkSlot } from "./link-state";
import { readLinkInfo } from "./native-host";
import { createReconnector } from "./reconnect";
import { socketTransport } from "./socket-transport";

// The loopback WebSocket the desktop app hosts. It accepts only this extension's pinned ID. Its
// port is free-picked per run, so the extension asks the app's native messaging host for it, with
// a token, on every attempt: that works wherever the browser installed the extension from.
const LINK_PATH = "/google-session";

// The app may not be running yet; retry quietly until it is.
const RECONNECT_MS = 5000;

// The app says Hello the moment the socket opens. Whatever is on a stale port without saying it,
// with the right token, is not the app and never gets the session.
const HELLO_TIMEOUT_MS = 5000;

// The app answers from its own process at once; a slower reply means the link is gone.
const MESSAGE_TIMEOUT_MS = 10000;

// A sign-in or rotation changes several cookies at once; push them as one.
const ROTATION_DEBOUNCE_MS = 1500;

const instanceVerdictSchema = z.enum(InstanceVerdict);

type TimerHandle = ReturnType<typeof setTimeout>;

/** What this version of the code hung on one link's socket; taken off when it stops or the link ends. */
interface Attachment {
  messenger?: Messenger<LinkProtocolMap>;
  helloTimer?: TimerHandle;
  removers: (() => void)[];
}

/**
 * The link to the app, driven by this version of the code over the state in `slot` (a part that an
 * earlier version may have left, its socket still open). `stop` takes this version's listeners and
 * timers off, so the next version attaches its own to the same socket.
 */
export function createSessionLink({ slot, rotation }: { slot: LinkSlot; rotation: Rotation }) {
  const attachments = new Map<Link, Attachment>();
  const reconnector = createReconnector({
    slot,
    connect,
    isActive: link => !link.closed,
    delayMs: RECONNECT_MS
  });
  let pendingPush: TimerHandle | undefined;

  /** The messenger of the trusted, open link to the app, if there is one. */
  function trustedMessenger() {
    const link = slot.current;
    if (link === undefined) {
      return undefined;
    }

    const isOpen = link.trusted && link.socket?.readyState === WebSocket.OPEN;
    return isOpen ? attachments.get(link)?.messenger : undefined;
  }

  function detach(link: Link) {
    const attachment = attachments.get(link);
    if (attachment === undefined) {
      return;
    }

    attachments.delete(link);
    clearTimeout(attachment.helloTimer);
    attachment.messenger?.removeAllListeners();
    for (const remove of attachment.removers) {
      remove();
    }
  }

  /** Ends this attempt once, and lets the reconnector schedule the next. */
  function closeLink(link: Link) {
    if (link.closed) {
      return;
    }

    link.closed = true;
    detach(link);
    link.socket?.close();
    reconnector.disconnected(link);
  }

  /** Refuses anything but a Hello before the app has proven itself, ending the link as before. */
  function requireTrusted(link: Link) {
    const isCurrentTrustedLink = slot.current === link && link.trusted;
    if (isCurrentTrustedLink) {
      return;
    }

    closeLink(link);
    throw new Error("Not trusted: Hello first");
  }

  /**
   * Tells the app which install this is and whether the user just added it; false once the app
   * answered that the user has since added the extension elsewhere, and this install is turned off.
   */
  async function announceInstance(messenger: Messenger<LinkProtocolMap>) {
    let verdict: InstanceVerdict = InstanceVerdict.SERVE;
    try {
      verdict = instanceVerdictSchema.parse(await messenger.sendMessage(LinkMessage.INSTANCE, await readInstance()));
    } catch {
      // An app from before installs were told apart, or an unknown answer: keep serving.
    }

    if (verdict === InstanceVerdict.SERVE) {
      return true;
    }

    await retire();
    return false;
  }

  async function pushSession() {
    const messenger = trustedMessenger();
    if (!messenger) {
      return;
    }

    const cookies = await collectCookies();
    // The link can drop during the async cookie read; never answer through a replacement.
    if (trustedMessenger() !== messenger) {
      return;
    }

    // The link may drop before the app's receipt arrives; the next connect pushes again.
    messenger.sendMessage(LinkMessage.COOKIES, cookies).catch(() => undefined);
  }

  /** Pushes the session once a burst of cookie changes has settled. */
  function pushSoon() {
    slot.isPushPending = true;
    clearTimeout(pendingPush);
    pendingPush = setTimeout(async () => {
      pendingPush = undefined;
      slot.isPushPending = false;
      await pushSession();
    }, ROTATION_DEBOUNCE_MS);
  }

  function answer({
    link,
    messenger,
    attachment
  }: {
    link: Link;
    messenger: Messenger<LinkProtocolMap>;
    attachment: Attachment;
  }) {
    messenger.onMessage(LinkMessage.HELLO, async ({ data: token }) => {
      const isStaleLink = slot.current !== link || token !== link.info?.token;
      if (isStaleLink) {
        closeLink(link);
        throw new Error("Wrong token");
      }

      clearTimeout(attachment.helloTimer);
      link.trusted = true;
      // Answered before Hello is, so a retired install never pushes the browser's session
      const isServing = await announceInstance(messenger);
      if (isServing) {
        await pushSession();
      }
    });
    // The user added the extension to another browser since: turn this one off.
    messenger.onMessage(LinkMessage.RETIRE, async () => {
      requireTrusted(link);
      await retire();
    });
    // The app wants the current session now (e.g. it has none yet).
    messenger.onMessage(LinkMessage.QUERY, () => {
      requireTrusted(link);
      return collectCookies();
    });
    // The app's copy stopped working (Gemini says signed out / unavailable). Send what we have,
    // and rotate it; the new cookies follow through the cookie-change push.
    messenger.onMessage(LinkMessage.REFRESH, async () => {
      requireTrusted(link);
      await pushSession();
      await rotateGoogleSession(rotation);
    });
    // The app pings every ~20 s; the reply tells it the link is alive.
    messenger.onMessage(LinkMessage.PING, () => requireTrusted(link));
    // The app is about to hand Gemini a picture of the screen: the text the active tab shows, which
    // the app passes on only while this browser's window is the one in front
    messenger.onMessage(LinkMessage.PAGE_TEXT, () => {
      requireTrusted(link);
      return readActiveTabText();
    });
    // The app put a new build in this extension's folder: reload into it now rather than at the next
    // alarm. The browser's pages stay as they are.
    messenger.onMessage(LinkMessage.CHECK_UPDATE, async () => {
      requireTrusted(link);
      await reloadIfUpdated();
    });
    // Dev: a build changed files this extension can take live; the shell runs the swap, which imports
    // this module again, and its answer goes back through this version's messenger
    messenger.onMessage(LinkMessage.DEV_SWAP, ({ data: request }) => {
      requireTrusted(link);
      return relayToShell(request);
    });
    // Dev: a build changed what Chrome reads only when the extension loads
    messenger.onMessage(LinkMessage.DEV_RELOAD, async () => {
      requireTrusted(link);
      await reloadSoon();
    });
  }

  function startMessenger({ link, socket, attachment }: { link: Link; socket: WebSocket; attachment: Attachment }) {
    const frames = socketTransport(socket);
    const messenger = defineMessaging<LinkProtocolMap>(frames.transport, { timeoutMs: MESSAGE_TIMEOUT_MS });
    attachment.messenger = messenger;
    attachment.removers.push(() => frames.detach());
    answer({
      link,
      messenger,
      attachment
    });
  }

  /** Hangs this version's listeners on the link's socket, whether it is opening or open already. */
  function attach(link: Link) {
    const { socket } = link;
    if (socket === undefined) {
      return;
    }

    const isEnding = socket.readyState === WebSocket.CLOSING || socket.readyState === WebSocket.CLOSED;
    if (isEnding) {
      closeLink(link);
      return;
    }

    listen({
      link,
      socket
    });
  }

  function listen({ link, socket }: { link: Link; socket: WebSocket }) {
    const attachment: Attachment = { removers: [] };
    attachments.set(link, attachment);
    function onEnd() {
      closeLink(link);
    }

    function onOpen() {
      startMessenger({
        link,
        socket,
        attachment
      });
    }

    socket.addEventListener("close", onEnd);
    socket.addEventListener("error", onEnd);
    attachment.removers.push(() => {
      socket.removeEventListener("close", onEnd);
      socket.removeEventListener("error", onEnd);
    });

    if (!link.trusted) {
      attachment.helloTimer = setTimeout(onEnd, HELLO_TIMEOUT_MS);
    }

    if (socket.readyState === WebSocket.OPEN) {
      onOpen();
      return;
    }

    socket.addEventListener("open", onOpen, { once: true });
    attachment.removers.push(() => socket.removeEventListener("open", onOpen));
  }

  function connect() {
    const link: Link = {
      trusted: false,
      closed: false
    };
    readLinkInfo()
      .then(info => {
        if (link.closed) {
          return;
        }

        if (!info) {
          closeLink(link);
          return;
        }

        link.info = info;
        link.socket = new WebSocket(`ws://127.0.0.1:${info.port}${LINK_PATH}`);
        attach(link);
      })
      .catch(() => closeLink(link));
    return link;
  }

  return {
    /** Takes over the link an earlier version left, or connects; and pushes what it left waiting. */
    start() {
      if (slot.current !== undefined) {
        attach(slot.current);
      }

      reconnector.ensure();

      if (slot.isPushPending) {
        pushSoon();
      }
    },
    /**
     * Connects to the app unless already connected. Safe to call from the alarm and the
     * close-handler retry alike: never stacks sockets.
     */
    ensure: reconnector.ensure,
    pushSoon,
    /** The user just added this install: claim the session for this browser over the open link. */
    async announceClaim() {
      const messenger = trustedMessenger();
      if (messenger) {
        await announceInstance(messenger);
      }
    },
    /** Takes this version's listeners and timers off; the socket stays open for the next version. */
    stop() {
      reconnector.stop();
      clearTimeout(pendingPush);
      // Deleting the entry being visited is safe in a Map's iteration
      for (const link of attachments.keys()) {
        detach(link);
      }

      // An attempt still asking the native host continues in this version's code, so it is dropped
      // and the next version asks again
      const link = slot.current;
      if (link !== undefined && link.socket === undefined) {
        link.closed = true;
        slot.current = undefined;
      }
    }
  };
}
