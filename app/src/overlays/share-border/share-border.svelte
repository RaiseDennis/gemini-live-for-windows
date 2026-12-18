<script lang="ts">
  import type { Region } from "@/contracts/monitor.ts";
  import FrameEdgeWindow from "@/overlays/share-border/frame-edge.svelte";
  import { FrameEdge } from "@/overlays/share-border/frame-edges.ts";

  interface Props {
    // The shared display, in physical screen pixels; undefined hides the border
    bounds: Region | undefined;
  }

  const { bounds }: Props = $props();
</script>

<!-- The border round the display Gemini sees: one thin window per edge, so no window of it ever lies
over the screen's middle, where the user clicks -->
{#each Object.values(FrameEdge) as edge (edge)}
  <FrameEdgeWindow
    {bounds}
    {edge}
  />
{/each}
