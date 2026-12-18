import type { PageText, Picture } from "@gemini-live/protocol/glic-payload";
// The GlicBrowserHost we hand Glic's web client (ported from Chrome's own dev host): what it reports
// about the browser, and the shared screen it serves as the focused tab. bootstrap.ts hands it over.
import { z } from "@gemini-live/protocol/zod";

import { FormFactor, HostCapability, PANEL_STATE, Platform, TAB_ID } from "./glic_api";
import { HOME_TOOLS, parseToolCall, type ToolCall, toolError, type ToolResult } from "./home_tools";
import { observable, settableObservable, settableObservableSchema } from "./observable";
import { annotatedPageContent, byteStream } from "./page_content";

// Glic sends Live one screenshot per focused tab id, so a fixed id gives one picture per turn. A
// new id this often makes its viewport input pull a fresh frame each time, like Live on Android.
// Glic has no throttle of its own, and the newest frame is all the model has: at 1 s a question
// asked right after the screen changed was answered from the picture before. The monitor ticks every
// 300 ms, so this gives a frame every 600 ms
const SCREEN_NUDGE_MS = 500;
// The focused tab's title while no window is in front (the desktop, the camera)
const DESKTOP_TITLE = "Desktop";
// Glic drops a picture that takes this long (TabViewportInput's wait)
const GLIC_FRAME_WAIT_MS = 2000;
// One this slow is reported before it gets there
const SLOW_FRAME_MS = 1500;

// The page text of a frame goes with the frames Glic pulls next to it for this long at most: they
// come every 600 ms while Live runs, so older text is of a screen Gemini no longer sees
const PAGE_TEXT_MAX_AGE_MS = 2000;

/** What Glic asks of a tab's context; the screenshot and the page content are served, the rest is passed by. */
const contextOptionsSchema = z
  .looseObject({
    viewportScreenshot: z.boolean().optional(),
    annotatedPageContent: z.boolean().optional()
  })
  .optional();
type ContextOptions = z.infer<typeof contextOptionsSchema>;

const focusedTabSchema = z.object({
  tabId: z.string(),
  url: z.string(),
  title: z.string(),
  faviconUrl: z.string(),
  documentMimeType: z.string(),
  isMediaActive: z.boolean()
});

const focusedTabStateSchema = z.object({ hasFocus: z.object({ tabData: focusedTabSchema }) });

const screenshotSchema = z.object({
  data: z.instanceof(ArrayBuffer),
  mimeType: z.string(),
  widthPixels: z.number(),
  heightPixels: z.number()
});

const tabContextSchema = z.object({
  tabData: focusedTabSchema,
  viewportScreenshot: screenshotSchema.optional(),
  screenshotInfo: z
    .object({
      widthPixels: z.number(),
      heightPixels: z.number()
    })
    .optional(),
  // The tab's text as Chromium's AnnotatedPageContent protobuf (page_content.ts)
  annotatedPageData: z.object({ annotatedPageContent: z.instanceof(ReadableStream) }).optional()
});
type TabContext = z.infer<typeof tabContextSchema>;

/** The text of the browser tab a frame showed, and when that frame was taken. */
interface ShownPage {
  page: PageText;
  takenAt: number;
}

/** What the host needs from the session and the app. */
interface HostSession {
  /** The user wants Live running; screen frames flow only while it does. */
  isActive(): boolean;
  /** A picture of the shared screen from the app; null if none comes in time. */
  capture(): Promise<Picture | null>;
  /** Glic closed its panel: Live is idle. */
  onClosePanel(): void;
  /** A picture came too late for Glic, or not at all: Gemini keeps the last one meanwhile. */
  onLateFrame(text: string): void;
  /** Glic took the text of a page it had not taken before: a line for the app's log. */
  onPageText(text: string): void;
  /** Live asked to run a declared tool: run it and return the result the model gets back. */
  callTool(call: ToolCall): Promise<ToolResult>;
}

/**
 * What the host hands a newer bridge. Glic holds the host it adopted and its subscriptions to two
 * observables, and never adopts another, so those stay and only what is behind them is swapped.
 * Each field is checked on its own by a guard and used as it is, never parsed: a parsed copy would
 * lose those identities, and a setting whose shape changed must not cost the adopted host.
 */
export const hostHandoverFields = {
  // The host an earlier bridge built: told apart by the calls Glic makes on it for Live
  adopted: z.looseObject({
    getContextFromTab: z.function({
      input: [z.string(), contextOptionsSchema],
      output: z.promise(tabContextSchema)
    }),
    captureScreenshot: z.function({
      input: [],
      output: z.promise(screenshotSchema.nullable())
    }),
    closePanel: z.function({
      input: [],
      output: z.promise(z.void())
    })
  }),
  focusedTab: settableObservableSchema(focusedTabStateSchema),
  captions: settableObservableSchema(z.boolean()),
  nudges: z.number().int(),
  windowTitle: z.string()
};
const hostHandoverSchema = z.object(hostHandoverFields);
type HostHandover = z.infer<typeof hostHandoverSchema>;

