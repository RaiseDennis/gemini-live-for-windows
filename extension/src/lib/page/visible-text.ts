// The text of the page the user looks at, for the app to hand Gemini beside its screen picture: a
// picture of a whole screen is too small for Gemini to read body text in, so it guessed. This runs
// inside the page (src/entrypoints/page-text.ts is the file injected there).

// The line being gathered: its text so far, where its last piece sits, and the text gathered in all
interface LineState {
  line: string;
  box: DOMRect | undefined;
  size: number;
}

/**
 * The text that shows in the tab's viewport now, in document order, a line per line on screen.
 * Hidden text and text scrolled out of view are left out, so Gemini gets what the user sees.
 */
export function visibleText() {
  // Far more than a screenful, and a bound on a page built of endless text
  const maxChars = 100_000;
  // A text box starting this far left of the last one's end still continues its line
  const sameLineSlackPx = 1;
  const whitespace = /\s+/gv;
  const lines: string[] = [];
  const current: LineState = {
    line: "",
    box: undefined,
    size: 0
  };
  const range = document.createRange();

  function shownBox(node: Node) {
    const parent = node.parentElement;
    const isHidden =
      parent === null ||
      !parent.checkVisibility({
        opacityProperty: true,
        visibilityProperty: true
      });
    if (isHidden) {
      return undefined;
    }

    range.selectNodeContents(node);
    const box = range.getBoundingClientRect();
    const isInView =
      box.width > 0 &&
      box.height > 0 &&
      box.bottom > 0 &&
      box.right > 0 &&
      box.top < innerHeight &&
      box.left < innerWidth;
    return isInView ? box : undefined;
  }

  function continuesLine(box: DOMRect) {
    const last = current.box;
    return (
      last !== undefined && box.top < last.bottom && box.bottom > last.top && box.left >= last.right - sameLineSlackPx
    );
  }

  function add({ text, box }: { text: string; box: DOMRect }) {
    if (continuesLine(box)) {
      current.line = `${current.line} ${text}`;
    } else {
      lines.push(current.line);
      current.line = text;
    }

    current.box = box;
    current.size += text.length;
  }

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null && current.size < maxChars; node = walker.nextNode()) {
    const text = (node.textContent ?? "").replaceAll(whitespace, " ").trim();
    const box = text === "" ? undefined : shownBox(node);
    if (box !== undefined) {
      add({
        text,
        box
      });
    }
  }

  lines.push(current.line);
  return lines
    .filter(line => line !== "")
    .join("\n")
    .slice(0, maxChars);
}
