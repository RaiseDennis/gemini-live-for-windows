// Encodes a browser tab's text as Chromium's AnnotatedPageContent protobuf, the form Gemini in Chrome
// reads a page's text in (schema: Chromium's common_quality_data.proto). Glic asks its host for it
// beside the tab's screenshot, so Gemini gets the exact words where the picture is a blur.
import type { PageText } from "@gemini-live/protocol/glic-payload";

enum WireType {
  VARINT = 0,
  BYTES = 2
}

enum ContentAttributeType {
  ROOT = 1,
  PARAGRAPH = 4,
  TEXT = 20
}

enum AnnotatedPageContentField {
  VERSION = 1,
  ROOT_NODE = 2,
  MAIN_FRAME_DATA = 3
}
enum ContentNodeField {
  CHILDREN = 1,
  ATTRIBUTES = 2
}
enum ContentAttributesField {
  DOM_NODE_ID = 2,
  TYPE = 3,
  TEXT_DATA = 10
}
enum TextInfoField {
  TEXT_CONTENT = 1
}
enum FrameDataField {
  URL = 4,
  TITLE = 5
}

const APC_VERSION_1_0 = 1;
const VARINT_CONTINUE = 0x80;
const VARINT_LOW_BITS = 0x7f;
const TAG_WIRE_TYPE_BITS = 3;
const ROOT_ID = 1;
// The extension sends one line of the page per line on screen; each becomes a paragraph
const LINE_BREAK = "\n";

const encoder = new TextEncoder();

function varint(value: number) {
  const bytes: number[] = [];
  let rest = value;
  while (rest >= VARINT_CONTINUE) {
    bytes.push((rest & VARINT_LOW_BITS) | VARINT_CONTINUE);
    rest = Math.floor(rest / VARINT_CONTINUE);
  }
  bytes.push(rest);
  return bytes;
}

function tag({ field, wireType }: { field: number; wireType: WireType }) {
  return varint((field << TAG_WIRE_TYPE_BITS) | wireType);
}

function varintField({ field, value }: { field: number; value: number }) {
  return [
    ...tag({
      field,
      wireType: WireType.VARINT
    }),
    ...varint(value)
  ];
}

function bytesField({ field, bytes }: { field: number; bytes: ArrayLike<number> }) {
  return [
    ...tag({
      field,
      wireType: WireType.BYTES
    }),
    ...varint(bytes.length),
    ...Array.from(bytes)
  ];
}

function stringField({ field, text }: { field: number; text: string }) {
  return bytesField({
    field,
    bytes: encoder.encode(text)
  });
}

function contentNode({
  type,
  id,
  text,
  children = []
}: {
  type: ContentAttributeType;
  id: number;
  text?: string;
  children?: number[][];
}) {
  const attributes = [
    ...varintField({
      field: ContentAttributesField.DOM_NODE_ID,
      value: id
    }),
    ...varintField({
      field: ContentAttributesField.TYPE,
      value: type
    }),
    ...(text === undefined
      ? []
      : bytesField({
          field: ContentAttributesField.TEXT_DATA,
          bytes: stringField({
            field: TextInfoField.TEXT_CONTENT,
            text
          })
        }))
  ];
  return [
    ...children.flatMap(child =>
      bytesField({
        field: ContentNodeField.CHILDREN,
        bytes: child
      })
    ),
    ...bytesField({
      field: ContentNodeField.ATTRIBUTES,
      bytes: attributes
    })
  ];
}

/** The page content of a tab: a root holding a paragraph per line of its text. */
export function annotatedPageContent({ url, title, text }: PageText) {
  let nextId = ROOT_ID;
  const lines = text.split(LINE_BREAK).filter(line => line !== "");
  const children = lines.map(line => {
    const paragraphId = ++nextId;
    const textNode = contentNode({
      type: ContentAttributeType.TEXT,
      id: ++nextId,
      text: line
    });
    return contentNode({
      type: ContentAttributeType.PARAGRAPH,
      id: paragraphId,
      children: [textNode]
    });
  });
  const root = contentNode({
    type: ContentAttributeType.ROOT,
    id: ROOT_ID,
    children
  });
  const frame = [
    ...stringField({
      field: FrameDataField.URL,
      text: url
    }),
    ...stringField({
      field: FrameDataField.TITLE,
      text: title
    })
  ];
  return new Uint8Array([
    ...varintField({
      field: AnnotatedPageContentField.VERSION,
      value: APC_VERSION_1_0
    }),
    ...bytesField({
      field: AnnotatedPageContentField.ROOT_NODE,
      bytes: root
    }),
    ...bytesField({
      field: AnnotatedPageContentField.MAIN_FRAME_DATA,
      bytes: frame
    })
  ]);
}

/** Glic reads the page content as a stream. */
export function byteStream(bytes: Uint8Array) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    }
  });
}
