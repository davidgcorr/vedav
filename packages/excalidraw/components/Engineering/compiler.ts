import { validateProject } from "./model";

import type { EngineeringProject } from "./model";

const json = (value: unknown) => JSON.stringify(value, null, 2);
export const sourceStart = "/* @vedav-engineering:start */";
export const sourceEnd = "/* @vedav-engineering:end */";
const shared = (project: EngineeringProject) => `type Blueprint = {
  format: string; version: number; id: string; runtime: string; name: string; instructions: string;
  stages: { stage: string; x: number; y: number }[];
  blocks: { id: string; kind: string; values: Record<string, string | number | boolean>; x: number; y: number }[];
};
const blueprint: Blueprint = ${sourceStart}\n${json(project)}\n${sourceEnd};
const blocks = blueprint.blocks;
const get = (kind: string) => blocks.find((block) => block.kind === kind)?.values;
const rules = blocks.filter((block) => block.kind === "callRule");
function denied(tool: string, input: unknown): string | undefined {
  const serialized = typeof input === "string" ? input : JSON.stringify(input) ?? "";
  // Deny overrides allow; adding allow rules enables an allowlist.
  const matches = (rule: typeof rules[number]) =>
    (rule.values.tool === "*" || rule.values.tool === tool) && serialized.includes(String(rule.values.contains));
  const deniedRule = rules.find((rule) => rule.values.effect === "deny" && matches(rule));
  if (deniedRule) return String(deniedRule.values.reason);
  const allowed = rules.filter((rule) => rule.values.effect === "allow");
  if (allowed.length && !allowed.some(matches)) return "Tool call is outside the configured allowlist";
  return undefined;
}
function limitContent<T>(value: T): T {
  const limit = Number(get("executionRule")?.maxOutputChars ?? 0);
  if (!limit) return value;
  const length = typeof value === "string" ? value.length : Array.isArray(value)
    ? value.reduce((sum, part) => sum + (part?.type === "text" && typeof part.text === "string" ? part.text.length : 0), 0) : 0;
  if (length <= limit) return value;
  let remaining = limit;
  const clip = (text: string) => {
    if (text.length <= remaining) { remaining -= text.length; return text; }
    const marker = "\\n[Truncated by Engineering output rule]";
    const result = text.slice(0, Math.max(0, remaining - marker.length)) + marker.slice(0, remaining);
    remaining = 0;
    return result;
  };
  if (typeof value === "string") return clip(value) as T;
  if (Array.isArray(value)) return value.map((part) =>
    part && typeof part === "object" && part.type === "text" && typeof part.text === "string"
      ? { ...part, text: clip(part.text) } : part) as T;
  return value;
}
const instructions = [blueprint.instructions, String(get("monitor")?.instructions ?? "")].filter(Boolean).join("\\n\\n");
`;
const piCode = (
  project: EngineeringProject,
) => `import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

${shared(project)}
export default function engineering(pi: ExtensionAPI) {
  pi.on("before_agent_start", (event) => ({ systemPrompt: event.systemPrompt + "\\n\\n" + instructions }));
  pi.on("tool_call", (event) => {
    const reason = denied(event.toolName, event.input);
    if (reason) return { block: true, reason };
  });
  pi.on("tool_result", (event) => {
    if (get("monitor")?.logResults) console.log("[engineering]", event.toolName, event.isError ? "error" : "completed");
    if (get("executionRule")) {
      const content = limitContent(event.content);
      if (content !== event.content) return { content };
    }
  });
}
`;
const opencodeCode = (
  project: EngineeringProject,
) => `import { Plugin } from "@opencode/plugin";

${shared(project)}
export default Plugin.define({
  id: "vedav.engineering",
  async setup(ctx) {
    await ctx.session.hook("context", (event) => {
      event.system.push({ type: "text", text: instructions });
    });
    await ctx.tool.hook("execute.before", (event) => {
      const reason = denied(event.tool, event.input);
      if (reason) throw new Error(reason);
    });
    await ctx.tool.hook("execute.after", (event) => {
      if (get("monitor")?.logResults) console.log("[engineering]", event.status);
      if (event.status === "completed" && get("executionRule")) {
        event.result = { ...event.result, content: limitContent(event.result.content) };
      }
    });
  },
});
`;
export const compileProject = (
  input: EngineeringProject,
): Record<string, string> => {
  const project = validateProject(input);
  const get = (kind: string) =>
    project.blocks.find((block) => block.kind === kind)?.values;
  const compact = get("compaction");
  const model = get("model");
  const files: Record<string, string> = {
    "engineering.agent.json": json(project),
  };
  const mcps = project.blocks.filter((block) => block.kind === "mcp");
  if (project.runtime === "pi") {
    files[".pi/settings.json"] = json({
      ...(model?.provider
        ? { defaultProvider: model.provider, defaultModel: model.model }
        : {}),
      ...(compact
        ? {
            compaction: {
              enabled: compact.enabled,
              reserveTokens: compact.reserveTokens,
              keepRecentTokens: compact.keepTokens,
            },
          }
        : {}),
    });
    if (mcps.length) {
      files[".pi/mcp.json"] = json({
        mcpServers: Object.fromEntries(
          mcps.map(({ values }) => [
            values.name,
            values.transport === "http"
              ? { url: values.url }
              : {
                  command: values.command,
                  args: String(values.args).split("\n").filter(Boolean),
                },
          ]),
        ),
      });
    }
    files[".pi/extensions/engineering.ts"] = piCode(project);
  } else {
    files["opencode.json"] = json({
      $schema: "https://opencode.ai/config.json",
      ...(model?.provider ? { model: `${model.provider}/${model.model}` } : {}),
      ...(compact
        ? {
            compaction: {
              auto: compact.enabled,
              keep: { tokens: compact.keepTokens },
              buffer: compact.reserveTokens,
            },
          }
        : {}),
      ...(mcps.length
        ? {
            mcp: {
              servers: Object.fromEntries(
                mcps.map(({ values }) => [
                  values.name,
                  values.transport === "http"
                    ? { type: "remote", url: values.url }
                    : {
                        type: "local",
                        command: [
                          values.command,
                          ...String(values.args).split("\n").filter(Boolean),
                        ],
                      },
                ]),
              ),
            },
          }
        : {}),
    });
    files[".opencode/plugins/engineering/index.ts"] = opencodeCode(project);
    files[".opencode/plugins/engineering/package.json"] = json({
      name: "vedav-engineering-agent",
      private: true,
      type: "module",
      dependencies: { "@opencode/plugin": "2.6.7" },
    });
  }
  const directory = project.runtime === "pi" ? ".pi" : ".opencode";
  for (const block of project.blocks.filter(
    (block) => block.kind === "skill",
  )) {
    files[
      `${directory}/skills/${block.values.name}/SKILL.md`
    ] = `---\nname: ${json(block.values.name)}\ndescription: ${json(
      block.values.description,
    )}\n---\n\n${block.values.instructions}\n`;
  }
  files["ENGINEERING-README.md"] = `# ${
    project.name
  }\n\nGenerated by VeDav Engineering mode for ${
    project.runtime === "pi" ? "Pi 1.11.0" : "OpenCode V2"
  }.\n\nExtract into a new agent project directory. Merge settings deliberately when adding to an existing project.\n\n${
    project.runtime === "pi"
      ? "Run pi from this directory. The project extension, skills and MCP configuration load through Pi's normal project discovery."
      : "Run npm install inside .opencode/plugins/engineering, then run opencode from the project root. V1 plugins are not compatible with this V2 package."
  }\n\nProvider credentials must already be configured in the runtime. Leaving the model fields empty keeps its default model. MCP commands and remote servers connect when the runtime loads; the canvas does not connect to them.\n\nThe four stages describe the native agent loop: context → model/tool selection → execution → response analysis → context. If the model requests no tool, the runtime can finish without executing tools. Stage positions are presentation; the fixed runtime lifecycle cannot be rewired.\n\nTool rules match exact tool names (or *) and literal substrings of serialized input. Deny takes precedence. Adding any allow rule enables an allowlist: unmatched tool calls are blocked. A matching allow rule does not override runtime permissions. These rules are not a sandbox and do not inspect commands inside scripts. Result limits trim text after execution, not memory used during execution. Monitoring instructions guide the next model request; status logging is deterministic.\n\nEdit supported configuration in engineering.agent.json or the marked blueprint object in the generated TypeScript and import it into Engineering mode. Apply regenerates the native graph and all package files. Implementation edits outside that object require manual development and are rejected by the importer rather than discarded.\n`;
  return files;
};
export const parseSource = (source: string): EngineeringProject => {
  if (source.length > 2000000) {
    throw new Error("Source exceeds 2 MB.");
  }
  if (source.trim().startsWith("{")) {
    return validateProject(JSON.parse(source));
  }
  const start = source.indexOf(sourceStart);
  const end = source.lastIndexOf(sourceEnd);
  if (start < 0 || end < 0) {
    throw new Error(
      "Import Engineering JSON or generated TypeScript with its blueprint markers.",
    );
  }
  const project = validateProject(
    JSON.parse(source.slice(start + sourceStart.length, end)),
  );
  const files = compileProject(project);
  const expected =
    files[
      project.runtime === "pi"
        ? ".pi/extensions/engineering.ts"
        : ".opencode/plugins/engineering/index.ts"
    ];
  const normalize = (value: string) => value.replace(/\r\n/g, "\n").trim();
  const canonical = `${source.slice(0, start + sourceStart.length)}\n${json(
    project,
  )}\n${source.slice(end)}`;
  if (normalize(canonical) !== normalize(expected)) {
    throw new Error(
      "Implementation edits outside the blueprint are not supported. Import the configuration JSON or keep the generated hooks unchanged.",
    );
  }
  return project;
};
