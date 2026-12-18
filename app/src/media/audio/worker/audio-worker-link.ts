import { errorMessage } from "@/lib/error-message.ts";
import type { AudioWorkerLink } from "@/media/audio/audio-duplex.ts";
import { AudioEventKind } from "@/media/audio/audio-protocol.ts";
import { spawnAppWorker } from "@/wiring/dev/dev-workers.ts";
import { WorkerEntry } from "@/wiring/dev/worker-entries.ts";

// A worker thread of its own for audio: its timers are plain libuv timers, not tied to the window's
// dispatcher, and the graph's polling never waits on painting. A crash of the thread reaches the
// listener as a `failed` event.
export function createAudioWorkerLink({ workerUrl }: { workerUrl: URL }) {
  const worker = spawnAppWorker({
    entry: WorkerEntry.AUDIO,
    url: workerUrl
  });
  return {
    post: (command, transfer = []) => worker.postMessage(command, [...transfer]),
    onMessage(listener) {
      worker.on("message", listener);
      worker.on("error", error =>
        listener({
          kind: AudioEventKind.FAILED,
          message: errorMessage(error)
        })
      );
    },
    async terminate() {
      await worker.terminate();
    }
  } satisfies AudioWorkerLink;
}
