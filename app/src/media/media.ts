import type { Worker } from "node:worker_threads";

import { createUiaWorker } from "winui-svelte/automation";
import { allowBorderlessCapture } from "winui-svelte/capture";

import type { Monitor } from "@/contracts/monitor.ts";
import { errorMessage } from "@/lib/error-message.ts";
import { spawnAppWorker } from "@/wiring/dev/dev-workers.ts";
import { WorkerEntry } from "@/wiring/dev/worker-entries.ts";

import { createAudioDuplex } from "./audio/audio-duplex.ts";
import { createAudioWorkerLink } from "./audio/worker/audio-worker-link.ts";
import { installCameraApis, openCamera } from "./camera/camera.ts";
import { systemClock } from "./clock.ts";
import { createDisplayNative } from "./display/display-native.ts";
import { createMonitors, watchDisplays } from "./display/monitors.ts";
import { createMediaPort } from "./media-port.ts";
import { readForegroundWindow } from "./screen-text/foreground-window.ts";
import { createOcrScreenTextReader, createUiaScreenTextReader } from "./screen-text/screen-text.ts";
import { createScreenSource } from "./screen/screen-source.ts";
import { createScreenCaptureWorker } from "./screen/worker/screen-capture-worker-link.ts";

// The real devices behind every consumer's port, built once. The process must already be per-monitor DPI
// aware (ensureDpiAware, first thing on the main thread) and the WinRT runtime initialised on this thread.
export function createMedia({
  log,
  microphoneId,
  audioWorkerUrl,
  uiaWorkerUrl,
  spawnScreenCaptureWorker,
  cameraWorkerUrl,
  ownProcessId = process.pid
}: {
  log: (message: string) => void;
  // The Windows device id the pill's microphone picker chose, or null for the default microphone
  microphoneId: () => string | null;
  // The bundled audio worker's file; each conversation's audio thread starts from it
  audioWorkerUrl: URL;
  // The bundled UI Automation worker's file; screen text is read on its thread
  uiaWorkerUrl: URL;
  // Starts a screen capture worker thread (spawnWorker: from the bundle, or the source in dev); every
  // screen grab, the masking of our own windows, its JPEG encode and the OCR fallback's text
  // recognition run on it
  spawnScreenCaptureWorker: () => Worker;
  // The bundled camera worker's file; winui-svelte holds the webcam on its thread
  cameraWorkerUrl: URL;
  ownProcessId?: number;
}) {
  const uninstallCameraApis = installCameraApis({
    spawnCameraWorker: start =>
      spawnAppWorker({
        ...start,
        entry: WorkerEntry.CAMERA,
        url: cameraWorkerUrl
      })
  });
  const native = createDisplayNative();
  const monitors = createMonitors({ native });
  const screenCapture = createScreenCaptureWorker({
    spawn: spawnScreenCaptureWorker,
    log
  });
  // Windows rings a captured display with its own border (red on Windows 11) unless the app may
  // leave it out. The request can ask the user, which takes this thread's windows: made from the
  // capture worker it never answers. The answer holds for the whole app, the worker's streams too
  void allowBorderlessCapture().then(isAllowed => {
    log(`screen capture: Windows ${isAllowed ? "leaves its border out" : "draws its border"}`);
  });
  // The OCR reader's grabs and text reads get a thread of their own: a recognition pass can run for
  // seconds, and behind it the frame Glic pulls would miss its 2 s wait, leaving Gemini on the last one
  const textCapture = createScreenCaptureWorker({
    spawn: spawnScreenCaptureWorker,
    log
  });
  const foreground = {
    foregroundWindow: readForegroundWindow,
    foregroundDisplayName: native.foregroundDisplayName,
    ownProcessId
  };
  const uiaWorker = createUiaWorker({
    spawn: () =>
      spawnAppWorker({
        entry: WorkerEntry.UIA,
        url: uiaWorkerUrl
      })
  });
  const screenText = createUiaScreenTextReader({
    ...foreground,
    readText: ({ hwnd, excludeProcessId }) =>
      uiaWorker.readText({
        target: {
          hwnd
        },
        excludeProcessId
      }),
    fallback: createOcrScreenTextReader({
      ...foreground,
      grab: request => textCapture.grab(request),
      readLines: request => textCapture.readLines(request)
    }),
    log
  });

  return {
    monitors,
    screenSource: createScreenSource({ screenCapture }),
    mediaPort: createMediaPort({
      screenCapture,
      screenText,
      foregroundTitle: () => readForegroundWindow()?.title,
      openCamera: () =>
        openCamera({
          onError: error => log(`camera: ${errorMessage(error)}`)
        })
    }),
    // One per conversation: it owns a worker thread, which `dispose()` ends
    createAudioDuplex: () =>
      createAudioDuplex({
        link: createAudioWorkerLink({ workerUrl: audioWorkerUrl }),
        microphoneId
      }),
    onDisplaysChanged: (listener: (current: Monitor[]) => void) =>
      watchDisplays({
        monitors,
        clock: systemClock,
        onChange: listener
      }),
    dispose() {
      uiaWorker.close();
      screenCapture.dispose();
      textCapture.dispose();
      uninstallCameraApis();
    }
  };
}

export type Media = ReturnType<typeof createMedia>;
