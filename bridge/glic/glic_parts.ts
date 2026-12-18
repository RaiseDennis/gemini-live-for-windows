// The parts the glic bridge keeps across a hot swap, by name: each module claims its own with
// `part`, and the next version of the bridge adopts each one that still passes its guard.

/** Each part's name, unique within the glic page script. */
export const GlicPart = {
  TONES: "tones",
  VOICE: "voice",
  MIC: "mic",
  HOST_ADOPTED: "host.adopted",
  HOST_FOCUSED_TAB: "host.focusedTab",
  HOST_CAPTIONS: "host.captions",
  HOST_SCREEN: "host.screen",
  BOOT: "boot",
  WIRE: "wire",
  DOWNLINKS: "wire.downlinks",
  TRANSCRIPT: "transcript",
  LIVE: "live",
  PAGE: "page"
} as const;
