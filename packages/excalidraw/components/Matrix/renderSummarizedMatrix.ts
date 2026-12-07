import { SVG_NS } from "@excalidraw/common";

import { renderLatex } from "../Latex/data";

import { matrixEntrySymbol } from "./data";

import type { LatexData } from "../Latex/data";
import type { MatrixSettings } from "./data";

// Position individually typeset entries instead of scaling a formula bitmap:
// the brackets reflect the dimensions while glyphs keep their proportions.
export const renderSummarizedMatrix = async (
  data: LatexData,
  ownerDocument: Document,
  { rows, columns, entrySymbol = "a" }: MatrixSettings,
) => {
  const symbol = matrixEntrySymbol(entrySymbol);
  const entry = (row: number, column: number) => `${symbol}_{${row},${column}}`;
  const indices = (size: number) =>
    size > 2
      ? [1, null, size]
      : Array.from({ length: size }, (_, index) => index + 1);
  const rowIndices = indices(rows);
  const columnIndices = indices(columns);
  const cells: { row: number; column: number; source: string }[] = [];
  if (rows > 2 && columns > 2) {
    cells.push(
      { row: 0, column: 0, source: entry(1, 1) },
      { row: 1, column: 1, source: String.raw`\ddots` },
      { row: 2, column: 2, source: entry(rows, columns) },
    );
  } else {
    rowIndices.forEach((row, rowIndex) =>
      columnIndices.forEach((column, columnIndex) =>
        cells.push({
          row: rowIndex,
          column: columnIndex,
          source:
            row === null
              ? String.raw`\vdots`
              : column === null
              ? String.raw`\cdots`
              : entry(row, column),
        }),
      ),
    );
  }
  const rendered = await Promise.all(
    cells.map(async (cell) => ({
      ...cell,
      ...(await renderLatex({ ...data, source: cell.source }, ownerDocument)),
    })),
  );
  const caption = await renderLatex(
    { ...data, source: String.raw`\scriptstyle ${rows}\times ${columns}` },
    ownerDocument,
  );
  const columnWidths = columnIndices.map((_, column) =>
    Math.max(
      ...rendered
        .filter((cell) => cell.column === column)
        .map((cell) => cell.width),
    ),
  );
  const rowHeights = rowIndices.map((_, row) =>
    Math.max(
      ...rendered.filter((cell) => cell.row === row).map((cell) => cell.height),
    ),
  );
  const contentWidth = columnWidths.reduce((sum, width) => sum + width, 0);
  const contentHeight = rowHeights.reduce((sum, height) => sum + height, 0);
  // A modest, bounded ratio makes even very large matrices legible. Ensure
  // unequal dimensions remain visibly rectangular, including near-square ones.
  const ratio =
    rows === columns
      ? 1
      : columns > rows
      ? Math.min(2.5, Math.max(1.25, Math.sqrt(columns / rows)))
      : Math.max(0.4, Math.min(0.8, Math.sqrt(columns / rows)));
  const matrixWidth = Math.max(
    contentWidth + 32 + (columnWidths.length - 1) * 20,
    (contentHeight + 16 + (rowHeights.length - 1) * 20) * ratio,
  );
  const matrixHeight = matrixWidth / ratio;
  const width = Math.max(matrixWidth, caption.width + 8);
  const height = matrixHeight + caption.height + 8;
  const left = (width - matrixWidth) / 2;
  const columnGap =
    columnWidths.length > 1
      ? (matrixWidth - 32 - contentWidth) / (columnWidths.length - 1)
      : 0;
  const rowGap =
    rowHeights.length > 1
      ? (matrixHeight - 16 - contentHeight) / (rowHeights.length - 1)
      : 0;
  const svg = ownerDocument.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  svg.setAttribute("color", data.color);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", data.source);
  const matrix = ownerDocument.createElementNS(SVG_NS, "g");
  matrix.setAttribute("data-matrix-width", String(matrixWidth));
  matrix.setAttribute("data-matrix-height", String(matrixHeight));
  const brackets = ownerDocument.createElementNS(SVG_NS, "path");
  brackets.setAttribute(
    "d",
    `M${left + 12} 4H${left + 4}V${matrixHeight - 4}H${left + 12} M${
      left + matrixWidth - 12
    } 4H${left + matrixWidth - 4}V${matrixHeight - 4}H${
      left + matrixWidth - 12
    }`,
  );
  brackets.setAttribute("stroke", data.color);
  brackets.setAttribute("stroke-width", "1.5");
  brackets.setAttribute("data-matrix-brackets", "true");
  brackets.setAttribute("fill", "none");
  matrix.append(brackets);
  rendered.forEach((cell) => {
    const columnOffset =
      columnWidths
        .slice(0, cell.column)
        .reduce((sum, width) => sum + width, 0) +
      cell.column * columnGap;
    const rowOffset =
      rowHeights.slice(0, cell.row).reduce((sum, height) => sum + height, 0) +
      cell.row * rowGap;
    cell.svg.setAttribute(
      "x",
      String(
        left +
          16 +
          columnOffset +
          (columnWidths[cell.column] - cell.width) / 2 +
          (columnWidths.length === 1
            ? (matrixWidth - 32 - contentWidth) / 2
            : 0),
      ),
    );
    cell.svg.setAttribute(
      "y",
      String(
        8 +
          rowOffset +
          (rowHeights[cell.row] - cell.height) / 2 +
          (rowHeights.length === 1
            ? (matrixHeight - 16 - contentHeight) / 2
            : 0),
      ),
    );
    matrix.append(cell.svg);
  });
  caption.svg.setAttribute("x", String((width - caption.width) / 2));
  caption.svg.setAttribute("y", String(matrixHeight + 8));
  caption.svg.setAttribute("data-matrix-dimensions", `${rows}x${columns}`);
  svg.append(matrix, caption.svg);
  return { svg, width, height };
};
