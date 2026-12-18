<script lang="ts" module>
  import { registerControls } from "winui-svelte";
  import * as border from "winui-svelte/bindings/microsoft/ui/xaml/controls/Border";
  import * as grid from "winui-svelte/bindings/microsoft/ui/xaml/controls/Grid";
  import * as stackPanel from "winui-svelte/bindings/microsoft/ui/xaml/controls/StackPanel";

  // The plain controls the pill's markup names (<grid>, <border>, <stack-panel>), registered where
  // they are used: each evaluation of this module registers them again, so a dev swap that made
  // winui-svelte's control list anew is mended by the next save of this file
  registerControls({
    ...border,
    ...grid,
    ...stackPanel
  });
</script>

<script lang="ts">
  import { arePreviewsOpen } from "@/lib/display/display-previews.svelte.ts";
  import { setPillWindow } from "@/lib/pill-window.ts";
  import { sendAction, view } from "@/lib/view.svelte.ts";
  import { holdVoiceLevel } from "@/lib/voice-level.svelte.ts";
  import CaptionCard from "@/ui/caption/CaptionCard.svelte";
  import { collapse } from "@/ui/fold/collapse.svelte.ts";
  import { foldWithPill } from "@/ui/motion/card-fold.ts";
  import { pillShowMotion } from "@/ui/motion/pill-show.ts";
  import Glow from "@/ui/pill/Glow.svelte";
  import Pill from "@/ui/pill/Pill.svelte";
  import { heldWindowRegions } from "@/ui/window/held-regions.svelte.ts";
  import { measureParts, PillPart, trackPart } from "@/ui/window/places.svelte.ts";
  import { themeRebuilds } from "@/ui/window/theme-rebuild.svelte.ts";
  import { clipToShownPart } from "@/ui/window/window-clip.svelte.ts";
  import { dockPillWindow, followDisplayChanges, RISE_ROOM } from "@/ui/window/window-dock.ts";
  import { PillActionKind } from "@gemini-live/protocol/view";
  import { elementSize } from "winui-svelte";
  import { Window } from "winui-svelte/components";
  import type { WindowHandle } from "winui-svelte/components";
  import { enableElementAnimation } from "winui-svelte/element-animation";
  import { exitApplication, systemSettings } from "winui-svelte/window";

  // The glow's room under the pill; the rise room (RISE_ROOM) reaches below it
  const GLOW_BELOW = 8;

  enableElementAnimation();
  holdVoiceLevel();

  const settings = systemSettings();
  const content = elementSize();
  const windowRef: { handle: WindowHandle | undefined } = $state({ handle: undefined });
  let isExitDone = $state(true);
  let isDocked = $state(false);

  const theme = themeRebuilds(() => settings.isDarkTheme);

  // Clipped only once the entrance is over (see clipToShownPart). The scale is kept as state so a change
  // of resolution or scaling clips the window again in its new physical pixels.
  let isEntered = $state(false);
  let windowScale = $state(1);
  clipToShownPart({
    handle: () => windowRef.handle,
    scale: () => windowScale,
    isEntered: () => isEntered
  });

  const isWindowHidden = $derived(!isDocked && isExitDone);

  // The pill is built once, with the window, and each show and hide plays on it
  const showMotion = pillShowMotion({
    onEntered() {
      // The rise ran no layout pass, so the places are still where it started
      measureParts();
      isEntered = true;
    },
    onExitStarted() {
      isEntered = false;
    },
    onExited() {
      isExitDone = true;
    }
  });

  $effect(() => {
    showMotion.show(view.isShown && isDocked);
  });
  const isBeingCaptured = $derived(arePreviewsOpen());

  const regions = heldWindowRegions();

  const displayLayout = $derived(JSON.stringify(view.displays));

  // The window is shown, and the pill's entrance starts, only once it sits on its display: showing it
  // first and docking after made it jump while it rose
  $effect(() => {
    void displayLayout;
    void view.pillDisplay;

    if (!view.isShown) {
      isDocked = false;
      return;
    }

    isDocked = dock();

    if (isDocked) {
      isExitDone = false;
    }
  });

  function dock() {
    return dockPillWindow(windowRef.handle);
  }

  // A display changed (a new resolution, the taskbar moved): back to the corner at once while shown
  $effect(() =>
    followDisplayChanges(() => {
      if (view.isShown) {
        dock();
      }
    }));

  // A new scale (scaling changed, or the window reached a display with another): back to its corner,
  // and clipped again in the new pixels
  function rescale(scale: number) {
    windowScale = scale;
    dock();
  }

  function dropFocusable(isActive: boolean) {
    const isKeepingFocus = isActive || view.isKeyPromptShown || !view.isFocusable;
    if (isKeepingFocus) {
      return;
    }

    sendAction({
      kind: PillActionKind.SET_FOCUSABLE,
      isFocusable: false
    });
  }
</script>

<Window
  activate={false}
  anchor="bottomRight"
  backdrop="transparent"
  dragRegions={regions.dragRegions}
  isActivatable={view.isFocusable}
  isAlwaysOnTop
  isBorderless
  isExcludedFromCapture={isBeingCaptured}
  isHidden={isWindowHidden}
  isResizable={false}
  isToolWindow
  onactivechanged={dropFocusable}
  onclosed={exitApplication}
  onscalechanged={rescale}
  passthroughRegions={regions.passthroughRegions}
  sizeToContent="both"
  theme={settings.isDarkTheme ? "dark" : "light"}
  title="Gemini Live"
  bind:handle={() => windowRef.handle, handle => {
    windowRef.handle = handle;
    setPillWindow(handle);
  }}
>
  <grid
    style:padding-bottom="{GLOW_BELOW + RISE_ROOM}px"
    class="root"
    {@attach content.attach}
    {@attach trackPart(PillPart.ROOT)}
  >
    {#key theme.epoch}
      <!-- Built once and kept while hidden: building it on each show took longer than the rise, and
           the window showed nothing until the pill appeared already at rest -->
      <stack-panel class="dock" {@attach showMotion.attach}>
        <!-- Kept in the layout while folded, only unseen (foldWithPill owns its opacity); the clip
             around the orb leaves it out entirely once the orb settles -->
        <border
          {@attach foldWithPill()}
          {@attach trackPart(PillPart.CARD)}
          isHitTestVisible={!collapse.isCollapsed}
        >
          <CaptionCard />
        </border>
        <Glow>
          <Pill />
        </Glow>
      </stack-panel>
    {/key}
  </grid>
</Window>

<style>
  /* The window takes its new size a frame after its content does (sizeToContent), and content taller
     than its window spills out below it by default, which pushed the pill down a moment as the
     conversation grew. Held to the bottom, as the window is (anchored at the bottom right), the extra
     height spills upward for that frame and the pill stays put */
  .root {
    align-self: end;
    padding-top: 16px;
    padding-right: 18px;
    padding-left: 18px;
  }
</style>
