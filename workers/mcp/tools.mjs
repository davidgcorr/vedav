const text = (maxLength = 128, description) => ({
  type: "string",
  maxLength,
  ...(description ? { description } : {}),
});
const number = (minimum = -1e6, maximum = 1e6) => ({
  type: "number",
  minimum,
  maximum,
});
const integer = (minimum, maximum) => ({ type: "integer", minimum, maximum });
const choice = (...values) => ({ type: "string", enum: values });
const object = (properties, required = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const list = (items, minItems = 1, maxItems = 200) => ({
  type: "array",
  items,
  minItems,
  maxItems,
});
const ids = list(text());
export const elementProperties = {
  x: number(),
  y: number(),
  width: number(0),
  height: number(0),
  angle: { ...number(), description: "Rotation in radians." },
  strokeColor: text(128, "CSS hex colour, e.g. #1e1e1e."),
  backgroundColor: text(128, "CSS hex colour or transparent."),
  fillStyle: choice("hachure", "cross-hatch", "solid", "zigzag"),
  strokeWidth: number(0),
  strokeStyle: choice("solid", "dashed", "dotted"),
  roughness: number(0, 10),
  opacity: number(0, 100),
  text: text(12000),
  fontSize: number(0),
  fontFamily: { type: "integer", enum: [1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12] },
  textAlign: choice("left", "center", "right"),
  points: list(
    { type: "array", items: number(), minItems: 2, maxItems: 2 },
    2,
    500,
  ),
};
const write = {
  readOnlyHint: false,
  destructiveHint: false,
  openWorldHint: false,
};
const tool = (
  name,
  description,
  properties = {},
  required = [],
  annotations = write,
) => ({
  name,
  title: name
    .split("_")
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join(" "),
  description,
  inputSchema: object(properties, required),
  annotations,
});
export const tools = [
  tool(
    "get_scene",
    "Use this to inspect the connected VeDav drawing before creating or editing a diagram. Returns editable IDs, native geometry, groups, bindings, styling and text, plus the drawing name and background colour. Does not read saved folders, image bytes, Drive or Dropbox.",
    {},
    [],
    { readOnlyHint: true, openWorldHint: false },
  ),
  tool(
    "get_selection",
    "Use this when the user refers to selected objects in VeDav. Returns the selected elements and their IDs in the connected drawing.",
    {},
    [],
    { readOnlyHint: true, openWorldHint: false },
  ),
  tool(
    "create_elements",
    "Use this to draw editable diagrams in VeDav instead of operating the website with browser clicks. Add rectangles, ellipses, diamonds, arrows, lines, text or frames in one undo step. Coordinates are scene units. Use label.text for bound labels; start/end reference IDs of shapes in THIS batch. Supplied IDs are remapped; use returned IDs for later edits.",
    {
      elements: list(
        object(
          {
            type: choice(
              "rectangle",
              "ellipse",
              "diamond",
              "arrow",
              "line",
              "text",
              "frame",
            ),
            id: text(),
            ...elementProperties,
            label: object({ text: text(12000) }, ["text"]),
            start: object({ id: text() }, ["id"]),
            end: object({ id: text() }, ["id"]),
          },
          ["type"],
        ),
      ),
    },
    ["elements"],
  ),
  tool(
    "update_elements",
    "Use this to move, resize, restyle or edit existing VeDav objects by returned ID. Each update contains id and changes. Edit labels through their text element IDs, not the container ID. Angles are radians, opacity is 0–100. Validates the entire batch before changing anything; locked elements cannot be changed. One undo step.",
    {
      updates: list(
        object({ id: text(), changes: object(elementProperties) }, [
          "id",
          "changes",
        ]),
      ),
    },
    ["updates"],
    { ...write, destructiveHint: true },
  ),
  tool(
    "delete_elements",
    "Use this only to remove specified unlocked objects from the connected drawing. Bound text labels are also removed. Missing or locked IDs reject the operation. Native undo remains available.",
    { ids },
    ["ids"],
    { ...write, destructiveHint: true },
  ),
  tool(
    "zoom_to_fit",
    "Use this after creating a diagram to fit the connected scene in the user's visible canvas.",
  ),
  tool(
    "create_latex",
    "Use this for an editable LaTeX formula in VeDav. Supply TeX without dollar delimiters. Inserted at the viewport centre; use the returned element ID to move or resize it. Source remains editable through VeDav's formula panel.",
    {
      source: { ...text(5000), minLength: 1 },
      color: text(),
      handwritten: { type: "boolean" },
    },
    ["source"],
  ),
  tool(
    "create_code",
    "Use this for an editable syntax-highlighted code block in VeDav. Inserted at the viewport centre; use the returned element ID to move or resize it. Source remains editable through VeDav's code panel.",
    {
      source: text(12000),
      language: choice(
        "javascript",
        "typescript",
        "python",
        "json",
        "html",
        "css",
        "sql",
        "bash",
        "plain",
      ),
      theme: choice("light", "dark"),
    },
    ["source"],
  ),
  tool(
    "create_loop",
    "Use this to create a circular process with 2–40 editable nodes and connecting arrows. Inserts at the viewport centre and returns every new element ID. Count and geometry can subsequently be tuned in VeDav's Loop panel; text can be changed through update_elements.",
    {
      count: integer(2, 40),
      radius: number(80, 2000),
      nodeWidth: number(60, 400),
      nodeHeight: number(40, 240),
      shape: choice("rectangle", "ellipse"),
      clockwise: { type: "boolean" },
      startAngle: {
        ...number(),
        description: "Starting angle in degrees (default -90).",
      },
    },
    ["count"],
  ),
  tool(
    "create_vector",
    "Use this for an editable vector/array of 1–100 values, preserving decimals as strings. Inserts at the viewport centre. Choose cells, brackets or custom delimiters, horizontal/vertical layout and optional indices. Returns all new elements.",
    {
      values: list(text(100), 1, 100),
      vertical: { type: "boolean" },
      indices: { type: "boolean" },
      style: choice("cells", "brackets", "custom"),
      openingDelimiter: text(16),
      closingDelimiter: text(16),
      separator: text(16),
      color: text(),
      backgroundColor: text(),
    },
    ["values"],
  ),
  tool(
    "create_matrix",
    "Use this for an editable VeDav matrix in cells, brackets, summarized or dimensions format. Rows/columns are 1–10,000; cells/brackets support at most 400 entries. cellFill is a repeated value, not a grid of distinct values. matrixName supports AB, T*, T_q and T^2. Inserts at viewport centre and returns new elements. Parameters remain editable in VeDav's Matrix panel.",
    {
      rows: integer(1, 10000),
      columns: integer(1, 10000),
      format: choice("cells", "brackets", "summarized", "dimensions"),
      cellFill: text(100),
      entrySymbol: text(2),
      matrixName: text(64),
      color: text(),
      backgroundColor: text(),
      strokeWidth: number(0, 10),
      notationStyle: choice("normal", "handdrawn"),
      handFont: choice("Caveat", "Patrick Hand"),
    },
    ["rows", "columns"],
  ),
];

// Validate the schema subset used above at both boundaries. This is intentionally
// not a general JSON Schema implementation; keep schemas within this subset.
export const validateArguments = (name, args) => {
  const selected = tools.find((tool) => tool.name === name);
  if (!selected) throw new Error("Unknown drawing operation");
  const visit = (schema, value, path) => {
    const fail = () => {
      throw new Error(`Invalid argument: ${path}`);
    };
    if (schema.type === "object") {
      if (!value || typeof value !== "object" || Array.isArray(value)) fail();
      if (schema.required?.some((key) => !(key in value))) fail();
      for (const [key, entry] of Object.entries(value)) {
        if (!Object.hasOwn(schema.properties, key)) fail();
        visit(schema.properties[key], entry, `${path}.${key}`);
      }
    } else if (schema.type === "array") {
      if (
        !Array.isArray(value) ||
        value.length < schema.minItems ||
        value.length > schema.maxItems
      )
        fail();
      value.forEach((entry, index) =>
        visit(schema.items, entry, `${path}[${index}]`),
      );
    } else if (schema.type === "string") {
      if (
        typeof value !== "string" ||
        value.length > schema.maxLength ||
        value.length < (schema.minLength ?? 0)
      )
        fail();
    } else if (schema.type === "boolean") {
      if (typeof value !== "boolean") fail();
    } else if (
      typeof value !== "number" ||
      !Number.isFinite(value) ||
      (schema.type === "integer" && !Number.isInteger(value)) ||
      value < schema.minimum ||
      value > schema.maximum
    )
      fail();
    if (schema.enum && !schema.enum.includes(value)) fail();
  };
  visit(selected.inputSchema, args, name);
};
