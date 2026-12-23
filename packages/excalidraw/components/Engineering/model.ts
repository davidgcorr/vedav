import { randomId } from "@excalidraw/common";

export const stages = [
  "context",
  "calling",
  "execution",
  "monitoring",
] as const;
export type Stage = typeof stages[number];
export const blockKinds = [
  "compaction",
  "skill",
  "mcp",
  "callRule",
  "executionRule",
  "model",
  "monitor",
] as const;
export type BlockKind = typeof blockKinds[number];
export type Value = string | number | boolean;
type Field = {
  key: string;
  label: string;
  type: "text" | "multiline" | "number" | "boolean" | "select";
  value: Value;
  min?: number;
  max?: number;
  options?: string[];
};
export const blockDefinitions: Record<
  BlockKind,
  {
    stage: Stage;
    symbol: "state" | "skill" | "router" | "tool" | "model" | "event";
    fields: Field[];
  }
> = {
  compaction: {
    stage: "context",
    symbol: "state",
    fields: [
      {
        key: "enabled",
        label: "Auto compaction",
        type: "boolean",
        value: true,
      },
      {
        key: "reserveTokens",
        label: "Reserve tokens",
        type: "number",
        value: 16384,
        min: 1,
        max: 1000000,
      },
      {
        key: "keepTokens",
        label: "Keep recent tokens",
        type: "number",
        value: 20000,
        min: 1,
        max: 1000000,
      },
    ],
  },
  skill: {
    stage: "context",
    symbol: "skill",
    fields: [
      { key: "name", label: "Skill name", type: "text", value: "review" },
      {
        key: "description",
        label: "Description",
        type: "text",
        value: "Review changes for correctness",
      },
      {
        key: "instructions",
        label: "Skill instructions",
        type: "multiline",
        value: "Review the changes, run relevant tests, and report findings.",
      },
    ],
  },
  mcp: {
    stage: "calling",
    symbol: "router",
    fields: [
      { key: "name", label: "Server name", type: "text", value: "docs" },
      {
        key: "transport",
        label: "Transport",
        type: "select",
        value: "http",
        options: ["http", "stdio"],
      },
      {
        key: "url",
        label: "Server URL",
        type: "text",
        value: "https://example.com/mcp",
      },
      { key: "command", label: "Command", type: "text", value: "npx" },
      {
        key: "args",
        label: "Arguments (one per line)",
        type: "multiline",
        value: "-y\n@modelcontextprotocol/server-filesystem\n.",
      },
    ],
  },
  callRule: {
    stage: "calling",
    symbol: "router",
    fields: [
      {
        key: "tool",
        label: "Tool name (* for all)",
        type: "text",
        value: "bash",
      },
      {
        key: "contains",
        label: "Input contains (empty matches all)",
        type: "text",
        value: "rm -rf",
      },
      {
        key: "effect",
        label: "Decision",
        type: "select",
        value: "deny",
        options: ["deny", "allow"],
      },
      {
        key: "reason",
        label: "Reason",
        type: "text",
        value: "Blocked by agent policy",
      },
    ],
  },
  executionRule: {
    stage: "execution",
    symbol: "tool",
    fields: [
      {
        key: "maxOutputChars",
        label: "Maximum result characters",
        type: "number",
        value: 16000,
        min: 100,
        max: 1000000,
      },
    ],
  },
  model: {
    stage: "calling",
    symbol: "model",
    fields: [
      { key: "provider", label: "Provider", type: "text", value: "" },
      { key: "model", label: "Model ID", type: "text", value: "" },
    ],
  },
  monitor: {
    stage: "monitoring",
    symbol: "event",
    fields: [
      {
        key: "logResults",
        label: "Log tool status",
        type: "boolean",
        value: true,
      },
      {
        key: "instructions",
        label: "Response analysis instructions",
        type: "multiline",
        value:
          "Check tool results for errors before continuing. Explain failures and revise the plan.",
      },
    ],
  },
};
export type EngineeringBlock = {
  id: string;
  kind: BlockKind;
  values: Record<string, Value>;
  x: number;
  y: number;
};
export type EngineeringProject = {
  format: "vedav-engineering";
  version: 1;
  id: string;
  runtime: "pi" | "opencode";
  name: string;
  instructions: string;
  stages: { stage: Stage; x: number; y: number }[];
  blocks: EngineeringBlock[];
};
export const stageSize = { width: 280, height: 140 };
export const blockSize = { width: 232, height: 116 };
export const stageAppearance: Record<
  Stage,
  { color: string; tint: string; title: string; description: string }
