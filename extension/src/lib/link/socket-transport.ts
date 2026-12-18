import type { Transport } from "@gemini-live/messaging";

/**
 * The link's socket as a messaging transport: JSON text frames both ways. `detach` stops it listening,
 * so a swapped version's messenger takes over the same socket and the earlier one answers nothing more;
 * the earlier one can still send, so a reply it owes goes out.
 */
export function socketTransport(socket: WebSocket) {
  const listeners: ((event: MessageEvent) => void)[] = [];
  const transport = {
    post(envelope) {
      // A closing socket drops the frame; its sender's timeout reports it.
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(envelope));
      }
    },
    listen(receive) {
      function listener({ data }: MessageEvent) {
        if (typeof data !== "string") {
          return;
        }

        try {
          receive(JSON.parse(data));
        } catch {
          // Not ours to interpret; the app only sends JSON.
        }
      }

      listeners.push(listener);
      socket.addEventListener("message", listener);
    }
  } satisfies Transport;
  return {
    transport,
    detach() {
      for (const listener of listeners.splice(0)) {
        socket.removeEventListener("message", listener);
      }
    }
  };
}
