// The glow's looks, as the Google app for Android defines them (its `BorealisLook` presets): one per
// stage of a Live session, each in a light and a dark variant. Lengths are in DIPs (Android's dp).
// Each preset is written as its parent plus the fields the app changes, as the app builds them.
// Each channel 0 to 1
export interface Rgb {
  readonly red: number;
  readonly green: number;
  readonly blue: number;
}

const NUMBER_FIELDS = [
  "noiseDensity",
  "speed",
  "listeningMix",
  "processingWave",
  "audioGain",
  "audioFloor",
  "heightScale",
  "baseHeight",
  "maxHeight",
  "backgroundBlurScale",
  "backgroundNoiseScale",
  "sideSoftness",
  "waveAmplitude",
  "noiseFalloffStart",
  "noiseFalloffSoftness",
  "edgeHeight",
  "edgeLift",
  "edgeWidth",
  "lightAdditive",
  "lightAngle",
  "rimWidth",
  "rimSoftness",
  "bevelDepth",
  "shadowAmount"
] as const;
type NumberField = (typeof NUMBER_FIELDS)[number];

export interface BorealisLook extends Record<NumberField, number> {
  shadowColor: Rgb;
  // Three, from the left end to the right
  baseColors: readonly Rgb[];
  // Five, scrolled along the edge
  edgeColors: readonly Rgb[];
}

// The stage of the session the glow shows, as the app's `BorealisRenderInputs` modes
export const BorealisStage = {
  STARTING: "starting",
  LISTENING: "listening",
  RESPONDING: "responding",
  THINKING: "thinking"
} as const;
export type BorealisStage = (typeof BorealisStage)[keyof typeof BorealisStage];

const CHANNEL_MAX = 255;
const RED_SHIFT = 16;
const GREEN_SHIFT = 8;
const CHANNEL_MASK = 0xff;

