// Packs a frame of the glow into the shader's constant buffer, in the order the Google app for Android
// fills its uniforms: uParams[6], uBaseColors[3], uEdgeColors[5], uShadowColor, uSurfaceColor, then
// uFrame, this port's own (the pill's fade).
import type { Rgb } from "@/ui/glow/borealis-look.ts";
import type { BorealisMotion } from "@/ui/glow/borealis-motion.ts";
import { ORB_SIZE } from "@/ui/fold/pill-size.ts";

const FLOAT4_COUNT = 17;
const FLOATS_PER_FLOAT4 = 4;
// The halo line sits 15 DIPs up and climbs 6 more with the voice
const HALO_BASE = 15;
const HALO_PER_LEVEL = 6;
// The squircle's corners: where they start to curve, in DIPs. The shader keeps them within a half of the
// plate, so the folded orb is a squircle all round
const CORNER_RADIUS = 96;
// The looks are the Android app's, for a bar 76 DIPs tall; the open panel stands several times that, so its
// gel is drawn this much larger, and comes down to its own size as the panel folds to the orb
const OPEN_GEL_SCALE = 2.4;
const SPARE = 1;
const UNUSED = 0;

export function createBorealisUniforms() {
  return new Float32Array(FLOAT4_COUNT * FLOATS_PER_FLOAT4);
}

export interface BorealisFrame {
  motion: BorealisMotion;
  // The panel's size in pixels, and pixels per DIP
  width: number;
  height: number;
  scale: number;
  surface: Rgb;
  // The pill's own fade, 0 to 1
  alpha: number;
  // How far the panel has folded into the orb, 0 to 1
  foldAmount: number;
}

// A float4 of a color and one more value the app rides in its fourth lane
function colorRow({ color, value }: { color: Rgb | undefined; value: number }) {
  return [color?.red ?? 0, color?.green ?? 0, color?.blue ?? 0, value];
}

function colorRows({ motion, surface }: Pick<BorealisFrame, "motion" | "surface">) {
  const { look, progress } = motion;
  const [base0, base1, base2] = look.baseColors;
  const [edge0, edge1, edge2, edge3, edge4] = look.edgeColors;
  return [
    {
      color: base0,
      value: look.lightAdditive
    },
    {
      color: base1,
      value: look.lightAngle
    },
    {
      color: base2,
      value: look.rimWidth
    },
    {
      color: edge0,
      value: look.rimSoftness
    },
    {
      color: edge1,
      value: look.bevelDepth
    },
    {
      color: edge2,
      value: SPARE
    },
    {
      color: edge3,
      value: SPARE
    },
    {
      color: edge4,
      value: SPARE
    },
    {
      color: look.shadowColor,
      value: look.shadowAmount
    },
    {
      color: surface,
      value: progress
    }
  ].flatMap(colorRow);
}

export function packBorealisUniforms({ uniforms, frame }: { uniforms: Float32Array; frame: BorealisFrame }) {
  const { motion, width, height, scale, alpha, foldAmount } = frame;
  const { look } = motion;
  uniforms.set([
    width,
    height,
    scale,
    CORNER_RADIUS,
    motion.time,
    motion.progress,
    motion.level,
    look.noiseDensity,
    look.processingWave,
    motion.height,
    motion.height - look.baseHeight,
    motion.level * HALO_PER_LEVEL + HALO_BASE,
    look.listeningMix,
    look.heightScale,
    UNUSED,
    look.backgroundBlurScale,
    look.backgroundNoiseScale,
    look.sideSoftness,
    look.waveAmplitude,
    look.noiseFalloffStart,
    look.noiseFalloffSoftness,
    look.edgeHeight,
    look.edgeLift,
    look.edgeWidth,
    ...colorRows(frame),
    alpha,
    (width / scale - ORB_SIZE) * foldAmount,
    (height / scale - ORB_SIZE) * foldAmount,
    OPEN_GEL_SCALE + (1 - OPEN_GEL_SCALE) * foldAmount
  ]);
}