> = {
  context: {
    color: "#6366f1",
    tint: "#eef2ff",
    title: "Context",
    description: "Instructions, skills & working memory",
  },
  calling: {
    color: "#0891b2",
    tint: "#ecfeff",
    title: "Tool calling",
    description: "Model inference & call policies",
  },
  execution: {
    color: "#0d9488",
    tint: "#f0fdfa",
    title: "Tool execution",
    description: "Native tools & MCP connections",
  },
  monitoring: {
    color: "#8b5cf6",
    tint: "#f5f3ff",
    title: "Response analysis",
    description: "Observe, evaluate & continue",
  },
};
const roundPositions = [
  { x: 190, y: 0 },
  { x: 520, y: 240 },
  { x: 190, y: 480 },
  { x: -140, y: 240 },
];
const blockPosition = (
  project: EngineeringProject,
  kind: BlockKind,
  count: number,
) => {
  const stage = project.stages.find(
    (node) => node.stage === blockDefinitions[kind].stage,
  )!;
  if (stage.stage === "context" || stage.stage === "execution") {
    return {
      x: stage.x + 24 + (count % 3) * 260,
      y:
        stage.y +
        (stage.stage === "context"
          ? -168 - Math.floor(count / 3) * 144
          : 192 + Math.floor(count / 3) * 144),
    };
  }
  return {
    x:
      stage.x +
      (stage.stage === "calling"
        ? 332 + Math.floor(count / 2) * 260
        : -284 - Math.floor(count / 2) * 260),
    y: stage.y + (count % 2) * 144,
  };
};
/** Arrange existing projects without changing their IDs, policies or source settings. */
export const arrangeProject = (
  project: EngineeringProject,
): EngineeringProject => {
  const cx =
    project.stages.reduce(
      (sum, node) => sum + node.x + stageSize.width / 2,
      0,
    ) / 4;
  const cy =
    project.stages.reduce(
      (sum, node) => sum + node.y + stageSize.height / 2,
      0,
    ) / 4;
  const arranged = {
    ...project,
    stages: stages.map((stage, i) => ({
      stage,
      x: roundPositions[i].x + cx - 330,
      y: roundPositions[i].y + cy - 310,
    })),
    blocks: [] as EngineeringBlock[],
  };
  for (const block of project.blocks) {
    const count = arranged.blocks.filter(
      (item) =>
        blockDefinitions[item.kind].stage ===
        blockDefinitions[block.kind].stage,
    ).length;
    arranged.blocks.push({
      ...block,
      ...blockPosition(arranged, block.kind, count),
    });
  }
  return arranged;
};
export const defaultProject = (
  runtime: EngineeringProject["runtime"],
): EngineeringProject => ({
  format: "vedav-engineering",
  version: 1,
  id: randomId(),
  runtime,
  name: runtime === "pi" ? "Pi agent" : "OpenCode agent",
  instructions:
    "Complete the user's task. Use tools when needed and verify the result.",
  stages: stages.map((stage, i) => ({ stage, ...roundPositions[i] })),
  blocks: [],
});
export const newBlock = (
  project: EngineeringProject,
  kind: BlockKind,
): EngineeringBlock => {
  const definition = blockDefinitions[kind];
  const count = project.blocks.filter(
    (block) => blockDefinitions[block.kind].stage === definition.stage,
  ).length;
  const values = Object.fromEntries(
    definition.fields.map((field) => [field.key, field.value]),
  );
  if (kind === "callRule" && project.runtime === "opencode") {
    values.tool = "shell";
  }
  if ((kind === "skill" || kind === "mcp") && count) {
    values.name += `-${count + 1}`;
  }
  return {
    id: randomId(),
    kind,
    values,
    ...blockPosition(project, kind, count),
  };
};
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const exact = (value: Record<string, unknown>, keys: string[]) =>
  Object.keys(value).every((key) => keys.includes(key));
const text = (value: unknown, limit: number) =>
  typeof value === "string" && value.length <= limit;
const id = (value: unknown) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const coordinate = (value: unknown) =>
  typeof value === "number" &&
  Number.isFinite(value) &&
  Math.abs(value) <= 1000000;
