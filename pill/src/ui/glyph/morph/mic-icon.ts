import { clipToRegion } from "./outline/clip-outlines.ts";
import type { HalfPlane } from "./outline/clip-outlines.ts";
import { ICON_GRID, signedArea } from "./outline/geometry.ts";
import type { Outline, Point } from "./outline/geometry.ts";
import { parseOutlines } from "./outline/parse-outlines.ts";
import { pathDataOf } from "./outline/path-data.ts";

// The Gemini app's `mic` turning into `mic_off` the way Material's own animated mic does: the
// slash draws in from the top left, and right behind its tip the mic is cut away where `mic_off` has
// its gaps. Each frame is computed, not stored: the mic is clipped against the moving cut, and the
// slash is a round-ended bar as long as the progress.

// The Gemini app's Live mic button: Material Symbols Rounded `mic` and `mic_off` at weight 260, as
// Android vector drawables draw them (y down from 0, so each is lifted onto the spec's grid below)
const MIC =
  "M461.56,804.86q-7.14-7.14-7.14-17.82v-91.9q-86.4-8.37-151.21-66.06T220.47,485.06q-2.38-10.51 3.22-18.89t16.17-10.67t18.71,3.27t10.44,16.17q15.69,75.18 74.67,123.38t135.7,48.21q77.17,0 136.54-48.21t75.06-123.38q2.29-10.6 10.44-16.17t18.71-3.27t16.17,10.67t3.22,18.89q-17.92,86.86-83.04,144.28T504.35,695.14v91.9q0,10.68-7.14,17.82T479.38,812t-17.82-7.14Zm17.82-242.51q-54.53,0-92.48-37.92t-37.96-92.52V278.44q0-54.69 37.96-92.56T479.38,148q54.6,0 92.56,37.87t37.96,92.56V431.91q0,54.6-37.96,92.52t-92.56,37.92Zm0-49.92q33.41,0 57-23.82t23.59-56.69V278.44q0-33.41-23.59-56.96t-57-23.55q-32.87,0-56.69,23.55t-23.82,56.96V431.91q0,32.87 23.82,56.69t56.69,23.82Z";
const MIC_OFF =
  "M809.45,844.63L115.37,150.55q-8.83-8.83-7.87-18.55t7.87-16.63T132,107.5t18.55,7.87L844.63,809.45q8.83,8.83 7.87,18.55t-7.87,16.63T828,852.5t-18.55-7.87ZM567.65,424.74q-7.14-7.14-7.14-17.82V278.97q0-33.33-23.86-57.19t-57.19-23.86q-22.79,0-43.14,11.97T407.1,241.56q-4.53,9.31-14.05,13.03t-18.74-0.89t-12.9-14.33t0.93-18.93q16.23-33.54 48.56-52.99T479.46,148q54.6,0 92.79,38.19t38.19,92.79V406.92q0,10.68-7.14,17.82t-17.82,7.14t-17.82-7.14ZM461.56,804.86q-7.14-7.14-7.14-17.82V671.49h49.92V787.04q0,10.68-7.14,17.82T479.38,812t-17.82-7.14Zm17.82-108.41q-94.77,0-167.38-59.31T220.47,485.06q-2.38-10.51 3.22-18.89t16.17-10.67t18.71,3.27t10.44,16.17q15.69,75.18 74.67,123.38t135.7,48.21q36.24,0 69.6-11.54t60.6-31.78l30.41,39.24q-33.77,25.69-74.69,39.85t-85.91,14.15ZM672.38,544.64q-3.65-9.83 0.97-19.05q5.71-11.32 10.13-24.14t7.51-26.51q2.29-10.6 10.44-16.17t18.71-3.27t16.17,10.67t3.22,18.89q-3.54,16.26-8.66,32.11t-12.2,30.39q-4.62,9.31-14.37,12.68t-19.01-1.2t-12.91-14.4Z";

// `mic_off`'s slash: a bar of round ends between these centres, as wide as twice the radius
const SLASH_START: Point = [132, -828];
const SLASH_END: Point = [828, -132];
const SLASH_RADIUS = 24.9;
const SLASH_LENGTH = Math.hypot(SLASH_END[0] - SLASH_START[0], SLASH_END[1] - SLASH_START[1]);
// How far from the slash's middle line, on its upper right side, `mic_off` ends what it keeps: the
// capsule only beyond its arch, the cup from the slash's edge to where its cut-off end starts
const CAPSULE_KEPT_FROM = 104;
const STAND_GAP_TO = 94;
// The slash's round start grows over the first part of the way, so nothing shows at rest
const DOT_GROWTH = 8;
const CAP_STEPS = 10;

