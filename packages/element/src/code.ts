import type { ExcalidrawElement } from "./types";

export const CODE_FONT_SIZE = 20;
export const CODE_CELL = 12;
export const CODE_LINE = 30;
export const CODE_PADDING = 20;
export const codeLayout = (source: string, lineNumbers: boolean) => {
  const lines = source.split("\n");
  const gutter = lineNumbers
    ? (String(lines.length).length + 2) * CODE_CELL
    : 0;
  return {
    lines,
    gutter,
    width: Math.max(
      180,
      Math.max(...lines.map((line) => Array.from(line).length)) * CODE_CELL +
        gutter +
        CODE_PADDING * 2,
    ),
    height: lines.length * CODE_LINE + CODE_PADDING * 2,
  };
};

/** Row bands let type-in advance through code in reading order on every renderer. */
export const getCodeRevealRows = (element: ExcalidrawElement) => {
  const data = element.customData?.code;
  if (data?.version !== 1 || typeof data.source !== "string") {
    return null;
  }
  const { lines, gutter, width, height } = codeLayout(
    data.source,
    !!data.lineNumbers,
  );
  const count = Math.max(1, Array.from(data.source).length);
  const sx = element.width / width;
  const sy = element.height / height;
  let offset = 0;
  return lines.map((line, index) => {
    const length = Array.from(line).length;
    const row = {
      x: 0,
      y: (index === 0 ? 0 : CODE_PADDING + index * CODE_LINE) * sy,
      height:
        (CODE_LINE +
          (index === 0 ? CODE_PADDING : 0) +
          (index === lines.length - 1 ? CODE_PADDING : 0)) *
        sy,
      width: element.width,
      inset: (CODE_PADDING + gutter) * sx,
      cell: CODE_CELL * sx,
      length,
      offset,
      count,
    };
    offset += length + 1;
    return row;
  });
};
export const codeRevealWidth = (
  row: NonNullable<ReturnType<typeof getCodeRevealRows>>[number],
  reveal: number,
) => {
  const visible = Math.max(
    0,
    Math.floor(reveal * row.count + 1e-8) - row.offset,
  );
  return reveal >= 1 || visible >= Math.max(1, row.length)
    ? row.width
    : visible > 0
    ? row.inset + visible * row.cell
    : 0;
};