export const validateProject = (input: unknown): EngineeringProject => {
  const fail = (message: string): never => {
    throw new Error(message);
  };
  if (
    !object(input) ||
    !exact(input, [
      "format",
      "version",
      "id",
      "runtime",
      "name",
      "instructions",
      "stages",
      "blocks",
    ]) ||
    input.format !== "vedav-engineering" ||
    input.version !== 1 ||
    !id(input.id) ||
    !["pi", "opencode"].includes(input.runtime as string) ||
    !text(input.name, 100) ||
    !(input.name as string).trim() ||
    !text(input.instructions, 12000) ||
    !Array.isArray(input.stages) ||
    input.stages.length !== 4 ||
    !Array.isArray(input.blocks) ||
    input.blocks.length > 100
  ) {
    return fail(
      "Use a supported Engineering project (version 1) with four loop stages and at most 100 blocks.",
    );
  }
  const seen = new Set<string>();
  for (const stage of input.stages) {
    if (
      !object(stage) ||
      !exact(stage, ["stage", "x", "y"]) ||
      !stages.includes(stage.stage as Stage) ||
      seen.has(stage.stage as string) ||
      !coordinate(stage.x) ||
      !coordinate(stage.y)
    ) {
      return fail(
        "Each of the four loop stages must occur exactly once with valid coordinates.",
      );
    }
    seen.add(stage.stage as string);
  }
  const names = new Set<string>();
  for (const block of input.blocks) {
    if (
      !object(block) ||
      !exact(block, ["id", "kind", "values", "x", "y"]) ||
      !id(block.id) ||
      seen.has(block.id as string) ||
      !blockKinds.includes(block.kind as BlockKind) ||
      !coordinate(block.x) ||
      !coordinate(block.y) ||
      !object(block.values)
    ) {
      return fail(
        "Use valid, uniquely identified blocks with supported settings.",
      );
    }
    seen.add(block.id as string);
    const kind = block.kind as BlockKind;
    const fields = blockDefinitions[kind].fields;
    if (
      Object.keys(block.values).length !== fields.length ||
      !exact(
        block.values,
        fields.map((field) => field.key),
      )
    ) {
      return fail("This block contains unsupported or missing settings.");
    }
    for (const field of fields) {
      const value = block.values[field.key];
      if (
        field.type === "number"
          ? typeof value !== "number" ||
            !Number.isSafeInteger(value) ||
            value < field.min! ||
            value > field.max!
          : field.type === "boolean"
          ? typeof value !== "boolean"
          : !text(value, field.type === "multiline" ? 12000 : 1000) ||
            (field.options && !field.options.includes(value as string))
      ) {
        return fail(`Check ${field.label}.`);
      }
    }
    if (["compaction", "model", "executionRule", "monitor"].includes(kind)) {
      if (names.has(kind)) {
        return fail(`Use one ${kind} block per loop.`);
      }
      names.add(kind);
    }
    if (kind === "skill" || kind === "mcp") {
      const name = block.values.name as string;
      if (
        !/^[a-z][a-z0-9-]{0,63}$/.test(name) ||
        names.has(`${kind}:${name}`)
      ) {
        return fail(
          "Use unique lowercase names containing letters, digits and hyphens.",
        );
      }
      names.add(`${kind}:${name}`);
    }
    if (kind === "skill" && !(block.values.description as string).trim()) {
      return fail("Supply a skill description so the runtime can discover it.");
    }
    if (
      kind === "model" &&
      /\s/.test(`${block.values.provider}${block.values.model}`)
    ) {
      return fail("Provider and model IDs cannot contain whitespace.");
    }
    if (kind === "mcp") {
      if (block.values.transport === "http") {
        if (!/^https?:\/\/[^\s]+$/.test(block.values.url as string)) {
          return fail("Use an HTTP(S) MCP server URL.");
        }
      } else if (!(block.values.command as string).trim()) {
        return fail("Supply the MCP server command.");
      }
    }
    if (kind === "model" && !!block.values.provider !== !!block.values.model) {
      return fail(
        "Supply both provider and model ID, or leave both empty to use the runtime default.",
      );
    }
    if (kind === "callRule" && !(block.values.tool as string).trim()) {
      return fail("Supply a tool name or *.");
    }
  }
  return JSON.parse(JSON.stringify(input)) as EngineeringProject;
};