// The drawable's outlines on the spec's grid, whose y runs from -960 up to 0
function outlinesOf(data: string) {
  return parseOutlines(data).map(outline => outline.map(([x, y]) => [x, y - ICON_GRID] satisfies Point));
}

const micOff = outlinesOf(MIC_OFF);
const [stand = [], capsule = [], hole = []] = outlinesOf(MIC);
const body = [capsule, hole];
const IS_CLOCKWISE = signedArea(capsule) > 0;

const ALONG: Point = [Math.SQRT1_2, Math.SQRT1_2];
const ACROSS: Point = [Math.SQRT1_2, -Math.SQRT1_2];

// Points whose distance across the slash's middle line (towards its upper right) is at least `distance`,
// or at most it when `isBelow`
function across({ distance, isBelow }: { distance: number; isBelow: boolean }) {
  const sign = isBelow ? -1 : 1;
  const offset = -(ACROSS[0] * SLASH_START[0] + ACROSS[1] * SLASH_START[1]) - distance;
  return {
    weightX: sign * ACROSS[0],
    weightY: sign * ACROSS[1],
    offset: sign * offset
  } satisfies HalfPlane;
}

// Points at least `distance` along the slash from its start
function along(distance: number) {
  return {
    weightX: ALONG[0],
    weightY: ALONG[1],
    offset: -(ALONG[0] * SLASH_START[0] + ALONG[1] * SLASH_START[1]) - distance
  } satisfies HalfPlane;
}

// What is left of `outlines` once the band across the slash between `from` and `to` is cut away up to
// `reach` along it: the parts on either side of the band, and the band's part the cut has not reached
function cutBand({
  outlines,
  from,
  to,
  reach
}: {
  outlines: readonly Outline[];
  from: number;
  to: number;
  reach: number;
}) {
  return [
    ...clipToRegion({
      outlines,
      region: [
        across({
          distance: from,
          isBelow: true
        })
      ]
    }),
    ...clipToRegion({
      outlines,
      region: [
        across({
          distance: to,
          isBelow: false
        })
      ]
    }),
    ...clipToRegion({
      outlines,
      region: [
        across({
          distance: from,
          isBelow: false
        }),
        across({
          distance: to,
          isBelow: true
        }),
        along(reach)
      ]
    })
  ];
}

function slashUpTo(reach: number) {
  const radius = SLASH_RADIUS * Math.min(1, (reach / SLASH_LENGTH) * DOT_GROWTH);
  const tip: Point = [SLASH_START[0] + ALONG[0] * reach, SLASH_START[1] + ALONG[1] * reach];
  const angle = Math.atan2(ALONG[1], ALONG[0]);
  function cap({ centre, from }: { centre: Point; from: number }) {
    return Array.from({ length: CAP_STEPS + 1 }, (_, step) => {
      const turn = from + (Math.PI * step) / CAP_STEPS;
      const point: Point = [centre[0] + radius * Math.cos(turn), centre[1] + radius * Math.sin(turn)];
      return point;
    });
  }

  // Round the tip's end, then back round the start's
  const outline: Outline = [
    ...cap({
      centre: tip,
      from: angle - Math.PI / 2
    }),
    ...cap({
      centre: SLASH_START,
      from: angle + Math.PI / 2
    })
  ];
  const isSameWay = signedArea(outline) > 0 === IS_CLOCKWISE;
  return isSameWay ? outline : outline.reverse();
}

/**
 * `mic` (progress 0) through to `mic_off` (1), as path data in pixels.
 *
 * @param options - How far the slash has drawn in, and the icon's size in pixels.
 * @returns Path data, filled by the nonzero rule.
 */
export function micPathData({ progress, size }: { progress: number; size: number }) {
  const isMuted = progress >= 1;
  if (isMuted) {
    return pathDataOf({
      outlines: micOff,
      size
    });
  }

  const isAtRest = progress <= 0;
  if (isAtRest) {
    return pathDataOf({
      outlines: [...body, stand],
      size
    });
  }

  // The cut runs a round end's length ahead of the slash's middle line end, as far as the bar reaches
  const reach = SLASH_LENGTH * progress;
  const cutReach = reach + SLASH_RADIUS;
  return pathDataOf({
    outlines: [
      ...cutBand({
        outlines: body,
        from: -ICON_GRID,
        to: CAPSULE_KEPT_FROM,
        reach: cutReach
      }),
      ...cutBand({
        outlines: [stand],
        from: SLASH_RADIUS,
        to: STAND_GAP_TO,
        reach: cutReach
      }),
      slashUpTo(reach)
    ],
    size
  });
}
