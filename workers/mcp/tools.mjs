const object = (properties) => ({
  type: "object",
  properties,
  additionalProperties: false,
});
const strings = {
  type: "array",
  items: { type: "string", maxLength: 128 },
  minItems: 1,
  maxItems: 200,
};
export const tools = [
  {
    name: "get_scene",
    description:
      "Read the drawing explicitly connected in VeDav. Returns editable element IDs, geometry, styling, and text; no saved folders or cloud files.",
    inputSchema: object({}),
    annotations: { readOnlyHint: true },
  },
  {
    name: "get_selection",
    description: "Read selected elements in the connected drawing.",
    inputSchema: object({}),
    annotations: { readOnlyHint: true },
  },
  {
    name: "create_elements",
    description:
      "Add editable Excalidraw elements (rectangle, ellipse, diamond, arrow, line, text, frame). Supply native skeletons with type, x/y, width/height, text, styling, points or arrow start/end bindings. Coordinates are scene units. One undo step.",
    inputSchema: {
      ...object({
        elements: {
          type: "array",
          minItems: 1,
          maxItems: 200,
          items: { type: "object" },
        },
      }),
      required: ["elements"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "update_elements",
    description:
      "Modify existing elements by ID. Each entry has id and changes (position, size, colours, stroke width, roughness, opacity, text, font, points). One undo step; locked elements cannot be changed.",
    inputSchema: {
      ...object({
        updates: {
          type: "array",
          minItems: 1,
          maxItems: 200,
          items: {
            type: "object",
            properties: { id: { type: "string" }, changes: { type: "object" } },
            required: ["id", "changes"],
            additionalProperties: false,
          },
        },
      }),
      required: ["updates"],
    },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
  {
    name: "delete_elements",
    description:
      "Delete specified unlocked elements from the connected drawing. Undo is available in VeDav.",
    inputSchema: { ...object({ ids: strings }), required: ["ids"] },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
  {
    name: "zoom_to_fit",
    description: "Fit the connected drawing in the visible canvas.",
    inputSchema: object({}),
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "create_latex",
    description:
      "Insert an editable LaTeX formula. Source is a TeX expression, without dollar-sign delimiters.",
    inputSchema: {
      ...object({
        source: { type: "string", minLength: 1, maxLength: 5000 },
        color: { type: "string" },
        handwritten: { type: "boolean" },
      }),
      required: ["source"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: "create_code",
    description: "Insert an editable syntax-highlighted code block.",
    inputSchema: {
      ...object({
        source: { type: "string", maxLength: 12000 },
        language: {
          type: "string",
          enum: [
            "javascript",
            "typescript",
            "python",
            "json",
            "html",
            "css",
            "sql",
            "bash",
            "plain",
          ],
        },
        theme: { type: "string", enum: ["light", "dark"] },
      }),
      required: ["source"],
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
];
