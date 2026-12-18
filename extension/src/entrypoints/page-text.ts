// Injected into the active tab by src/lib/page/page-text.ts: WXT builds this into page-text.js, whose
// last statement leaves the page's visible text, which is what scripting.executeScript reports.
import { visibleText } from "@/lib/page/visible-text";

// WXT discovers entrypoints by their default export
export default defineUnlistedScript(() => visibleText());
