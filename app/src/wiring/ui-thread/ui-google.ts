import type { MessagePort } from "node:worker_threads";

import { appDataDir } from "@gemini-live/protocol/app-data";
import { createMessagePortTransport } from "winui-svelte/state/host";

import { publishNativeHost } from "@/core/link/native-host-registration.ts";
import { createGoogleServices } from "@/google/google-services.ts";
import type { LinkPublisher } from "@/google/ports.ts";
import { serveGoogle } from "@/google/remote/google-server.ts";
import { createMedia } from "@/media/media.ts";
import { attachDevExtension } from "@/wiring/dev/dev-extension.ts";
import { describeSwap, onDevSwap } from "@/wiring/dev/dev-hot-swap.ts";
import { spawnAppWorker } from "@/wiring/dev/dev-workers.ts";
import { WorkerEntry } from "@/wiring/dev/worker-entries.ts";
import { sealer } from "@/wiring/ui-thread/secret-sealer.ts";

// The Google account's side: its hidden Gemini and Google Home pages are WebView2 controls, so they
// are built here, on the UI thread; the main thread reaches the engine over the link. Resolves once
// the link is served, and boots the pages and the extension link in the background.
export async function startGoogle({
  port,
  bridgesDirectory,
  audioWorkerUrl,
  uiaWorkerUrl,
  screenCaptureWorkerUrl,
  cameraWorkerUrl,
  nativeHostPath,
  isDebugging,
  log
}: {
  port: MessagePort;
  bridgesDirectory: string;
  audioWorkerUrl: URL;
  uiaWorkerUrl: URL;
  screenCaptureWorkerUrl: URL;
  cameraWorkerUrl: URL;
  nativeHostPath: string;
  isDebugging: boolean;
  log: (message: string) => void;
}) {
  const logger = { write: log };
  const publisher: LinkPublisher = {
    publish: link =>
      publishNativeHost({
        link,
        hostPath: nativeHostPath
      })
  };
  log("startup: Google: creating media");
  const media = createMedia({
    log,
    microphoneId: () => null,
    audioWorkerUrl,
    uiaWorkerUrl,
    spawnScreenCaptureWorker: () =>
      spawnAppWorker({
        entry: WorkerEntry.SCREEN_CAPTURE,
        url: screenCaptureWorkerUrl
      }),
    cameraWorkerUrl
  });
  log("startup: Google: creating services");
  const google = await createGoogleServices({
    dataDir: appDataDir(),
    media: media.mediaPort,
    sealer,
    linkPublisher: publisher,
    monitor: media.monitors.active(),
    log: logger,
    isDebugging,
    bridgesDir: bridgesDirectory
  });
  const { services } = google;
  const server = serveGoogle({
    transport: createMessagePortTransport({ port }),
    services,
    log: logger
  });
  // A dev hot swap: the services and the link's handlers are made again by the newest code; the pages,
  // the session link and the engines in use stay, so a Live call goes on (see dev-hot-swap.ts for what
  // takes new code in place and what does not yet)
  onDevSwap(report => {
    server.reserve(google.rebuild());
    log(
      `dev: swapped ${describeSwap(report)}; rebuilt the Google services and their link's handlers (the pages' hosts, the session link and a Live call keep the code they were made with)`
    );
  });
  log("startup: Google: serving, warming up");
  services
    .warmUp()
    .then(() => log("startup: Google: warmed up"))
    .catch((error: unknown) => log(`google warm-up: ${String(error)}`));

  // A dev run swaps each rebuild of the extension into the browsers (a no-op outside one)
  attachDevExtension({
    target: services,
    log
  }).catch((error: unknown) => log(`dev extension: ${String(error)}`));
}
