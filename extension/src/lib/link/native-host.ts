// Asks the app's native messaging host where this run of the app listens.
import { defineMessaging, type Transport } from "@gemini-live/messaging";
import { linkInfoSchema, NATIVE_HOST_NAME, NativeMessage, type NativeProtocolMap } from "@gemini-live/protocol/link";

import { sendNativeMessage } from "@/lib/shell/chrome-calls";

// The browser starts the host process per ask; give it time to boot before calling the link gone.
const NATIVE_TIMEOUT_MS = 10000;

/**
 * The native host as a messaging transport, one request and one reply per post: the browser starts
 * the host, frames the JSON both ways, and closes it once it answered. A host that is missing or
 * crashed calls `onFailure` at once rather than leaving the sender to time out.
 */
function nativeTransport(onFailure: () => void) {
  const receivers: ((envelope: unknown) => void)[] = [];
  return {
    post(envelope) {
      sendNativeMessage({
        application: NATIVE_HOST_NAME,
        message: envelope
      })
        .then(reply => {
          for (const receive of receivers) {
            receive(reply);
          }
        })
        .catch(onFailure);
    },
    listen(receive) {
      receivers.push(receive);
    }
  } satisfies Transport;
}

/**
 * The running app's link, asked of its native messaging host; undefined when the host isn't
 * installed or the app isn't running, so the caller retries later.
 */
export async function readLinkInfo() {
  const failed = Promise.withResolvers<undefined>();
  const messenger = defineMessaging<NativeProtocolMap>(
    nativeTransport(() => failed.resolve(undefined)),
    { timeoutMs: NATIVE_TIMEOUT_MS }
  );
  try {
    const reply = await Promise.race([messenger.sendMessage(NativeMessage.LINK), failed.promise]);
    const info = linkInfoSchema.safeParse(reply);
    return info.success ? info.data : undefined;
  } catch {
    return undefined;
  } finally {
    messenger.removeAllListeners();
  }
}
