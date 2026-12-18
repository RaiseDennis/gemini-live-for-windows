import { z } from "@gemini-live/protocol/zod";
import { createGuard, VOID_METHOD_SCHEMA } from "@gemini-live/protocol/zod-guard";

import { EMPHASIZED_ACCELERATE_CSS, EMPHASIZED_DECELERATE_CSS } from "@/ui/motion/easing.ts";
import { Motion } from "@/ui/motion/motion.ts";

// Googlebook's pill motion (the WPF pill's Motion.cs, which matched it): it rises out of the taskbar on
// the emphasized decelerate curve, and sinks back on the accelerate curve, scaling about its bottom.
// The bottom is the container's transform-origin in its stylesheet (PillWindow.svelte), not a keyframe
// value: an origin in the keyframes kept the animation off the composition thread, where it drew its
// start pose and then its end, nothing between.
const SHOWN = {
  opacity: 1,
  translate: "0px 0px",
  scale: "1"
};

const RISING_FROM = {
  opacity: 0,
  translate: `0px ${Motion.PILL_RISE}px`,
  scale: String(Motion.PILL_SCALE)
};

const SUNK = {
  opacity: 0,
  translate: `0px ${Motion.PILL_SINK}px`,
  scale: String(Motion.PILL_SCALE)
};

const isShowable = createGuard(
  z.looseObject({
    animate: z.function({
      input: [z.array(z.looseObject({})), z.looseObject({})],
      output: z.looseObject({
        cancel: VOID_METHOD_SCHEMA,
        finished: z.promise(z.unknown())
      })
    })
  })
);

/** Where the pill's show or hide has got to, for the window around it. */
interface PillShowSteps {
  /** The rise has ended: the pill sits where it rests. */
  readonly onEntered: () => void;
  /** The sink has begun. */
  readonly onExitStarted: () => void;
  /** The sink has ended: nothing of the pill shows. */
  readonly onExited: () => void;
}

/**
 * An attachment for the pill's container, which is built once and kept: each show plays the rise on it
 * and each hide the sink, and it holds the pose each one ends in. Building the pill anew on every show
 * (a Svelte `in:` on a block that mounts with it) spent the rise drawing it, so the window showed
 * nothing until the pill appeared at rest.
 *
 * @param steps - Where each show and hide has got to.
 * @returns The attachment, and `show` to call when whether it is shown changes.
 */
export function pillShowMotion(steps: PillShowSteps) {
  const state: {
    node: object | undefined;
    isShown: boolean;
    isPending: boolean;
    animation: { cancel(): void } | undefined;
  } = {
    node: undefined,
    isShown: false,
    isPending: false,
    animation: undefined
  };

  function pose({ node, at }: { node: object; at: typeof SHOWN }) {
    if (!isShowable(node)) {
      return;
    }

    state.animation?.cancel();
    state.animation = node.animate([at, at], {
      duration: 0,
      fill: "forwards"
    });
  }

  function play(isShown: boolean) {
    const { node } = state;
    if (node === undefined) {
      // Asked before the pill was built: it plays as soon as it is
      state.isPending = true;
      return;
    }

    if (!isShowable(node)) {
      return;
    }

    state.animation?.cancel();

    if (!isShown) {
      steps.onExitStarted();
    }

    const animation = node.animate(isShown ? [RISING_FROM, SHOWN] : [SHOWN, SUNK], {
      duration: isShown ? Motion.ENTER_MILLISECONDS : Motion.EXIT_MILLISECONDS,
      easing: isShown ? EMPHASIZED_DECELERATE_CSS : EMPHASIZED_ACCELERATE_CSS,
      fill: "forwards"
    });
    state.animation = animation;
    animation.finished.then(
      () => {
        const isCurrent = state.animation === animation;
        if (!isCurrent) {
          return;
        }

        if (isShown) {
          steps.onEntered();
          return;
        }

        steps.onExited();
      },
      // Cancelled: a newer show or hide took over, and it reports its own steps
      () => undefined
    );
  }

  function settle(node: object) {
    const { isPending } = state;
    state.isPending = false;

    if (isPending) {
      play(state.isShown);
      return;
    }

    // Built while hidden it takes the sunk pose, so the next show rises from it; built anew while shown
    // (the theme changed) it is already where it rests
    pose({
      node,
      at: state.isShown ? SHOWN : SUNK
    });

    if (state.isShown) {
      steps.onEntered();
    }
  }

  function attach(node: object) {
    state.node = node;
    settle(node);

    return () => {
      state.animation?.cancel();
      state.animation = undefined;
      state.node = undefined;
    };
  }

  function show(isShown: boolean) {
    const isChanged = isShown !== state.isShown;
    if (!isChanged) {
      return;
    }

    state.isShown = isShown;
    play(isShown);
  }

  return {
    attach,
    show
  };
}
