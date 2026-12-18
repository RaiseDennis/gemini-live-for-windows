import type { PageText, Picture } from "@gemini-live/protocol/glic-payload";

import type { Monitor, Region } from "@/contracts/monitor.ts";
import { errorMessage } from "@/lib/error-message.ts";

import { GrabDetail, type JpegFrame, type Logger, type MediaPort, MIME_JPEG, type WebcamPort } from "./ports.ts";
import type { PageTextSource } from "./session/link/page-text.ts";

async function attempt<T>({ label, work, log }: { label: string; work: () => Promise<T>; log: Logger }) {
  try {
    return await work();
  } catch (error) {
    log.write(`${label} failed: ${errorMessage(error)}`);
    return undefined;
  }
}

// The webcam, opened and closed on request. `onSwitch` runs before a real change of source, since
// the other source's picture is no stand-in for the new one.
function createCameraSource({ media, log, onSwitch }: { media: MediaPort; log: Logger; onSwitch: () => void }) {
  let camera: WebcamPort | undefined;

  // False if the camera could not be opened, leaving the screen as the source
  async function use(isOn: boolean) {
    const isUsingCamera = camera !== undefined;
    const isUnchanged = isOn === isUsingCamera;
    if (isUnchanged) {
      return true;
    }

    onSwitch();

    if (isOn) {
      try {
        camera = await media.openWebcam();
        log.write("glic: sharing the camera");
        return true;
      } catch (error) {
        log.write(`camera unavailable: ${errorMessage(error)}`);
        return false;
      }
    }

    const old = camera;
    camera = undefined;
    await old?.dispose();
    log.write("glic: sharing the screen");
    return true;
  }

  return {
    use,
    get current() {
      return camera;
    }
  };
}

interface ViewState {
  lastFrame: JpegFrame | undefined;
  // The page text last handed on, to tell a page that has not drawn its new content yet
  lastPage: PageText | undefined;
  monitor: Monitor;
  region: Region | undefined;
}

interface ViewSources {
  media: MediaPort;
  pageText: PageTextSource;
  log: Logger;
  state: ViewState;
  camera: ReturnType<typeof createCameraSource>;
}

function grabScreen({ media, log, state }: Pick<ViewSources, "media" | "log" | "state">) {
  return attempt({
    label: "grab",
    log,
    work: () =>
      media.grab({
        monitor: state.monitor,
        region: state.region,
        detail: GrabDetail.SHARP
      })
  });
}

// A sharp grab of the shared display, and the text of the browser tab in front, read while the grab
// runs: a picture of a whole display is too small for Gemini to read body text in. The text is kept
// only with a fresh picture of the same window, so both show one page at one moment. None while
// Gemini sees only a circled region: the whole page's text would pull it off that.
async function shootScreen({ media, pageText, log, state }: Omit<ViewSources, "camera">) {
  const windowTitle = media.foregroundTitle();
  const isPageWanted = windowTitle !== undefined && state.region === undefined;
  const page = isPageWanted ? pageText.read(windowTitle) : Promise.resolve(undefined);
  const frame = await grabScreen({
    media,
    log,
    state
  });
  const title = media.foregroundTitle();
  const isSameFreshWindow = frame !== undefined && title === windowTitle;
  return {
    frame,
    title,
    page: isSameFreshWindow
      ? freshPage({
          page: await page,
          state
        })
      : undefined
  };
}

// A single-page site (LinkedIn) changes its address and title before it draws the new content, so the
// first read after a move can hold the previous page's text under the new name, and Gemini answered
// about page C from page B's text. Text that is the last page's, word for word, under another address
// is that: it is left out until the page has drawn its own
function freshPage({ page, state }: { page: PageText | undefined; state: ViewState }) {
  if (!page) {
    return undefined;
  }

  const { lastPage } = state;
  const isPreviousContent = lastPage !== undefined && lastPage.url !== page.url && lastPage.text === page.text;
  if (isPreviousContent) {
    return undefined;
  }

  state.lastPage = page;
  return page;
}

// A picture for the page's pull: the camera's, or a sharp grab of the shared display. A failed
// grab keeps the last good picture rather than leaving Gemini blind for a frame.
async function capturePicture({ camera, ...sources }: ViewSources) {
  // The camera's picture is of no window
  const shot = camera.current
    ? {
        frame: camera.current.grab(),
        title: undefined,
        page: undefined
      }
    : await shootScreen(sources);
  const { state } = sources;
  const shown = shot.frame ?? state.lastFrame;
  state.lastFrame = shown;

  if (!shown) {
    return null;
  }

  const picture: Picture = {
    data: Buffer.from(shown.jpeg).toString("base64"),
    mimeType: MIME_JPEG,
    width: shown.width,
    height: shown.height,
    title: shot.title,
    page: shot.page
  };
  return picture;
}

// An exact text copy of the window on the shared display, which the page hands Gemini as the
// tab's page content next to each picture. None while the camera is shared, or while Gemini sees
// only a circled region: the whole window's text would pull it off that.
async function readScreenText({ media, log, state, camera }: ViewSources) {
  const isOffScreen = camera.current !== undefined || state.region !== undefined;
  if (isOffScreen) {
    return null;
  }

  const view = await attempt({
    label: "screen text",
    log,
    work: () => media.readScreenText(state.monitor)
  });
  return view ?? null;
}

// What Gemini sees through the glic page: the shared display, or the webcam in its place. The page
// pulls a picture, and a text copy of the window, whenever it wants one; this only decides which
// source answers.
export function createSharedView({
  media,
  pageText,
  monitor,
  log
}: {
  media: MediaPort;
  pageText: PageTextSource;
  monitor: Monitor;
  log: Logger;
}) {
  const state: ViewState = {
    lastFrame: undefined,
    lastPage: undefined,
    monitor,
    region: undefined
  };
  const camera = createCameraSource({
    media,
    log,
    onSwitch() {
      state.lastFrame = undefined;
    }
  });

  const sources: ViewSources = {
    media,
    pageText,
    log,
    state,
    camera
  };

  return {
    // Shares the webcam instead of the screen, or switches back
    useCamera: camera.use,
    capture: () => capturePicture(sources),
    read: () => readScreenText(sources),
    get isUsingCamera() {
      return camera.current !== undefined;
    },
    get monitor() {
      return state.monitor;
    },
    set monitor(value: Monitor) {
      state.monitor = value;
    },
    get region() {
      return state.region;
    },
    set region(value: Region | undefined) {
      state.region = value;
    }
  };
}

export type SharedView = ReturnType<typeof createSharedView>;
