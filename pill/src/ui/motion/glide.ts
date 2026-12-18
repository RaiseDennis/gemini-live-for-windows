// A value that glides between targets on a clock rather than on ticks: whoever draws reads where it
// is at the moment of drawing, so a late or skipped tick of the UI thread never shows as a stall or
// a jump, and nothing reactive is touched while it moves
export class Glide {
  private from: number;
  private to: number;
  private start = 0;
  private duration = 0;
  private readonly easing: (progress: number) => number;

  constructor({ value, easing }: { value: number; easing: (progress: number) => number }) {
    this.from = value;
    this.to = value;
    this.easing = easing;
  }

  /**
   * Where the glide is at `now`, a `performance.now()` time.
   *
   * @example glide.valueAt(performance.now())
   */
  valueAt(now: number) {
    if (this.isDoneAt(now)) {
      return this.to;
    }

    const progress = this.easing(Math.max(0, now - this.start) / this.duration);
    return this.from + (this.to - this.from) * progress;
  }

  /**
   * Whether the glide has arrived by `now`, a `performance.now()` time.
   *
   * @example glide.isDoneAt(performance.now())
   */
  isDoneAt(now: number) {
    return this.duration <= 0 || now >= this.start + this.duration;
  }

  /**
   * Heads for `to` from wherever it is now, over `duration` milliseconds (0 jumps there).
   *
   * @example glide.retarget({ to: 392, duration: 300 })
   */
  retarget({ to, duration }: { to: number; duration: number }) {
    const now = performance.now();
    this.from = this.valueAt(now);
    this.to = to;
    this.start = now;
    this.duration = duration;
  }
}
