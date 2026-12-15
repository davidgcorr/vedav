// Build portable SVG outlines from the bundled OFL-licensed Cascadia font.
// Usage: node scripts/fonts/build-code-glyphs.cjs
const fs = require("node:fs");
const path = require("node:path");
const { Font } = require("fonteditor-core");
const { decompress } = require("wawoff2");
const glyf2svg = require("fonteditor-core/lib/ttf/util/glyf2svg").default;

(async () => {
  const dir = path.resolve(
    __dirname,
    "../../packages/excalidraw/fonts/Cascadia",
  );
  const bytes = await decompress(
    fs.readFileSync(path.join(dir, "CascadiaCode-Regular.woff2")),
  );
  const font = Font.create(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    { type: "ttf" },
  ).get();
  const glyphs = {};
  for (const [code, index] of Object.entries(font.cmap)) {
    const glyph = font.glyf[index];
    if (Number(code) >= 32 && (glyph?.contours?.length || glyph?.compound)) {
      glyphs[String.fromCodePoint(Number(code))] = {
        d: glyf2svg(glyph, font),
        xMin: glyph.xMin,
        yMin: glyph.yMin,
        xMax: glyph.xMax,
        yMax: glyph.yMax,
      };
    }
  }
  fs.writeFileSync(
    path.join(dir, "glyphs.json"),
    `${JSON.stringify(glyphs)}\n`,
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
