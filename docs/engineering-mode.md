# Engineering mode

Enable the wrench switch in the main toolbar. A second bar appears below it with **Pi** and **OpenCode** project buttons, policy blocks, and an Inspector button. On phones the Engineering bar appears below the top navigation; its tools scroll horizontally.

Create a loop, select its cards, and use the Engineering tab in the right sidebar to edit the agent or its attached blocks. **Save agent** and **Save block** commit a single undoable scene change. Move the cards with the regular selection tool. Adding or removing blocks fits the complete loop into the canvas area available beside the inspector. Turning the mode off hides the engineering controls and preserves the drawing.

Loops use a rounded orbital layout with curved, bound arrows, a runtime identity at the center, and native cards with consistent typography and icons. Select a card to open its inspector. The clickable loop navigator highlights the selected stage, focuses it on the canvas, and filters policy controls to that stage. Expand **Agent settings** to edit the project name and instructions. On desktop the Engineering inspector stays docked while you interact with the graph.

Use **Arrange loop** to apply the rounded layout and current visual design to an existing project. It preserves project/block IDs, policies, and runtime settings, and can be undone in one step.

Each project has four native shapes with bound text and real bound arrows:

1. Context generation: instructions, skills and compaction.
2. Tool calling: model inference, MCP availability and call policy.
3. Tool execution: native tools/MCPs and result limits.
4. Monitoring and response analysis: tool status and instructions for the next turn, returning to context generation.

This describes the runtime lifecycle. A model response without tool calls can finish without traversing the tool stages. Arrows cannot redefine the underlying Pi/OpenCode lifecycle. Export rejects missing/rewired loop connections, detached policies and ambiguous duplicates. Use the project buttons or source import to create additional independent loops, and the block controls to add policies with unique IDs.

## Blocks

- **Compaction:** automatic compaction, reserve tokens and recent tokens to retain. One per loop.
- **Skill:** name, description and Markdown instructions. Produces a native `skills/<name>/SKILL.md`.
- **MCP server:** named HTTP endpoint or stdio command and arguments. These definitions load in the exported runtime project; the canvas does not connect to servers or execute commands.
- **Tool-call rule:** exact tool name (or `*`), a literal substring of serialized input, and allow/deny. Deny takes precedence. Adding any allow rule creates an allowlist; calls that match none of its allow rules are blocked. Existing runtime permissions still apply. The default shell name is `bash` in Pi and `shell` in OpenCode V2. This is a hook policy, not a sandbox or shell parser.
- **Execution rule:** maximum total text characters returned to the model after a tool completes. Non-text content is retained. It does not impose a timeout or bound memory used during execution. One per loop.
- **Model choice:** provider and model ID. Leave both empty for the runtime default; both must be supplied when choosing a model. One per loop.
- **Response analysis:** optional status logging and instructions added to subsequent model requests. The instructions guide model behavior; status logging is deterministic. One per loop.

## Source and runtime packages

**Code & configuration** shows editable `engineering.agent.json`, generated TypeScript with an editable marked blueprint object, and the generated native settings/skills. File switching preserves unapplied editor drafts. **Apply source to graph** validates and replaces the matching loop in one undo step. Importing a separate project creates a new loop. Import reads data only and never executes source in the browser.

Two-way editing supports the version 1 Engineering configuration and blueprint object in generated TypeScript. It preserves supported block settings and card positions. It is not a general importer for arbitrary agent implementations, native configuration files, or arbitrary diagram geometry/styles. Edits to generated hooks outside the blueprint are rejected instead of silently discarded. After changing supported configuration, regenerate/download the package to update all native files together.

**Download project ZIP** exports:

- `engineering.agent.json` and installation/readme instructions.
- Pi: `.pi/settings.json`, `.pi/extensions/engineering.ts`, `.pi/mcp.json` when MCPs exist, and `.pi/skills/...`.
- OpenCode V2: `opencode.json`, `.opencode/plugins/engineering/index.ts`, a plugin package manifest pinned to `@opencode/plugin` 2.6.7, and `.opencode/skills/...`.

Extract into a new agent project directory. For Pi, start `pi` there. For OpenCode, run `npm install` inside `.opencode/plugins/engineering`, then start `opencode` from the project root. Provider credentials and the requested model must already be configured in the runtime. When integrating into an existing project, merge its settings rather than overwrite them.

The adapters target Pi 1.11.0 and OpenCode 2.6.7. Generated TypeScript was checked against both published SDKs, and hook behavior is exercised with runtime contract tests. Live provider/model calls are not run by the editor or its tests. OpenCode V1 uses a different plugin API and is not supported by this adapter.

The mappings follow [Pi extensions](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/extensions.md), [Pi settings](https://github.com/badlogic/pi-mono/blob/main/packages/coding-agent/docs/settings.md), [OpenCode server plugins](https://opencode.ai/docs/build/plugins/server/), [OpenCode configuration](https://opencode.ai/docs/config/), and [OpenCode compaction](https://opencode.ai/docs/compaction/).
