import { z } from "@gemini-live/protocol/zod";
import { createGuard, VOID_METHOD_SCHEMA } from "@gemini-live/protocol/zod-guard";

const onClickSchema = z.function({
  input: [VOID_METHOD_SCHEMA],
  output: VOID_METHOD_SCHEMA
});

const clickableSchema = z.looseObject({ onClick: onClickSchema });

// A menu's item: it may be chosen, open a sub-menu of its own, or neither (a separator)
interface MenuItem {
  onClick?: z.infer<typeof onClickSchema> | undefined;
  items?: ItemList | undefined;
}

interface ItemList {
  size: number;
  getAt(index: number): MenuItem;
}

const itemListSchema: z.ZodType<ItemList> = z.looseObject({
  size: z.number(),
  getAt: z.function({
    input: [z.int()],
    output: z.looseObject({
      onClick: onClickSchema.optional(),
      get items() {
        return itemListSchema.optional();
      }
    })
  })
});

const isItemList = createGuard(itemListSchema);

const isClickable = createGuard(clickableSchema);

const isSubMenu = createGuard(z.looseObject({ items: itemListSchema }));

// Every item that can be chosen, sub-menus' included
export function choosableItemsOf(root: unknown) {
  const found: z.infer<typeof clickableSchema>[] = [];
  const lists = [root];
  while (lists.length > 0) {
    const items = lists.shift();
    if (!isItemList(items)) {
      continue;
    }

    for (let itemIndex = 0; itemIndex < items.size; itemIndex++) {
      const item = items.getAt(itemIndex);
      if (isClickable(item)) {
        found.push(item);
      }

      if (isSubMenu(item)) {
        lists.push(item.items);
      }
    }
  }

  return found;
}
