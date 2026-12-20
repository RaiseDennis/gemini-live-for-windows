<script lang="ts">
  import { view } from "@/lib/view.svelte.ts";
  import { collapse } from "@/ui/fold/collapse.svelte.ts";
  import { ORB_SIZE, PILL_HEIGHT, PILL_WIDTH } from "@/ui/fold/pill-size.ts";
  import BorealisGlow from "@/ui/glow/BorealisGlow.svelte";
  import { easeOut, emphasizedDecelerate } from "@/ui/motion/easing.ts";
  import { Motion, REDUCED_MOTION_QUERY } from "@/ui/motion/motion.ts";
  import { Glide } from "@/ui/motion/glide.ts";
  import type { Snippet } from "svelte";
  import { untrack } from "svelte";
  import { linear } from "svelte/easing";
  import { Tween } from "svelte/motion";
  import { mediaQuery } from "winui-svelte/window";

  // The largest round corner that stays outside the squircle the shader draws, so the clip never cuts into it
  const CLIP_RADIUS = 20;

  const { children }: { children: Snippet } = $props();

  // The glow's panel never moves or resizes (a swap chain escapes the capsule's clip and lags a resize);
  // its shader shrinks the squircle it draws toward the bottom right corner instead, by this amount (0 open,
  // 1 folded), on the same curve and timing as the buttons' container clip below. It runs on the clock, read by the
  // glow as it draws each frame (no reactive tick per frame); it starts from where it is, so a click
  // mid-glide reverses it smoothly
  const foldAmount = new Glide({
    value: untrack(() => collapse.isCollapsed) ? 1 : 0,
    easing: easeOut
  });
  const reducedMotion = mediaQuery(REDUCED_MOTION_QUERY);

  $effect(() => {
    const target = collapse.isCollapsed ? 1 : 0;
    const duration = collapse.isCollapsed ? Motion.FOLD_MILLISECONDS : Motion.UNFOLD_MILLISECONDS;
    foldAmount.retarget({
      to: target,
      duration: reducedMotion.matches ? 0 : duration
    });
    followFold();
  });

  function foldAmountAt(now: number) {
    return foldAmount.valueAt(now);
  }

  // The squircle is the container of the buttons: they keep their places and its left and top edges cover
  // and uncover them, so none can be outside it. Its clip follows the same glide as the glow, a frame at a
  // time while it moves; a clip is drawn by the compositor, so nothing is laid out and the right end
  // stays still
  let containerFold = $state(untrack(() => foldAmount.valueAt(performance.now())));
  let followFrame = 0;

  function followFold() {
    cancelAnimationFrame(followFrame);

    function onFrame(now: number) {
      containerFold = foldAmount.valueAt(now);

      if (foldAmount.isDoneAt(now)) {
        return;
      }

      followFrame = requestAnimationFrame(onFrame);
    }

    followFrame = requestAnimationFrame(onFrame);
  }

  $effect(() => () => cancelAnimationFrame(followFrame));

  const topInset = $derived((PILL_HEIGHT - ORB_SIZE) * containerFold);
  const leftInset = $derived((PILL_WIDTH - ORB_SIZE) * containerFold);
  const containerClip = $derived(`inset(${topInset}px 0px 0px ${leftInset}px round ${CLIP_RADIUS}px)`);

  // The glow's panel is a swap chain of its own, which does not take the pill's fade, so it follows
  // the pill's enter and exit itself, on the same curves
  const shownOpacity = new Tween(0);

  $effect(() => {
    if (view.isShown) {
      void shownOpacity.set(1, {
        duration: Motion.ENTER_MILLISECONDS,
        easing: emphasizedDecelerate
      });
      return;
    }

    void shownOpacity.set(0, {
      duration: Motion.EXIT_MILLISECONDS,
      easing: linear
    });
  });
</script>

<grid
  style:min-width="{PILL_WIDTH}px"
  class="right-edge">
  <grid class="glow-and-pill">
    <BorealisGlow alpha={shownOpacity.current} {foldAmountAt} />
    <grid style:clip-path={containerClip} class="container">
      {@render children()}
    </grid>
  </grid>
</grid>

<style>
  /* One column as wide as the window, the capsule aligned to its right end. An `auto` column sized
     to the capsule was measured a frame behind the gliding width, so the wider capsule spilled past
     its slot and was cut flat there; a slot that is always at least as wide never does. The window
     sizes to this grid's min-width, so it does not resize for a fold */
  .right-edge {
    display: grid;
    grid-template-columns: 1fr;
  }

  /* The fold never changes a size, so nothing is laid out mid-glide and the right end cannot move. The
     capsule stays as wide as the pill (PILL_WIDTH), pinned right; the glow draws the narrowing capsule
     itself, and the buttons' container is clipped to the same capsule */
  .glow-and-pill {
    display: grid;
    justify-self: end;
    width: 360px;
  }

  .glow-and-pill > * {
    grid-area: 1 / 1;
  }
</style>
