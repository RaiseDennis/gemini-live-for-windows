// The page scripts ("bridges") the app runs in its hidden Google pages, by the name both sides know
// them by: the bridge declares itself under it (definePageScript), the app attaches it under it
// (attachPageScript), and winui.config.ts declares its built file under it for a dev run to watch.

/** Each page script's name. */
export const PageScriptName = {
  GLIC: "glic",
  HOME: "home"
} as const;
export type PageScriptName = (typeof PageScriptName)[keyof typeof PageScriptName];
