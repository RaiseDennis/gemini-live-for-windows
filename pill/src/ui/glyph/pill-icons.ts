// The pill's thin outline icons, drawn as filled shapes on a 24 unit grid and scaled to `size` pixels:
// the Gemini Live look is a light 1.6 unit line, which the filled, weight 400 icon font cannot give.
// Holes are drawn against the outline's winding, so a non-zero fill leaves them open.
const GRID = 24;
const CENTER = GRID / 2;
const LINE = 1.6;
const FULL_TURN_DEGREES = 360;
const DEGREES_PER_RADIAN = 180 / Math.PI;

const GEAR_TEETH = 8;
const GEAR_TIP_RADIUS = 10;
const GEAR_BASE_RADIUS = 8;
const GEAR_TIP_HALF_ANGLE = 7;
const GEAR_BASE_HALF_ANGLE = 12;
const GEAR_HUB_RADIUS = 3.4;
const HUB_POINTS = 20;

function point({ radius, degrees }: { radius: number; degrees: number }) {
  const radians = degrees / DEGREES_PER_RADIAN;
  return `${CENTER + radius * Math.cos(radians)} ${CENTER + radius * Math.sin(radians)}`;
}

// The gear's silhouette, clockwise: each tooth a trapezoid, a valley point between teeth
function gearOutline({ inset, isReversed }: { inset: number; isReversed: boolean }) {
  const step = FULL_TURN_DEGREES / GEAR_TEETH;
  const points: string[] = [];
  for (let iTooth = 0; iTooth < GEAR_TEETH; iTooth += 1) {
    const middle = iTooth * step;
    const base = GEAR_BASE_RADIUS - inset;
    const tip = GEAR_TIP_RADIUS - inset;
    points.push(
      point({
        radius: base,
        degrees: middle - GEAR_BASE_HALF_ANGLE
      }),
      point({
        radius: tip,
        degrees: middle - GEAR_TIP_HALF_ANGLE
      }),
      point({
        radius: tip,
        degrees: middle + GEAR_TIP_HALF_ANGLE
      }),
      point({
        radius: base,
        degrees: middle + GEAR_BASE_HALF_ANGLE
      }),
      point({
        radius: base,
        degrees: middle + step / 2
      })
    );
  }

  const ordered = isReversed ? points.toReversed() : points;
  return `M${ordered.join("L")}Z`;
}

function circle({ radius, isReversed }: { radius: number; isReversed: boolean }) {
  const points = Array.from({ length: HUB_POINTS }, (_, iPoint) =>
    point({
      radius,
      degrees: (iPoint * FULL_TURN_DEGREES) / HUB_POINTS
    })
  );
  const ordered = isReversed ? points.toReversed() : points;
  return `M${ordered.join("L")}Z`;
}

// Settings: a toothed ring around a small ring
const GEAR = [
  gearOutline({
    inset: 0,
    isReversed: false
  }),
  gearOutline({
    inset: LINE,
    isReversed: true
  }),
  circle({
    radius: GEAR_HUB_RADIUS,
    isReversed: false
  }),
  circle({
    radius: GEAR_HUB_RADIUS - LINE,
    isReversed: true
  })
].join(" ");

// Sharing the screen: a monitor on its stand
const MONITOR =
  "M6 4H18Q21 4 21 7V13Q21 16 18 16H6Q3 16 3 13V7Q3 4 6 4Z " +
  "M6 5.6Q4.6 5.6 4.6 7V13Q4.6 14.4 6 14.4H18Q19.4 14.4 19.4 13V7Q19.4 5.6 18 5.6Z " +
  "M11.2 16H12.8V19H11.2Z M8 19H16V20.6H8Z";

const CLOSE = "M4.9 6L6 4.9L19.1 18L18 19.1Z M18 4.9L19.1 6L6 19.1L4.9 18Z";

const MICROPHONE =
  "M9 6Q9 3 12 3Q15 3 15 6V10.5Q15 13.5 12 13.5Q9 13.5 9 10.5Z " +
  "M10.5 6V10.5Q10.5 12 12 12Q13.5 12 13.5 10.5V6Q13.5 4.5 12 4.5Q10.5 4.5 10.5 6Z " +
  "M5.5 10.5H7Q7 16 12 16Q17 16 17 10.5H18.5Q18.5 17.2 12.75 17.6V21H11.25V17.6Q5.5 17.2 5.5 10.5Z";

// A slash across the microphone, for the muted state
const SLASH = "M4.4 5.5L5.5 4.4L19.6 18.5L18.5 19.6Z";

export const PillIcon = {
  GEAR,
  MONITOR,
  CLOSE,
  MICROPHONE,
  SLASH
} as const;
export type PillIcon = (typeof PillIcon)[keyof typeof PillIcon];

// The icon's path data at `size` pixels: every number of it is a grid unit, so each one scales alike
export function pillIconData({ icon, size }: { icon: PillIcon; size: number }) {
  const factor = size / GRID;
  return icon.replace(/-?\d+(?:\.\d+)?/gu, number => String(Number(number) * factor));
}