function rgb(hex: number) {
  return {
    red: (hex >>> RED_SHIFT) / CHANNEL_MAX,
    green: ((hex >>> GREEN_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX,
    blue: (hex & CHANNEL_MASK) / CHANNEL_MAX
  };
}

const LIGHT_STARTING: BorealisLook = {
  noiseDensity: 1,
  speed: 1,
  listeningMix: 0,
  processingWave: 1,
  audioGain: 1.7,
  audioFloor: 0.2,
  heightScale: 0.6,
  baseHeight: 15,
  maxHeight: 21,
  backgroundBlurScale: 2,
  backgroundNoiseScale: 0.3,
  sideSoftness: 0.1,
  waveAmplitude: 30,
  noiseFalloffStart: 1.2,
  noiseFalloffSoftness: 0.5,
  edgeHeight: 3,
  edgeLift: 9.5,
  edgeWidth: 1.275,
  lightAdditive: 0,
  lightAngle: -166,
  rimWidth: 0.5,
  rimSoftness: 0.7,
  bevelDepth: 0.9,
  shadowAmount: 0.5,
  shadowColor: rgb(0x2b00ff),
  baseColors: [rgb(0x3186ff), rgb(0x346bf1), rgb(0x4fa0ff)],
  edgeColors: [rgb(0x3186ff), rgb(0x346bf1), rgb(0x346bf1), rgb(0x346bf1), rgb(0x346bf1)]
};

const LIGHT_LISTENING: BorealisLook = {
  ...LIGHT_STARTING,
  noiseDensity: 1.4,
  listeningMix: 1,
  processingWave: 0.38,
  audioGain: 1.5,
  audioFloor: 0,
  heightScale: 0.9,
  baseHeight: 14,
  maxHeight: 30,
  backgroundBlurScale: 12.4,
  sideSoftness: 1,
  noiseFalloffStart: 0.3,
  noiseFalloffSoftness: 0.45,
  edgeHeight: 8.7,
  edgeLift: -20,
  edgeWidth: 1.735
};

const LIGHT_RESPONDING: BorealisLook = {
  ...LIGHT_LISTENING,
  listeningMix: 0
};

const LIGHT_THINKING: BorealisLook = {
  ...LIGHT_STARTING,
  noiseDensity: 0.5,
  speed: 1.4,
  backgroundNoiseScale: 0,
  waveAmplitude: 60,
  edgeColors: [rgb(0xfc413d), rgb(0xffcc00), rgb(0x00a557), rgb(0x0e86ff), rgb(0x9d82ff)]
};

const DARK_STARTING: BorealisLook = {
  ...LIGHT_STARTING,
  lightAdditive: 1,
  lightAngle: 0,
  rimWidth: 24,
  rimSoftness: 10,
  bevelDepth: 0,
  shadowColor: rgb(0xffffff),
  baseColors: [rgb(0x00429e), rgb(0x2462ff), rgb(0x00429e)],
  edgeColors: [rgb(0x4db2ff), rgb(0x4db2ff), rgb(0x4db2ff), rgb(0x4db2ff), rgb(0x4db2ff)]
};

const DARK_RESPONDING: BorealisLook = {
  ...DARK_STARTING,
  noiseDensity: 1.4,
  speed: 1.4,
  baseHeight: 14,
  maxHeight: 30,
  noiseFalloffStart: 0.3,
  noiseFalloffSoftness: 0.45,
  edgeWidth: 1.735,
  edgeColors: [rgb(0x3186ff), rgb(0x80b0ff), rgb(0x3186ff), rgb(0x80b0ff), rgb(0x3186ff)]
};

const DARK_LISTENING: BorealisLook = {
  ...DARK_RESPONDING,
  listeningMix: 1,
  heightScale: 0.9,
  shadowAmount: 0.28
};

const DARK_THINKING: BorealisLook = {
  ...DARK_STARTING,
  noiseDensity: 0.5,
  speed: 1.4,
  backgroundNoiseScale: 0,
  waveAmplitude: 60,
  edgeColors: [rgb(0x3186ff), rgb(0x0ebc5f), rgb(0xfec700), rgb(0xfc413d), rgb(0xf96bd6)]
};

const LOOKS = {
  light: {
    [BorealisStage.STARTING]: LIGHT_STARTING,
    [BorealisStage.LISTENING]: LIGHT_LISTENING,
    [BorealisStage.RESPONDING]: LIGHT_RESPONDING,
    [BorealisStage.THINKING]: LIGHT_THINKING
  },
  dark: {
    [BorealisStage.STARTING]: DARK_STARTING,
    [BorealisStage.LISTENING]: DARK_LISTENING,
    [BorealisStage.RESPONDING]: DARK_RESPONDING,
    [BorealisStage.THINKING]: DARK_THINKING
  }
} as const;

// The surface the glow lights, behind everything else: Material 3's surface-bright of each theme
export const SURFACE_COLORS = {
  light: rgb(0xffffff),
  dark: rgb(0x1e1f20)
} as const;

export function borealisLook({ stage, isDark }: { stage: BorealisStage; isDark: boolean }) {
  return LOOKS[isDark ? "dark" : "light"][stage];
}

function mixNumber({ from, to, amount }: { from: number; to: number; amount: number }) {
  return from + (to - from) * amount;
}

function mixRgb({ from, to, amount }: { from: Rgb; to: Rgb; amount: number }) {
  return {
    red: mixNumber({
      from: from.red,
      to: to.red,
      amount
    }),
    green: mixNumber({
      from: from.green,
      to: to.green,
      amount
    }),
    blue: mixNumber({
      from: from.blue,
      to: to.blue,
      amount
    })
  };
}

function mixRgbList({ from, to, amount }: { from: readonly Rgb[]; to: readonly Rgb[]; amount: number }) {
  return to.map((end, index) =>
    mixRgb({
      from: from[index] ?? end,
      to: end,
      amount
    })
  );
}

// Partway from one look to another, every field alike, as the app blends a change of stage
export function mixLooks({ from, to, amount }: { from: BorealisLook; to: BorealisLook; amount: number }) {
  const mixed: BorealisLook = {
    ...to,
    shadowColor: mixRgb({
      from: from.shadowColor,
      to: to.shadowColor,
      amount
    }),
    baseColors: mixRgbList({
      from: from.baseColors,
      to: to.baseColors,
      amount
    }),
    edgeColors: mixRgbList({
      from: from.edgeColors,
      to: to.edgeColors,
      amount
    })
  };
  for (const field of NUMBER_FIELDS) {
    mixed[field] = mixNumber({
      from: from[field],
      to: to[field],
      amount
    });
  }

  return mixed;
}
