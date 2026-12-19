<script lang="ts">
  import type { Region } from "@/contracts/monitor.ts";
  import { log } from "@/core/log/log.ts";
  import { errorMessage } from "@/lib/error-message.ts";
  import { type FrameEdge, frameEdgeOf } from "@/overlays/share-border/frame-edges.ts";
  import { cutEmptyRegion, showWholeWindow } from "@/overlays/share-border/frame-region.ts";
  import { windowTheme } from "@/overlays/share-border/window-theme.svelte.ts";
  import { removeWindowFrame } from "@/win32/dwmapi.ts";
  import "@gemini-live/pill/theme.css";
  import { tick } from "svelte";
  import { Window } from "winui-svelte/components";
  import type { WindowHandle } from "winui-svelte/components";

  // The frame's thickness, in device-independent pixels
  const FRAME_THICKNESS = 3;

  interface Props {
    // The shared display, in physical screen pixels; undefined hides the border
    bounds: Region | undefined;
    edge: FrameEdge;
  }

  const { bounds, edge }: Props = $props();

  const windowRef: { handle: WindowHandle | undefined } = $state({ handle: undefined });
  const theme = windowTheme();

  // The window is never hidden or shown again: a plain window is white until its first frame is drawn,
  // so it stays shown and is clipped to nothing while there is nothing to frame. It opens hidden, and is
  // shown once it has been clipped to nothing
  const shown: { isReady: boolean } = $state({ isReady: false });

  // Twice: a window moved to a display with another scale takes the first move at the old
  // display's scale, so it only has its size right the second time
  function moveTwice({ handle, strip }: { handle: WindowHandle; strip: Region }) {
    handle.appWindow.moveAndResize(strip);
    handle.appWindow.moveAndResize(strip);
  }

  // Windows frames a strip a few pixels thick far wider than the strip. The frame is turned off once the
  // window is shown, since showing it rounds its corners again
  async function showUnframed(hwnd: bigint) {
    shown.isReady = true;
    await tick();
    removeWindowFrame(hwnd);
  }

  async function place() {
    const handle = windowRef.handle;
    if (handle === undefined) {
      return;
    }

    const hwnd = handle.appWindow.id.value;
    if (bounds === undefined) {
      cutEmptyRegion(hwnd);
      await showUnframed(hwnd);
      return;
    }

    // The strip only covers the display's edge, so the rest of the screen is never under this window
    const strip = frameEdgeOf({
      bounds,
      edge,
      thickness: Math.ceil(FRAME_THICKNESS * handle.scale)
    });
    moveTwice({
      handle,
      strip
    });
    showWholeWindow({
      hwnd,
      width: strip.width,
      height: strip.height
    });
    await showUnframed(hwnd);
  }

  // place() reads the handle and the bounds before it first awaits, so the effect follows both
  $effect(() => {
    place().catch(error => log.write(`share border: ${errorMessage(error)}`));
  });
</script>

<Window
  activate={false}
  isActivatable={false}
  isAlwaysOnTop
  isBorderless
  isClickThrough
  isHidden={!shown.isReady}
  isResizable={false}
  isShownInSwitchers={false}
  isToolWindow
  onscalechanged={place}
  theme={theme.current}
  title="Gemini sees this"
  bind:handle={() => windowRef.handle, handle => {
    windowRef.handle = handle;
  }}
>
  <border
    class="share-frame"
    isHitTestVisible={false}
  ></border>
</Window>
