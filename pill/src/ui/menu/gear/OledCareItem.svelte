<script lang="ts">
  import { sendAction, view } from "@/lib/view.svelte.ts";
  import { Glyph } from "@/ui/glyph/glyphs.ts";
  import { PillActionKind } from "@gemini-live/protocol/view";
  import MenuIcon from "@/ui/menu/MenuIcon.svelte";
  import { ToggleMenuFlyoutItem } from "winui-svelte/components";

  // Beside the menu rather than over the rows around the item
  const TOOL_TIP_PLACEMENT = "Left";
</script>

<ToggleMenuFlyoutItem
  isChecked={view.isOledCareOn}
  onclick={() => sendAction({
    kind: PillActionKind.SET_OLED_CARE,
    isOn: !view.isOledCareOn
  })}
  text="OLED care"
  toolTip="Hides the frame around your screen, and fades Gemini while nothing happens. Point at it to bring it back."
  toolTipPlacement={TOOL_TIP_PLACEMENT}
>
  {#snippet icon()}
    <MenuIcon glyph={Glyph.DISPLAY} />
  {/snippet}
</ToggleMenuFlyoutItem>
