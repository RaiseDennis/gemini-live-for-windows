type TimerHandle = ReturnType<typeof setTimeout>;

/** Where the connection lives: a part, so it outlives a swap of the code that drives it. */
interface ConnectionSlot<Connection> {
  current?: Connection | undefined;
}

/**
 * Owns one retry timer over the connection in `slot`. In particular, an alarm can reconnect while a
 * close-handler retry is pending; `ensure` cancels that retry so it cannot create a second live
 * socket later. Close events from superseded connections are ignored for the same reason. `stop`
 * drops the timer, so a swapped version's timer never fires into the code it replaced.
 */
export function createReconnector<Connection>({
  slot,
  connect,
  isActive,
  delayMs
}: {
  slot: ConnectionSlot<Connection>;
  connect: () => Connection;
  isActive: (connection: Connection) => boolean;
  delayMs: number;
}) {
  let retry: TimerHandle | undefined;

  function cancelRetry() {
    clearTimeout(retry);
    retry = undefined;
  }

  /** Connects unless the current connection is still active. Never stacks connections. */
  function ensure() {
    const isConnectionActive = slot.current !== undefined && isActive(slot.current);
    if (isConnectionActive) {
      return;
    }

    cancelRetry();
    slot.current = connect();
  }

  /** Reports that `connection` closed; schedules one retry if it was the current one. */
  function disconnected(connection: Connection) {
    if (slot.current !== connection) {
      return;
    }

    slot.current = undefined;

    if (retry !== undefined) {
      return;
    }

    retry = setTimeout(() => {
      retry = undefined;
      ensure();
    }, delayMs);
  }

  return {
    ensure,
    disconnected,
    stop: cancelRetry
  };
}
