<script lang="ts">
  import { pillIconData } from "@/ui/glyph/pill-icons.ts";
  import type { PillIcon } from "@/ui/glyph/pill-icons.ts";
  import { Path } from "winui-svelte/components";

  interface Props {
    icon: PillIcon;
    size: number;
    // A `live-path-*` class of theme.css, for the fill
    class: string;
  }

  const { icon, size, class: fillClass }: Props = $props();
</script>

<Path class={fillClass} data={pillIconData({ icon, size })} height={size} width={size} />
