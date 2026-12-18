// The shapes the Glic host trades with Glic's web client, and the host's parts kept across a hot
// swap (glic_host.ts).
import { z } from "@gemini-live/protocol/zod";

import { settableObservableSchema } from "./observable";

/** What Glic asks of a tab's context; the screenshot and the page content are served, the rest is passed by. */
export const contextOptionsSchema = z
  .looseObject({
    viewportScreenshot: z.boolean().optional(),
    annotatedPageContent: z.boolean().optional()
  })
  .optional();
export type ContextOptions = z.infer<typeof contextOptionsSchema>;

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
export type TabContext = z.infer<typeof tabContextSchema>;

/**
 * The host's parts, kept across a hot swap. Glic holds the host it adopted and its subscriptions to
 * two observables, and never adopts another, so those stay and only what is behind them is swapped.
 * Each is a part of its own, checked by its guard and used as it is: a parsed copy would lose those
 * identities, and a setting whose shape changed must not cost the adopted host.
 */
export const hostParts = {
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
  screen: z.object({
    // How many times the shared screen was announced as a new tab; part of its tab id
    nudges: z.number().int(),
    // The window the screen shows, named in the focused tab's title
    windowTitle: z.string()
  })
};
export type AdoptedHost = z.infer<typeof hostParts.adopted>;
