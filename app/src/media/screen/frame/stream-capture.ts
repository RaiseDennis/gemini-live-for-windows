import { type FrameSource, monitorItemOf, openFrameSource } from "winui-svelte/capture";

import type { Monitor } from "@/contracts/monitor.ts";
import { DETAIL_SETTINGS, fitToEdge, screenArea } from "@/media/screen/capture-geometry.ts";
import { maskSpans, paintSpans } from "@/media/screen/mask/frame-mask.ts";
import type { GrabRequest, ScreenCapture } from "@/media/screen/screen-capture.ts";

import { encodeRgba } from "./jpeg-encoder.ts";

// The screen as a stream, the way Gemini Live on Android shares it (a screen recording into an image
// reader, the newest frame always at hand): Windows.Graphics.Capture, the API the Snipping Tool records
// with, pushes a frame of the display whenever it changes, and a grab crops and scales the newest one
// on the GPU. A grab never waits on a fresh copy of the screen, and it sees what GDI cannot: games,
// video and other GPU-drawn windows. Where Windows refuses the capture, GDI grabs instead.

// Windows draws into the stream at most this often; a grab takes the newest frame, at its own pace
const STREAM_FRAMES_PER_SECOND = 5;
// A display's stream stops when nothing has grabbed it for this long (the session ended)
const IDLE_STOP_MS = 10_000;
// A new stream's first frame comes within a moment; one that takes longer is treated as refused
const FIRST_FRAME_WAIT_MS = 1000;
// After Windows refuses a display, GDI serves it this long before the stream is tried again
const REFUSED_RETRY_MS = 30_000;

interface Stream {
  source: FrameSource;
  idleTimer: ReturnType<typeof setTimeout> | undefined;
}

// A display by its name and place: a stream is of one display as it was laid out when it started
function streamKey(monitor: Monitor) {
  return `${monitor.deviceName}@${monitor.x},${monitor.y},${monitor.width}x${monitor.height}`;
}

function waitAtMost({ promise, milliseconds }: { promise: Promise<void>; milliseconds: number }) {
  return Promise.race([
    promise,
    new Promise<void>(resolve => {
      setTimeout(resolve, milliseconds);
    })
  ]);
}

export function createStreamScreenCapture({ fallback }: { fallback: ScreenCapture }) {
  const streams = new Map<string, Stream>();
  const refusedUntil = new Map<string, number>();

  function stop(key: string) {
    const stream = streams.get(key);
    streams.delete(key);

    if (stream) {
      clearTimeout(stream.idleTimer);
      stream.source.close();
    }
  }

  function streamOf(monitor: Monitor) {
    const key = streamKey(monitor);
    const open = streams.get(key);
    const stream = open ?? {
      source: openFrameSource({
        item: monitorItemOf(monitor),
        targetFramesPerSecond: STREAM_FRAMES_PER_SECOND,
        isCursorCaptured: true
      }),
      idleTimer: undefined
    };
    streams.set(key, stream);
    clearTimeout(stream.idleTimer);
    stream.idleTimer = setTimeout(() => stop(key), IDLE_STOP_MS);
    return stream;
  }

  async function grabFromStream({ monitor, region, detail, masks = [] }: GrabRequest) {
    const area = screenArea({
      monitor,
      region
    });
    const isAreaMissing = area === undefined;
    if (isAreaMissing) {
      throw new RangeError(`Display ${monitor.deviceName} has no area to capture`);
    }

    const { maxEdge, quality } = DETAIL_SETTINGS[detail];
    const size = fitToEdge({
      size: area,
      maxEdge
    });
    const request = {
      region: {
        x: area.x - monitor.x,
        y: area.y - monitor.y,
        width: area.width,
        height: area.height
      },
      size
    };
    const { source } = streamOf(monitor);
    let frame = source.readFrame(request);
    if (frame === undefined) {
      await waitAtMost({
        promise: source.whenFirstFrame(),
        milliseconds: FIRST_FRAME_WAIT_MS
      });
      frame = source.readFrame(request);
    }

    if (frame === undefined) {
      throw new Error(`Windows streamed no frame of display ${monitor.deviceName}`);
    }

    // The frame is `size` unless the display changed under the stream, so map to what came back
    paintSpans({
      bytes: frame.pixels,
      spans: maskSpans({
        masks,
        area,
        size: frame
      })
    });
    return encodeRgba({
      pixels: frame.pixels,
      width: frame.width,
      height: frame.height,
      quality
    });
  }

  async function grab(request: GrabRequest) {
    const key = streamKey(request.monitor);
    const isRefused = (refusedUntil.get(key) ?? 0) > Date.now();
    if (isRefused) {
      return fallback.grab(request);
    }

    try {
      return await grabFromStream(request);
    } catch {
      stop(key);
      refusedUntil.set(key, Date.now() + REFUSED_RETRY_MS);
      return fallback.grab(request);
    }
  }

  function dispose() {
    // A Map's iteration carries on past the entry just deleted
    for (const key of streams.keys()) {
      stop(key);
    }

    fallback.dispose();
  }

  return {
    grab,
    dispose
  } satisfies ScreenCapture;
}
