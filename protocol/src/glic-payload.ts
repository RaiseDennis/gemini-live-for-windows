// The pictures and screen text the app sends the glic page: the app builds them, the page's bridge
// checks them with the same schemas. As-const rather than an enum, so the app can import it.
import { z } from "./zod.ts";

// The text a browser tab shows, as the browser extension reads it from the page itself
export const pageTextSchema = z.object({
  url: z.string(),
  title: z.string(),
  text: z.string()
});
export type PageText = z.infer<typeof pageTextSchema>;

// A picture for Gemini; data is base64
export const pictureSchema = z.object({
  data: z.string(),
  mimeType: z.string(),
  width: z.number().int(),
  height: z.number().int(),
  // The title of the window in front when it was taken; Glic labels the frame's tab with it
  title: z.string().optional(),
  // The text of the browser tab in that window, read together with this picture; none when the
  // window is no browser tab the extension reads, or the text did not come in time
  page: pageTextSchema.optional()
});
export type Picture = z.infer<typeof pictureSchema>;

/** The kinds of block in the screen's text */
export const BlockKind = {
  HEADING: "heading",
  PARAGRAPH: "paragraph"
} as const;
export type BlockKind = (typeof BlockKind)[keyof typeof BlockKind];

const blockSchema = z.object({
  kind: z.enum(BlockKind),
  text: z.string()
});
export type Block = z.infer<typeof blockSchema>;

// The text of the window on screen
export const screenViewSchema = z.object({
  title: z.string(),
  app: z.string(),
  blocks: z.array(blockSchema),
  version: z.string()
});
export type ScreenView = z.infer<typeof screenViewSchema>;