interface GlicHost {
  /** The object Glic's web client is initialized with. */
  host: object;
  /** Announces the screen as a new tab when the last nudge is old enough, so Glic pulls a frame. */
  refreshScreen(now: number): void;
  /** Announces the screen at once, unless a pull is in flight: the user just started speaking. */
  refreshScreenNow(now: number): void;
  handOver(): HostHandover;
}

declare global {
  interface Window {
    /** The host Glic was given: it keeps it for the page's life and never takes another. */
    geminiLiveGlicHost?: HostHandover["adopted"];
  }
}

function resolved<T>(value: T) {
  return () => Promise.resolve(value);
}

function toScreenshot(picture: Picture) {
  const bytes = Uint8Array.from(atob(picture.data), char => char.charCodeAt(0));
  return {
    data: bytes.buffer,
    mimeType: picture.mimeType,
    widthPixels: picture.width,
    heightPixels: picture.height
  };
}

export function createGlicHost({ session, handover }: { session: HostSession; handover: Partial<HostHandover> }) {
  // The text of the browser tab the newest frame shows, read with that frame; null when it showed
  // no such tab, or the text did not come in time
  let latestPage: ShownPage | null = null;

  async function captureFrame() {
    if (!session.isActive()) {
      // Said, never silent: Gemini then answers that it cannot see the screen
      session.onLateFrame("no frame: Glic asked while this bridge has no Live session");
      return null;
    }

    const started = Date.now();
    const picture = await session.capture();
    const elapsed = Date.now() - started;
    const isLate = !picture || elapsed > SLOW_FRAME_MS;
    if (isLate) {
      session.onLateFrame(picture ? `frame took ${elapsed} ms` : `no frame after ${elapsed} ms`);
    }

    if (!picture) {
      return null;
    }

    noteWindow(picture.title ?? DESKTOP_TITLE);
    latestPage = picture.page
      ? {
          page: picture.page,
          takenAt: Date.now()
        }
      : null;
    return toScreenshot(picture);
  }

  // The page and text Glic took last, so the log names each version of a page once
  let servedPage = "";

  // The newest frame's page text as Glic takes it, unless it is too old to be of the screen Gemini sees
  function pageData() {
    const shown = latestPage;
    const isStale = shown === null || Date.now() - shown.takenAt > PAGE_TEXT_MAX_AGE_MS;
    if (isStale) {
      return undefined;
    }

    const { page } = shown;
    const pageKey = `${page.url}\n${page.text}`;
    if (pageKey !== servedPage) {
      servedPage = pageKey;
      session.onPageText(`page text: ${page.text.length} chars of "${page.title}"`);
    }

    return { annotatedPageContent: byteStream(annotatedPageContent(page)) };
  }

  // Which window the screen shows, the focused tab's title. Every frame Live gets was filed under
  // one "Desktop" tab, so after A, B and C it could not tell which picture was current and answered
  // A for C. Now each window is a tab of its own, named after it: a frame of a new window is
  // announced as a new tab at once (once Glic has the frame it is holding, since a tab change drops
  // the pull in flight), and Glic pulls a frame of it under that name. Robust to any app and
  // language, as the title comes from Windows, not from reading the picture
  let windowTitle = handover?.windowTitle ?? DESKTOP_TITLE;

  function noteWindow(title: string) {
    const isSameWindow = title === windowTitle;
    if (isSameWindow) {
      return;
    }

    windowTitle = title;
    setTimeout(() => nudgeScreen(Date.now()), 0);
  }

  // Captions on: Glic's caption overlay is the only page-visible source of the spoken text.
  const captionSetting = handover?.captions ?? settableObservable(true);

  /** How many times the shared screen was announced as a new tab; part of its tab id. */
  let nudges = handover?.nudges ?? 0;
  let lastNudge = 0;
  /** When Glic's pull for the viewport's current frame began; null when none is in flight. */
  let viewportStarted: number | null = null;

  function focusedTab() {
    return {
      tabId: `${TAB_ID}-${nudges}`,
      url: "https://localhost/desktop",
      title: windowTitle,
      faviconUrl: "",
      documentMimeType: "text/html",
      isMediaActive: false
    };
  }
  function focusedTabState() {
    return {
      hasFocus: {
        tabData: focusedTab()
      }
    };
  }
  const focusedTabSetting = handover?.focusedTab ?? settableObservable(focusedTabState());

  // Glic cancels the screenshot in flight when the tab changes, so a nudge during a slow grab would
  // throw that frame away, and the next one too: Gemini would keep an old picture for as long as
  // grabs stay slow (while the user talks over Gemini, say). Past Glic's own wait the grab is lost
  // anyway, so the nudge goes ahead
  function isGrabInFlight(now: number) {
    return viewportStarted !== null && now - viewportStarted < GLIC_FRAME_WAIT_MS;
  }

  /** Announces the screen under a new tab id, so Glic pulls a fresh frame of it. */
  function nudgeScreen(now: number) {
    lastNudge = now;
    nudges++;
    focusedTabSetting.set(focusedTabState());
  }

  /**
   * The shared screen's context: the tab, and when Glic asks for its page content, the text of the
   * browser tab the newest frame shows, read by the extension together with that frame. Never a
   * text copy of any other window: a UI Automation or OCR read lagged the picture by seconds, and
   * Gemini answered from that older text over the picture it had.
   */
  function tabContext(options: ContextOptions) {
    const context: TabContext = { tabData: focusedTab() };
    const page = options?.annotatedPageContent === true ? pageData() : undefined;
    if (page) {
      context.annotatedPageData = page;
    }

    return context;
  }

  const host = {
    getChromeVersion: resolved({
      major: 130,
      minor: 0,
      build: 0,
      patch: 0
    }),
    getPlatform: () => Platform.LINUX,
    getFormFactor: () => FormFactor.DESKTOP,
    getHostCapabilities: () =>
      new Set([HostCapability.MULTI_INSTANCE, HostCapability.PDF_ZERO_STATE, HostCapability.INVOKE]),
    getUserProfileInfo: resolved({
      displayName: "You",
      email: "",
      givenName: "You",
      localProfileName: "You",
      isManaged: false,
      avatarIcon: resolved(undefined)
    }),
    getPanelState: () => observable(PANEL_STATE),
    panelActive: () => observable(true),
    getFocusedTabStateV2: () => focusedTabSetting,
    // The tools we declare to Live, and the callback Live makes when the model picks one. Glic's
    // GlicToolsService reads getChromeTools once at setup and calls executeTool(name, argsJson) back
    getChromeTools: () => Promise.resolve(HOME_TOOLS),
    executeTool(name: string, args: string) {
      const call = parseToolCall({
        name,
        args
      });
      if (!call) {
        return Promise.resolve(toolError(`unknown tool ${name}`));
      }

      return session.callTool(call);
    },
    getContextFromFocusedTab: (options: unknown) => Promise.resolve(tabContext(contextOptionsSchema.parse(options))),
    captureScreenshot: () => captureFrame(),
    // Live's viewport: Glic pulls a screenshot through here for each new focused tab id. The tab is
    // the one asked about; its page content, when asked too, is that of the frame this pull takes
    async getContextFromTab(_tabId: string, options: unknown) {
      const asked = contextOptionsSchema.parse(options);
      const tabData = focusedTab();
      const isScreenshotWanted = asked?.viewportScreenshot === true;
      if (!isScreenshotWanted) {
        return tabContext(asked);
      }

      viewportStarted = Date.now();
      const shot = await captureFrame().finally(() => {
        viewportStarted = null;
      });
      const context: TabContext = {
        ...tabContext(asked),
        tabData
      };
      if (shot) {
        context.viewportScreenshot = shot;
        context.screenshotInfo = {
          widthPixels: shot.widthPixels,
          heightPixels: shot.heightPixels
        };
      }

      return context;
    },
    getTabContextPermissionStateV2: () => observable(true),
    getMicrophonePermissionState: () => observable(true),
    getLocationPermissionState: () => observable(true),
    getTabContextPermissionState: () => observable(true),
    getClosedCaptioningSetting: () => captionSetting,
    getDefaultTabContextPermissionState: () => observable(true),
    canAttachPanel: () => observable(false),
    isBrowserOpen: () => observable(true),
    isManuallyResizing: () => observable(false),
    getOsMicrophonePermissionStatus: resolved(true),
    getOsHotkeyState: () => observable({ hotkey: "" }),
    resizeWindow: resolved(undefined),
    setTabContextPermissionState: resolved(undefined),
    setMicrophonePermissionState: resolved(undefined),
    setLocationPermissionState: resolved(undefined),
    setClosedCaptioningSetting: resolved(undefined), // keep captions on: they are our text tap
    attachPanel: resolved(undefined),
    detachPanel: resolved(undefined),
    closePanel() {
      session.onClosePanel();
      return Promise.resolve();
    }
  };

  // The host Glic already adopted takes this bridge's methods; Glic calls them through it. Kept on the
  // page too, so a bridge that lost the handover still reaches the one Glic holds
  const adopted = handover.adopted ?? window.geminiLiveGlicHost ?? host;
  if (adopted !== host) {
    Object.assign(adopted, host);
  }

  window.geminiLiveGlicHost = adopted;

  return {
    host: adopted,
    refreshScreen(now) {
      const isDue = now - lastNudge >= SCREEN_NUDGE_MS && !isGrabInFlight(now);
      if (isDue) {
        nudgeScreen(now);
      }
    },
    refreshScreenNow(now) {
      if (!isGrabInFlight(now)) {
        nudgeScreen(now);
      }
    },
    handOver: () => ({
      adopted,
      focusedTab: focusedTabSetting,
      captions: captionSetting,
      nudges,
      windowTitle
    })
  } satisfies GlicHost;
}
