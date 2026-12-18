// No imports: winui.config.ts reads this while the build is configured

/** Each worker thread's entry, by the name winui.config.ts gives it in `build.entries`. */
export const WorkerEntry = {
  AUDIO: "audio-worker",
  UIA: "uia-worker",
  SCREEN_CAPTURE: "screen-capture-worker",
  CAMERA: "camera-worker"
} as const;
export type WorkerEntry = (typeof WorkerEntry)[keyof typeof WorkerEntry];
